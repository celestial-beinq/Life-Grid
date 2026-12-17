import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { EmergencyService } from '../../core/services/emergency.service';
import { QueueService } from '../../core/services/queue.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { DECLINE_REASONS, EmergencyRequest } from '../../core/models';
import { addDays, distanceKm, driveMinutes, googleEmbedUrl, minutesSince, todayISO } from '../../core/utils';
import { SeverityComponent } from '../../shared/severity';
import { StatusComponent } from '../../shared/status';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { BarChartComponent, BarDatum } from '../../shared/bar-chart';
import { Paged, PagerComponent } from '../../shared/pager';
import { categoryLabel } from '../../shared/labels';

type View = 'pending' | 'decided';
type Range = 'today' | '7d' | '30d' | 'custom';
const RANGE_DAYS: Record<Exclude<Range, 'custom'>, number> = { today: 0, '7d': 7, '30d': 30 };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SEV_RANK = { critical: 0, urgent: 1, standard: 2 } as const;

/** Pattern 8 — Split pane. FR-08/FR-09: review, accept or decline with reason. */
@Component({
  selector: 'app-triage',
  imports: [DatePipe, FormsModule, SeverityComponent, StatusComponent, ConfirmDialogComponent, BarChartComponent, PagerComponent],
  templateUrl: './triage.html',
  styleUrl: './triage.css',
})
export class TriagePage {
  private readonly emergencies = inject(EmergencyService);
  protected readonly hs = inject(HospitalService);
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly queue = inject(QueueService);

  protected readonly fullName = fullName;
  protected readonly categoryLabel = categoryLabel;
  protected readonly reasons = DECLINE_REASONS;
  protected readonly addDays = addDays;

  protected readonly view = signal<View>('pending');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly declining = signal(false);
  protected readonly reason = signal(DECLINE_REASONS[0]);
  protected readonly otherReason = signal('');

  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  protected readonly hospital = computed(() => this.hs.hospital(this.hospitalId()));

  private readonly all = computed(() => {
    this.db.emergencies();
    return this.emergencies.forHospital(this.hospitalId());
  });
  protected readonly pending = computed(() =>
    this.all()
      .filter((e) => e.status === 'pending')
      .sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || a.created_at.localeCompare(b.created_at)),
  );
  protected readonly decided = computed(() =>
    this.all().filter((e) => e.status !== 'pending' && (e.decided_at ?? e.created_at).slice(0, 10) === todayISO()),
  );
  protected readonly list = computed(() => (this.view() === 'pending' ? this.pending() : this.decided()));

  protected readonly selected = computed<EmergencyRequest | undefined>(() => {
    const id = this.selectedId();
    return this.list().find((e) => e.id === id) ?? this.list()[0];
  });

  protected readonly mapUrl = computed(() => {
    const e = this.selected();
    return e ? this.sanitizer.bypassSecurityTrustResourceUrl(googleEmbedUrl(e.patient_lat, e.patient_lng, 15)) : null;
  });

  /* ---------- Today at a glance ---------- */

  protected readonly todayStats = computed(() => {
    const today = todayISO();
    const decidedToday = this.all().filter((e) => e.decided_at?.slice(0, 10) === today && (e.status === 'accepted' || e.status === 'declined'));
    const accepted = decidedToday.filter((e) => e.status === 'accepted').length;
    const declined = decidedToday.filter((e) => e.status === 'declined').length;
    const times = decidedToday.map((e) => this.decisionMin(e)).filter((m): m is number => m !== null);
    const pending = this.pending();
    return {
      waiting: pending.length,
      critical: pending.filter((e) => e.severity === 'critical').length,
      oldest: Math.max(0, ...pending.map((e) => this.age(e))),
      accepted,
      declined,
      avgDecision: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
      received: this.all().filter((e) => e.created_at.slice(0, 10) === today).length,
    };
  });

  /* ---------- Request log ---------- */

  protected readonly range = signal<Range>('7d');
  protected readonly ranges: { id: Range; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: '7d', label: '7 days' },
    { id: '30d', label: '30 days' },
    { id: 'custom', label: 'Custom' },
  ];

  /** Custom period, inclusive local dates (YYYY-MM-DD). Defaults to the last 7 days. */
  protected readonly todayDate = computed(() => todayISO(new Date(this.db.now())));
  protected readonly customFrom = signal(addDays(todayISO(), -7));
  protected readonly customTo = signal(todayISO());

  /** Sanitised bounds: never in the future, and swapped if entered back to front. */
  protected readonly customBounds = computed(() => {
    const max = this.todayDate();
    const clamp = (d: string) => (d > max ? max : d);
    const a = clamp(this.customFrom());
    const b = clamp(this.customTo());
    return a <= b ? { from: a, to: b } : { from: b, to: a };
  });

  private readonly fromInput = viewChild<ElementRef<HTMLInputElement>>('fromEl');
  private readonly toInput = viewChild<ElementRef<HTMLInputElement>>('toEl');

  /** Set one end of the custom period from a date input. */
  protected setCustom(which: 'from' | 'to', value: string): void {
    if (ISO_DATE.test(value)) (which === 'from' ? this.customFrom : this.customTo).set(value);
    this.normaliseCustom();
  }

  /** Quick presets inside the custom period bar. */
  protected quick(from: string, to: string): void {
    this.customFrom.set(from);
    this.customTo.set(to);
    this.normaliseCustom();
  }

  /**
   * Store the sanitised period and write it back to both inputs. The inputs
   * are bound with [value], which Angular only rewrites when the bound value
   * changes, so a typed-in future or back-to-front date would otherwise stay
   * on screen while the log used the corrected one.
   */
  private normaliseCustom(): void {
    const { from, to } = this.customBounds();
    this.customFrom.set(from);
    this.customTo.set(to);
    const f = this.fromInput()?.nativeElement;
    const t = this.toInput()?.nativeElement;
    if (f) f.value = from;
    if (t) t.value = to;
  }

  /** Human label for the summary line when a custom period is active. */
  protected readonly customLabel = computed(() => {
    const { from, to } = this.customBounds();
    const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
  });

  private since(days: number): string {
    const d = new Date(this.db.now());
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d.toISOString();
  }

  protected readonly history = computed(() => {
    const range = this.range();
    if (range === 'custom') {
      const { from, to } = this.customBounds();
      return this.all().filter((e) => {
        const day = todayISO(new Date(e.created_at));
        return day >= from && day <= to;
      });
    }
    const from = this.since(RANGE_DAYS[range]);
    return this.all().filter((e) => e.created_at >= from);
  });

  /** Ten rows per page; back to page 1 when the period changes, not on live updates. */
  protected readonly logPg = new Paged(
    () => this.history(),
    10,
    () => [this.range(), this.customBounds().from, this.customBounds().to],
  );

  protected readonly historySummary = computed(() => {
    const h = this.history();
    const accepted = h.filter((e) => e.status === 'accepted').length;
    const declined = h.filter((e) => e.status === 'declined').length;
    return { total: h.length, accepted, declined, rate: accepted + declined ? Math.round((accepted / (accepted + declined)) * 100) : null };
  });

  /** Minutes from request to decision, or null while undecided. */
  protected decisionMin(e: EmergencyRequest): number | null {
    if (!e.decided_at || (e.status !== 'accepted' && e.status !== 'declined')) return null;
    return Math.max(0, Math.round((new Date(e.decided_at).getTime() - new Date(e.created_at).getTime()) / 60000));
  }

  /** Where a declined patient went next, if they re-routed. */
  protected reroutedTo(e: EmergencyRequest) {
    if (e.status !== 'declined') return undefined;
    const next = this.emergencies.childOf(e);
    return next ? { hospital: this.hs.hospital(next.hospital_id), status: next.status } : undefined;
  }

  /** The emergency token's place in the queue once accepted. */
  protected tokenFor(e: EmergencyRequest) {
    this.db.queues();
    return e.status === 'accepted' ? this.queue.forEmergency(e.id) : undefined;
  }

  /** Open a log row in the review pane when it is still in one of the two lists. */
  protected open(e: EmergencyRequest): void {
    const today = todayISO();
    if (e.status === 'pending') this.view.set('pending');
    else if ((e.decided_at ?? e.created_at).slice(0, 10) === today) this.view.set('decided');
    else return;
    this.selectedId.set(e.id);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected canOpen(e: EmergencyRequest): boolean {
    return e.status === 'pending' || (e.decided_at ?? e.created_at).slice(0, 10) === todayISO();
  }

  /* ---------- Patterns (last 30 days) ---------- */

  private readonly month = computed(() => {
    const from = this.since(30);
    return this.all().filter((e) => e.created_at >= from);
  });

  protected readonly byCategory = computed<BarDatum[]>(() => {
    const counts = new Map<string, number>();
    for (const e of this.month()) counts.set(e.triage_category, (counts.get(e.triage_category) ?? 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => ({ label: categoryLabel(id), value: n }));
  });

  protected readonly declineReasons = computed<BarDatum[]>(() => {
    const counts = new Map<string, number>();
    for (const e of this.month()) {
      if (e.status === 'declined' && e.refusal_reason) counts.set(e.refusal_reason, (counts.get(e.refusal_reason) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
  });

  protected readonly finalReason = computed(() => (this.reason() === 'Other' ? this.otherReason().trim() : this.reason()));

  protected age(e: EmergencyRequest): number {
    return minutesSince(e.created_at, this.db.now());
  }

  protected distance(e: EmergencyRequest) {
    const h = this.hospital();
    if (!h) return null;
    const km = distanceKm(e.patient_lat, e.patient_lng, h.latitude, h.longitude);
    return { km, minutes: driveMinutes(km) };
  }

  protected patient(e: EmergencyRequest) {
    return this.hs.profile(e.patient_id);
  }

  protected referredFrom(e: EmergencyRequest) {
    const prev = this.emergencies.get(e.referred_from_id);
    return prev ? this.hs.hospital(prev.hospital_id) : undefined;
  }

  protected accept(e: EmergencyRequest): void {
    try {
      this.emergencies.accept(e.id, this.auth.user()!.id);
    } catch (err) {
      this.toast.show((err as Error).message, 'danger');
      return;
    }
    const updated = this.emergencies.get(e.id);
    this.toast.show(`Accepted ${e.reference} as ${updated?.token_code}. The patient has been told to come in.`, 'success');
    this.selectedId.set(null);
  }

  protected confirmDecline(): void {
    const e = this.selected();
    if (!e || !this.finalReason()) return;
    try {
      this.emergencies.decline(e.id, this.finalReason(), this.auth.user()!.id);
    } catch (err) {
      this.toast.show((err as Error).message, 'danger');
      return;
    }
    this.declining.set(false);
    this.otherReason.set('');
    this.toast.show(`Declined ${e.reference}. The patient is seeing nearby hospitals with space.`);
    this.selectedId.set(null);
  }
}
