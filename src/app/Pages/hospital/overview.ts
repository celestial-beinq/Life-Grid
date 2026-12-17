import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { QueueService } from '../../core/services/queue.service';
import { EmergencyService } from '../../core/services/emergency.service';
import { DbService } from '../../core/services/db.service';
import { Profile, QueueEntry } from '../../core/models';
import { minutesOf, minutesSince, prettyTime, todayISO } from '../../core/utils';
import { SeverityComponent } from '../../shared/severity';
import { StatusComponent } from '../../shared/status';
import { BarDatum } from '../../shared/bar-chart';
import { AreaChartComponent } from '../../shared/area-chart';
import { categoryLabel } from '../../shared/labels';
import { Paged, PagerComponent } from '../../shared/pager';

/** What a doctor is doing right now, for the on-duty table. */
type DoctorState = 'consulting' | 'calling' | 'ready' | 'free' | 'not_started' | 'finished' | 'off';

export interface DoctorRow {
  doc: Profile;
  dept: string;
  hours: string | null;
  state: DoctorState;
  stateLabel: string;
  active?: QueueEntry;
  inLine: number;
  seen: number;
  avgMin: number;
  nextBooking: string | null;
}

/** Sort weight: busy doctors first, then those still to start, then off duty. */
const STATE_ORDER: Record<DoctorState, number> = { consulting: 0, calling: 1, ready: 2, free: 3, not_started: 4, finished: 5, off: 6 };

/** Hospital hours shown on the check-ins chart. */
const CHART_FROM = 7;
const CHART_TO = 19;

/** Pattern 4 — Dashboard: live status, no filters, links out to detail pages. */
@Component({
  selector: 'app-hospital-overview',
  imports: [RouterLink, DatePipe, SeverityComponent, StatusComponent, AreaChartComponent, PagerComponent],
  templateUrl: './overview.html',
  styleUrl: './overview.css',
})
export class HospitalOverviewPage {
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly queue = inject(QueueService);
  private readonly emergencies = inject(EmergencyService);
  private readonly db = inject(DbService);

  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly prettyTime = prettyTime;
  protected readonly categoryLabel = categoryLabel;
  protected readonly now = this.db.now;
  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  protected readonly hospital = computed(() => this.hs.hospital(this.hospitalId()));

  private readonly today = computed(() => {
    this.db.queues();
    return this.queue.today(this.hospitalId());
  });
  protected readonly waiting = computed(() => this.today().filter((q) => q.status === 'waiting'));
  protected readonly seen = computed(() => this.today().filter((q) => q.status === 'completed'));
  protected readonly inRoom = computed(() => this.today().filter((q) => q.status === 'called' || q.status === 'in_consultation'));
  protected readonly longestWait = computed(() => Math.max(0, ...this.waiting().map((q) => minutesSince(q.checked_in_at, this.db.now()))));
  /** "45 min" or "6 h 20 min": long waits read faster in hours. */
  protected readonly longestWaitLabel = computed(() => {
    const m = this.longestWait();
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  });

  protected readonly pending = computed(() => {
    this.db.emergencies();
    return this.emergencies.forHospital(this.hospitalId()).filter((e) => e.status === 'pending');
  });
  protected readonly recentEmergencies = computed(() => {
    this.db.emergencies();
    return this.emergencies.forHospital(this.hospitalId()).slice(0, 5);
  });

  protected readonly load = computed(() => {
    const deps = this.hs.departmentsOf(this.hospitalId());
    const max = Math.max(1, ...deps.map((d) => this.today().filter((q) => q.department_id === d.id).length));
    return deps.map((d) => {
      const rows = this.today().filter((q) => q.department_id === d.id);
      const w = rows.filter((q) => q.status === 'waiting').length;
      return { dept: d, waiting: w, total: rows.length, pct: (rows.length / max) * 100, donePct: rows.length ? ((rows.length - w) / rows.length) * 100 : 0 };
    });
  });

  protected readonly bedsPct = computed(() => {
    const h = this.hospital();
    return h && h.beds_total ? Math.round(((h.beds_total - h.beds_available) / h.beds_total) * 100) : 0;
  });

  /** Minutes since midnight, refreshed with the db clock. */
  private readonly nowMins = computed(() => {
    const d = new Date(this.db.now());
    return d.getHours() * 60 + d.getMinutes();
  });

  /** Today's outpatient bookings at this hospital, joined to their queue entry. */
  protected readonly bookings = computed(() => {
    const date = todayISO();
    const queued = new Set(this.today().map((q) => q.appointment_id).filter(Boolean));
    const list = this.db.appointments().filter((a) => a.hospital_id === this.hospitalId() && a.appointment_date === date);
    const open = list.filter((a) => (a.status === 'scheduled' || a.status === 'confirmed') && !queued.has(a.id));
    const late = open.filter((a) => minutesOf(a.appointment_time) + 15 < this.nowMins()).length;
    const checkedIn = list.filter((a) => queued.has(a.id) || a.status === 'completed').length;
    const noShow = list.filter((a) => a.status === 'no_show').length;
    const cancelled = list.filter((a) => a.status === 'cancelled').length;
    const live = list.length - cancelled;
    return {
      total: live,
      checkedIn,
      expected: open.length - late,
      late,
      noShow,
      cancelled,
      arrivedPct: live ? Math.round((checkedIn / live) * 100) : 0,
    };
  });

  /** One row per doctor at this hospital, busiest first. */
  /** Ten rows per page. */
  protected readonly pg = new Paged(() => this.doctors(), 10);
  protected readonly doctors = computed<DoctorRow[]>(() => {
    this.db.schedules();
    const hid = this.hospitalId();
    const dow = new Date(this.db.now()).getDay();
    const date = todayISO();
    const mins = this.nowMins();
    const today = this.today();
    const appts = this.db.appointments().filter((a) => a.hospital_id === hid && a.appointment_date === date);
    const queued = new Set(today.map((q) => q.appointment_id).filter(Boolean));

    const rows = this.hs.doctorsAt(hid).map((doc): DoctorRow => {
      const sched = this.db.schedules().find((s) => s.doctor_id === doc.id && s.day_of_week === dow);
      const active = this.queue.activeFor(hid, doc.id);
      const inLine = this.queue.lineFor(hid, doc.id).length;
      const seen = today.filter((q) => q.doctor_id === doc.id && q.status === 'completed').length;
      const next = appts
        .filter((a) => a.doctor_id === doc.id && (a.status === 'scheduled' || a.status === 'confirmed') && !queued.has(a.id))
        .filter((a) => minutesOf(a.appointment_time) >= mins)
        .sort((a, b) => a.appointment_time.localeCompare(b.appointment_time))[0];

      let state: DoctorState;
      let stateLabel: string;
      if (active?.status === 'in_consultation') {
        state = 'consulting';
        stateLabel = `With ${active.token_code}`;
      } else if (active) {
        state = 'calling';
        stateLabel = `Calling ${active.token_code}`;
      } else if (!sched) {
        state = 'off';
        stateLabel = 'Off today';
      } else if (mins < minutesOf(sched.start_time)) {
        state = 'not_started';
        stateLabel = `Starts ${prettyTime(sched.start_time)}`;
      } else if (mins >= minutesOf(sched.end_time) && !inLine) {
        state = 'finished';
        stateLabel = 'Hospital closed';
      } else if (inLine) {
        state = 'ready';
        stateLabel = 'Ready to call';
      } else {
        state = 'free';
        stateLabel = 'Free';
      }

      return {
        doc,
        dept: this.hs.department(doc.department_id)?.name ?? '—',
        hours: sched ? `${prettyTime(sched.start_time)} – ${prettyTime(sched.end_time)}` : null,
        state,
        stateLabel,
        active,
        inLine,
        seen,
        avgMin: this.queue.avgConsultMinutes(doc.id),
        nextBooking: next ? prettyTime(next.appointment_time) : null,
      };
    });

    return rows.sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.inLine - a.inLine || a.doc.last_name.localeCompare(b.doc.last_name));
  });

  protected readonly onDuty = computed(() => this.doctors().filter((d) => d.state !== 'off').length);

  /** Doctors with patients waiting but nobody in the room: worth a nudge. */
  protected readonly idleWithLine = computed(() => this.doctors().filter((d) => d.state === 'ready').length);

  /** Check-ins per hospital hour today. */
  protected readonly hourly = computed<BarDatum[]>(() => {
    const counts = new Map<number, number>();
    for (const q of this.today()) {
      const h = new Date(q.checked_in_at).getHours();
      counts.set(h, (counts.get(h) ?? 0) + 1);
    }
    const out: BarDatum[] = [];
    for (let h = CHART_FROM; h < CHART_TO; h++) {
      const label = h === 12 ? '12p' : h > 12 ? `${h - 12}p` : `${h}a`;
      out.push({ label, value: counts.get(h) ?? 0, detail: `${prettyTime(`${h}:00`)} – ${prettyTime(`${h + 1}:00`)}` });
    }
    return out;
  });

  /** Last hour on the chart that has started; later hours show as "not yet". */
  protected readonly hourlyUpTo = computed(() => {
    const h = new Date(this.db.now()).getHours();
    return h >= CHART_TO ? null : Math.max(0, h - CHART_FROM);
  });

  protected readonly busiestHour = computed(() => {
    const top = this.hourly().reduce((best, d) => (d.value > best.value ? d : best), { label: '', value: 0, detail: '' } as BarDatum);
    return top.value ? top : null;
  });

  protected age(iso: string): number {
    return minutesSince(iso, this.db.now());
  }

  protected since(iso: string | undefined): number {
    return iso ? minutesSince(iso, this.db.now()) : 0;
  }
}
