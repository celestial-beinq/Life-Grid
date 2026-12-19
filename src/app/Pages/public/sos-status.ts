import { Component, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { DbService } from '../../core/services/db.service';
import { EmergencyService } from '../../core/services/emergency.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { ToastService } from '../../core/services/toast.service';
import { EmergencyRequest } from '../../core/models';
import { distanceKm, driveMinutes } from '../../core/utils';
import { categoryLabel } from '../../shared/labels';
import { SeverityComponent } from '../../shared/severity';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { SosService } from '../../shared/sos';
import { SosFabComponent } from '../../shared/sos-fab';

type StepState = 'done' | 'now' | 'bad' | 'todo';

/**
 * Public tracker for an SOS alert (no account). The page address carries an
 * unguessable id, so only the person who sent it (or whoever they share the
 * link with) can see it. Mirrors the five SOS steps and updates live as the
 * triage desk accepts or declines.
 */
@Component({
  selector: 'app-sos-status',
  imports: [DatePipe, RouterLink, Header, FooterComponent, SeverityComponent, ConfirmDialogComponent, SosFabComponent],
  template: `
    <app-header />
    <main id="main">
      <div class="pub-wrap st-wrap">
        @if (req(); as r) {
          @let h = hospital();
          <header class="st-head">
            <p class="eyebrow-chip chip-red"><i class="bi bi-broadcast" aria-hidden="true"></i> Emergency SOS</p>
            <h1>Alert <span class="mono">{{ r.reference }}</span></h1>
            <p class="st-sub">
              Sent {{ r.created_at | date: 'EEE d MMM, h:mm a' }} · {{ category(r) }} · <app-severity [value]="r.severity" />
            </p>
          </header>

          <div class="st-grid">
            <section class="panel" aria-labelledby="prog-h">
              <div class="panel-head"><h2 id="prog-h">Progress</h2>
                <span class="text-meta" aria-live="polite">{{ headline() }}</span>
              </div>
              <ol class="track">
                @for (s of steps(); track s.title; let i = $index) {
                  <li [class]="'t t-' + s.state">
                    <span class="t-mark" aria-hidden="true">
                      @switch (s.state) {
                        @case ('done') { <i class="bi bi-check-lg"></i> }
                        @case ('bad') { <i class="bi bi-x-lg"></i> }
                        @case ('now') { <span class="t-pulse"></span> }
                        @default { {{ i + 1 }} }
                      }
                    </span>
                    <div class="t-body">
                      <h3>{{ i + 1 }}. {{ s.title }}</h3>
                      <p>{{ s.body }}</p>
                    </div>
                  </li>
                }
              </ol>

              @if (r.status === 'accepted') {
                <div class="token-box">
                  <span>Your priority token</span>
                  <b class="mono">{{ r.token_code }}</b>
                  <p>Show this at the emergency entrance of {{ h?.name }}. You go ahead of the regular queue.</p>
                </div>
              }

              @if (r.status === 'declined') {
                <div class="next">
                  @if (child(); as c) {
                    <p>You sent this on to <b>{{ hospitalName(c.hospital_id) }}</b>.</p>
                    <a class="btn btn-primary" [routerLink]="['/sos', c.id]">Open the new alert <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
                  } @else if (!owner()) {
                    <p>Only the phone that sent this alert can send it to another hospital. If you're with the caller, use their phone, or call 112.</p>
                  } @else if (referrals().length) {
                    <h3>Send it to the next hospital with free beds</h3>
                    <ul class="refs">
                      @for (n of referrals(); track n.hospital.id) {
                        <li>
                          <div><b>{{ n.hospital.name }}</b><span class="text-meta tabular">{{ n.km.toFixed(1) }} km · about {{ n.minutes }} min · {{ n.hospital.beds_available }} beds free</span></div>
                          <button type="button" class="btn btn-sm btn-emergency" [disabled]="busy()" (click)="reroute(r, n.hospital.id)">Send alert here</button>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p>No other hospital nearby has free beds right now. <b>Call 112.</b></p>
                  }
                </div>
              }

              @if (r.status === 'pending') {
                <div class="panel-foot d-flex flex-wrap gap-2 justify-content-between align-items-center">
                  <span class="text-meta">Keep this page open. It updates by itself.</span>
                  @if (owner()) {
                    <button type="button" class="btn btn-sm btn-quiet" (click)="confirmCancel.set(true)">Cancel alert</button>
                  }
                </div>
              }
            </section>

            <aside class="stack">
              @if (h) {
                <section class="panel panel-pad" aria-labelledby="h-h">
                  <h2 id="h-h" class="side-h">{{ h.name }}</h2>
                  <p class="text-meta mb-3">{{ h.address }} · {{ dist()?.km?.toFixed(1) }} km, about {{ dist()?.minutes }} min by road</p>
                  <div class="d-grid gap-2">
                    <a class="btn btn-emergency" [href]="'tel:' + h.emergency_phone"><i class="bi bi-telephone-fill" aria-hidden="true"></i> Call the emergency line</a>
                    <a class="btn btn-quiet" target="_blank" rel="noopener"
                       [href]="'https://www.google.com/maps/dir/?api=1&destination=' + h.latitude + ',' + h.longitude"><i class="bi bi-sign-turn-right" aria-hidden="true"></i> Directions</a>
                  </div>
                </section>
              }
              <section class="panel panel-pad" aria-labelledby="you-h">
                <h2 id="you-h" class="side-h">{{ owner() ? 'What you sent' : 'Alert details' }}</h2>
                <dl class="facts">
                  <dt>Caller</dt><dd>{{ callerName() }}@if (r.on_behalf) { <span class="text-meta"> (for someone else)</span> }</dd>
                  <dt>Phone</dt><dd class="tabular">{{ caller()?.phone_number }}</dd>
                  @if (r.caller_landmark) { <dt>Landmark</dt><dd>{{ r.caller_landmark }}</dd> }
                  @if (r.symptoms) { <dt>Details</dt><dd>{{ r.symptoms }}</dd> }
                </dl>
                @if (!owner()) {
                  <p class="text-meta mt-3 mb-0">Some details are hidden because this link can be shared. The phone that sent the alert sees them all.</p>
                }
              </section>
              <p class="call-112"><i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i> If it gets worse, don’t wait: <a href="tel:112">call 112</a>.</p>
            </aside>
          </div>

          @if (confirmCancel()) {
            <app-confirm-dialog title="Cancel this alert?" body="The emergency team will stop preparing for you. Only cancel if you no longer need help."
              confirmLabel="Cancel alert" cancelLabel="Keep it" [danger]="true" (confirm)="cancel(r)" (cancel)="confirmCancel.set(false)" />
          }
        } @else if (loading()) {
          <section class="missing" aria-busy="true">
            <h1>Opening the alert…</h1>
          </section>
        } @else {
          <section class="missing">
            <h1>We can’t find that alert</h1>
            <p>The link may be incomplete. If you still need help, send a new SOS or call 112.</p>
            <div class="d-flex flex-wrap gap-2 justify-content-center">
              <button type="button" class="btn btn-emergency" (click)="sos.open()"><i class="bi bi-broadcast" aria-hidden="true"></i> Send an SOS</button>
              <a href="tel:112" class="btn btn-quiet">Call 112</a>
            </div>
          </section>
        }
      </div>
    </main>
    <app-sos-fab />
    <app-footer />
  `,
  styles: `
    .st-wrap { padding-top: 2.5rem; padding-bottom: 4rem; }
    .st-head h1 { font-size: clamp(1.9rem, 4vw, 2.6rem); font-weight: 500; letter-spacing: -0.03em; margin: .5rem 0 .35rem; }
    .st-head h1 .mono { letter-spacing: 0; }
    .st-sub { color: var(--ink-2); margin: 0 0 1.75rem; display: flex; flex-wrap: wrap; gap: .35rem; align-items: center; }
    .eyebrow-chip { display: inline-flex; gap: .4rem; align-items: center; }
    .st-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
    .stack { display: flex; flex-direction: column; gap: 1.25rem; min-width: 0; }
    .side-h { font-size: 1.05rem; font-weight: 500; margin: 0 0 .35rem; }

    .track { list-style: none; margin: 0; padding: 1.25rem 1.5rem .5rem; }
    .t { display: grid; grid-template-columns: 34px minmax(0, 1fr); gap: .9rem; position: relative; padding-bottom: 1.35rem; }
    .t:not(:last-child)::before { content: ''; position: absolute; left: 16px; top: 36px; bottom: 4px; width: 2px; background: var(--line); }
    .t-done:not(:last-child)::before { background: #9fd9b7; }
    .t-mark {
      width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-size: .85rem; font-weight: 600;
      background: var(--wash); color: var(--ink-3); border: 1px solid var(--line);
    }
    .t-done .t-mark { background: #e9f7ef; color: #14653a; border-color: #bfe5cf; }
    .t-bad .t-mark { background: #fdecea; color: var(--alert); border-color: #f6cfca; }
    .t-now .t-mark { background: var(--blue-tint); border-color: var(--blue-soft); }
    .t-pulse { width: 12px; height: 12px; border-radius: 50%; background: var(--blue); position: relative; }
    .t-pulse::after { content: ''; position: absolute; inset: -5px; border-radius: 50%; border: 2px solid var(--blue); animation: t-ring 1.6s ease-out infinite; }
    @keyframes t-ring { from { opacity: .8; transform: scale(.6); } to { opacity: 0; transform: scale(1.5); } }
    .t-body h3 { font-size: var(--text-body); font-weight: 500; margin: .35rem 0 .2rem; }
    .t-body p { margin: 0; color: var(--ink-2); font-size: var(--text-secondary); }
    .t-now .t-body h3 { color: var(--blue); }
    .t-bad .t-body h3 { color: var(--alert); }
    .t-todo .t-body { opacity: .6; }

    .token-box { margin: 0 1.5rem 1.5rem; padding: 1.1rem 1.25rem; border-radius: var(--radius); background: var(--navy); color: #fff; }
    .token-box span { font-size: var(--text-meta); opacity: .75; }
    .token-box b { display: block; font-size: 2.2rem; letter-spacing: .04em; margin: .1rem 0 .35rem; }
    .token-box p { margin: 0; font-size: var(--text-secondary); opacity: .85; }

    .next { margin: 0 1.5rem 1.5rem; padding: 1rem 1.1rem; border-radius: var(--radius); background: var(--wash); }
    .next h3 { font-size: var(--text-body); font-weight: 500; margin: 0 0 .6rem; }
    .next p { margin: 0 0 .6rem; }
    .refs { list-style: none; margin: 0; padding: 0; display: grid; gap: .5rem; }
    .refs li { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .6rem .75rem; background: var(--paper); border: 1px solid var(--line); border-radius: 10px; }
    .refs li div { display: flex; flex-direction: column; min-width: 0; }

    .facts { display: grid; grid-template-columns: 6rem minmax(0, 1fr); gap: .45rem .75rem; margin: .5rem 0 0; font-size: var(--text-secondary); }
    .facts dt { color: var(--ink-3); font-weight: 400; }
    .facts dd { margin: 0; overflow-wrap: anywhere; }
    .call-112 { font-size: var(--text-secondary); color: #8a1c13; background: #fdecea; border-radius: 10px; padding: .7rem .85rem; margin: 0; }
    .call-112 a { color: inherit; font-weight: 600; }

    .missing { text-align: center; padding: 4rem 0; }
    .missing h1 { font-size: 2rem; font-weight: 500; margin-bottom: .5rem; }
    .missing p { color: var(--ink-2); margin-bottom: 1.25rem; }

    @media (max-width: 991.98px) { .st-grid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 575.98px) {
      .track { padding: 1rem 1rem .25rem; }
      .token-box, .next { margin: 0 1rem 1rem; }
      .refs li { flex-direction: column; align-items: stretch; }
    }
  `,
})
export class SosStatusPage {
  readonly id = input<string>('');

  private readonly db = inject(DbService);
  private readonly emergencies = inject(EmergencyService);
  private readonly hs = inject(HospitalService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly sos = inject(SosService);

  protected readonly confirmCancel = signal(false);
  protected readonly busy = signal(false);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  /** Live data only: true until the alert has been fetched by its link. */
  protected readonly loading = signal(this.db.remote);
  /** Did this device send the alert? Only then may it cancel or re-route. */
  protected readonly owner = computed(() => {
    this.req();
    return this.emergencies.ownsSos(this.id());
  });

  constructor() {
    // Visitors can't read alerts directly, so fetch this one by its link and
    // keep it fresh while the page is open.
    effect((onCleanup) => {
      const id = this.id();
      if (!this.db.remote || !this.browser) return;
      let alive = true;
      const load = () =>
        this.emergencies
          .loadSos(id)
          .catch(() => false)
          .then(() => alive && this.loading.set(false));
      this.loading.set(true);
      load();
      const timer = setInterval(() => document.visibilityState === 'visible' && load(), 8000);
      onCleanup(() => {
        alive = false;
        clearInterval(timer);
      });
    });
  }

  /** Only SOS (guest) alerts are shown here; account holders track theirs in the patient area. */
  protected readonly req = computed(() => {
    this.db.emergencies();
    const r = this.emergencies.get(this.id());
    return r?.via_sos ? r : undefined;
  });
  protected readonly hospital = computed(() => {
    const r = this.req();
    return r ? this.hs.hospital(r.hospital_id) : undefined;
  });
  protected readonly caller = computed(() => {
    this.db.profiles();
    return this.hs.profile(this.req()?.patient_id);
  });
  protected readonly callerName = computed(() => {
    const p = this.caller();
    return p && !(p.first_name === 'Emergency' && p.last_name === 'caller') ? fullName(p) : 'Not given';
  });
  protected readonly dist = computed(() => {
    const r = this.req(), h = this.hospital();
    if (!r || !h) return null;
    const km = distanceKm(r.patient_lat, r.patient_lng, h.latitude, h.longitude);
    return { km, minutes: driveMinutes(km) };
  });
  protected readonly child = computed(() => {
    this.db.emergencies();
    const r = this.req();
    return r ? this.emergencies.childOf(r) : undefined;
  });
  protected readonly referrals = computed(() => {
    this.db.hospitals();
    const r = this.req();
    return r?.status === 'declined' ? this.emergencies.referralsFor(r) : [];
  });

  protected readonly headline = computed(() => {
    switch (this.req()?.status) {
      case 'pending': return 'Waiting for the team';
      case 'accepted': return 'Accepted';
      case 'declined': return 'Declined';
      case 'cancelled': return 'Cancelled';
      default: return '';
    }
  });

  /** The five SOS steps, with the last one reflecting the hospital's reply. */
  protected readonly steps = computed<{ title: string; body: string; state: StepState }[]>(() => {
    const r = this.req();
    if (!r) return [];
    const h = this.hospital()?.name ?? 'the hospital';
    const phone = this.caller()?.phone_number ?? 'your phone';
    const last: { title: string; body: string; state: StepState } =
      r.status === 'accepted'
        ? { title: 'Emergency response', body: `${h} accepted your alert and is expecting you. Your token is ${r.token_code}.`, state: 'done' }
        : r.status === 'declined'
          ? { title: 'Emergency response', body: `${h} can’t take this case: ${r.refusal_reason ?? 'no reason given'}.`, state: 'bad' }
          : r.status === 'cancelled'
            ? { title: 'Emergency response', body: 'You cancelled this alert.', state: 'bad' }
            : { title: 'Emergency response', body: `The team is reviewing your alert and will call you on ${phone}.`, state: 'now' };
    return [
      { title: 'Emergency raised', body: r.on_behalf ? 'Raised on someone else’s behalf, without an account.' : 'Raised from the SOS button, without an account.', state: 'done' },
      { title: 'Basic information shared', body: [this.callerName() !== 'Not given' ? this.callerName() : null, phone, r.caller_landmark].filter(Boolean).join(' · '), state: 'done' },
      { title: 'Emergency alert submitted', body: `Reference ${r.reference} was created for this case.`, state: 'done' },
      { title: 'Emergency department notified', body: `${h}’s triage desk received an immediate alert.`, state: 'done' },
      last,
    ];
  });

  protected category(r: EmergencyRequest): string {
    return categoryLabel(r.triage_category);
  }

  protected hospitalName(id: string): string {
    return this.hs.hospital(id)?.name ?? 'another hospital';
  }

  protected async cancel(r: EmergencyRequest): Promise<void> {
    this.confirmCancel.set(false);
    try {
      await this.emergencies.cancelSos(r.id);
      this.toast.show(`Alert ${r.reference} cancelled.`, 'success');
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    }
  }

  protected async reroute(r: EmergencyRequest, hospitalId: string): Promise<void> {
    if (this.busy()) return;
    const caller = this.caller();
    if (!caller) return;
    this.busy.set(true);
    try {
      const next = await this.emergencies.submitSos({
        name: this.callerName() === 'Not given' ? '' : fullName(caller), phone: caller.phone_number, on_behalf: !!r.on_behalf,
        landmark: r.caller_landmark ?? '', hospital_id: hospitalId, triage_category: r.triage_category, severity: r.severity,
        symptoms: r.symptoms, patient_lat: r.patient_lat, patient_lng: r.patient_lng, referred_from_id: r.id,
      });
      this.sos.remember(next.id);
      this.toast.show(`Alert ${next.reference} sent to ${this.hospitalName(hospitalId)}.`, 'success');
      this.router.navigate(['/sos', next.id]);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    } finally {
      this.busy.set(false);
    }
  }
}
