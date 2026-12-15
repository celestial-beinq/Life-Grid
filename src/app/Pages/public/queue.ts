import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { LiveQueueComponent } from '../home/live-queue';
import { DbService } from '../../core/services/db.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { QueueService } from '../../core/services/queue.service';
import { QueueEntry } from '../../core/models';
import { todayISO } from '../../core/utils';

/** "reg 7", "REG007", "7" → "REG-007"; "emg-1" → "EMG-001". */
export function normalizeToken(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/\s+/g, '');
  const m = s.match(/^(REG|EMG)?-?(\d{1,4})$/);
  if (!m) return null;
  return `${m[1] ?? 'REG'}-${m[2].padStart(3, '0')}`;
}

type Lookup =
  | { kind: 'idle' }
  | { kind: 'invalid' }
  | { kind: 'missing'; token: string; hospital: string }
  | { kind: 'found'; entry: QueueEntry; hospital: string; ahead: number; waitMin: number };

/**
 * Public live queue: every hospital's board, open to everyone without signing in,
 * plus a token checker. Shows tokens only — never patient names or details.
 */
@Component({
  selector: 'app-public-queue',
  imports: [FormsModule, RouterLink, Header, FooterComponent, LiveQueueComponent],
  template: `
    <app-header />

    <main id="main">
      <section class="wrap intro">
        <div class="intro-copy">
          <span class="carely-pill">Live queue · open to everyone</span>
          <h1>See every hospital’s queue, live.</h1>
          <p>Which token each clinic is serving, how many people are waiting and roughly how long it will take. No account needed, and no names are ever shown.</p>
        </div>

        <form class="finder" (ngSubmit)="check()" aria-labelledby="find-h">
          <h2 id="find-h">Find my token</h2>
          <p class="finder-sub">Got a token like REG-014 when you checked in? See where you are in line.</p>
          <label for="f-hosp">Hospital</label>
          <select id="f-hosp" name="hosp" [ngModel]="hospitalId()" (ngModelChange)="hospitalId.set($event); reset()">
            @for (group of hospitalGroups(); track group.city) {
              <optgroup [label]="group.city">
                @for (h of group.list; track h.id) { <option [value]="h.id">{{ h.name }}</option> }
              </optgroup>
            }
          </select>
          <label for="f-token">Your token</label>
          <div class="token-row">
            <input id="f-token" name="token" placeholder="e.g. REG-014" autocomplete="off" [ngModel]="token()"
                   (ngModelChange)="token.set($event); reset()" aria-describedby="f-result" />
            <button type="submit" class="pill pill-dark">Check</button>
          </div>

          <div id="f-result" class="result" role="status" aria-live="polite">
            @switch (view().kind) {
              @case ('invalid') {
                <p class="r r-warn">Enter a token like REG-014 or EMG-002. It’s on your check-in screen and SMS.</p>
              }
              @case ('missing') {
                @let r = asMissing();
                <p class="r r-warn"><strong>{{ r.token }}</strong> isn’t in today’s queue at {{ r.hospital }}. Check the hospital, or ask the front desk if you haven’t checked in yet.</p>
              }
              @case ('found') {
                @let r = asFound();
                <div class="r r-found" [class]="'r r-found st-' + r.entry.status">
                  <span class="r-token">{{ r.entry.token_code }}</span>
                  @switch (r.entry.status) {
                    @case ('waiting') {
                      <p><strong>{{ r.ahead === 0 ? 'You’re next' : r.ahead + ' ahead of you' }}</strong>
                        <span>About {{ r.waitMin }} min at {{ r.hospital }}. This updates live.</span></p>
                    }
                    @case ('called') { <p><strong>It’s your turn</strong><span>Go to the consulting room now.</span></p> }
                    @case ('in_consultation') { <p><strong>With the doctor</strong><span>This token is in consultation.</span></p> }
                    @case ('completed') { <p><strong>Seen</strong><span>This consultation has finished.</span></p> }
                    @case ('no_show') { <p><strong>Missed</strong><span>This token was called twice. Speak to the front desk.</span></p> }
                  }
                </div>
              }
            }
          </div>
          <p class="finder-foot">Booked with an account? <a routerLink="/login">Sign in</a> for SMS alerts.</p>
        </form>
      </section>

      <div class="wrap scope-row">
        <div class="seg" role="group" aria-label="Choose city">
          <button type="button" [attr.aria-pressed]="scope() === 'all'" (click)="scope.set('all')">All cities</button>
          @for (opt of loc.options; track opt.city) {
            <button type="button" [attr.aria-pressed]="scope() === opt.city" (click)="scope.set(opt.city)">{{ opt.city }}</button>
          }
        </div>
      </div>

      <app-live-queue [scope]="scope()" [limit]="0" [showIntro]="false" />
    </main>

    <app-footer />
  `,
  styles: `
    :host { display: block; background: var(--canvas); }
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .intro { display: grid; grid-template-columns: 1.1fr .9fr; gap: 3rem; align-items: start; padding-top: 3rem; padding-bottom: 2.5rem; }
    .intro h1 { font-size: clamp(2.4rem, 5vw, 4rem); line-height: 1.02; margin: 1.1rem 0 1rem; max-width: 14ch; }
    .intro-copy p { color: var(--ink-2); font-size: 1.08rem; line-height: 1.6; max-width: 34rem; }

    .finder { background: #fff; border: 1px solid var(--border); border-radius: 28px; padding: 1.6rem; box-shadow: 0 24px 60px -34px rgba(20,20,22,.3); }
    .finder h2 { font-family: var(--font-ui); font-size: 1.25rem; font-weight: 700; letter-spacing: 0; margin: 0 0 .25rem; }
    .finder-sub { color: var(--ink-2); font-size: .9rem; margin: 0 0 1.1rem; }
    .finder label { display: block; font-weight: 600; font-size: .88rem; margin: 0 0 .4rem; }
    .finder select, .finder input {
      width: 100%; height: 50px; border: 1px solid var(--border-strong); border-radius: 14px; padding: 0 1rem; font: inherit; color: var(--ink); background: #fff; margin-bottom: 1rem;
    }
    .finder select:focus, .finder input:focus { outline: 0; border-color: var(--ink); box-shadow: 0 0 0 3px rgba(246,157,255,.35); }
    .token-row { display: flex; gap: .5rem; }
    .token-row input { margin: 0; text-transform: uppercase; font-weight: 600; letter-spacing: .02em; }
    .token-row input::placeholder { text-transform: none; font-weight: 400; letter-spacing: 0; }
    .token-row .pill { height: 50px; padding: 0 1.4rem; }
    .result { min-height: 0; }
    .r { margin: 1rem 0 0; border-radius: 16px; padding: .85rem 1rem; font-size: .9rem; }
    .r-warn { background: var(--amber-tint); color: #7c4a03; }
    .r-found { display: flex; align-items: center; gap: 1rem; background: var(--lavender); }
    .r-found p { margin: 0; display: flex; flex-direction: column; }
    .r-found p span { color: var(--ink-2); }
    .r-token { font-family: var(--font-display); font-weight: 600; font-size: 1.6rem; white-space: nowrap; }
    .st-called { background: var(--pink); }
    .st-called p span { color: var(--ink); }
    .st-completed { background: #e6f6ef; }
    .st-no_show { background: var(--emergency-tint); }
    .finder-foot { margin: 1rem 0 0; font-size: .85rem; color: var(--ink-2); }
    .finder-foot a { color: var(--ink); font-weight: 700; }

    .scope-row { display: flex; justify-content: flex-start; margin-bottom: -.5rem; }

    @media (max-width: 991.98px) { .intro { grid-template-columns: minmax(0, 1fr); gap: 2rem; } }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .intro { padding-top: 1.5rem; padding-bottom: 2rem; }
      .finder { padding: 1.25rem; border-radius: 22px; }
    }
  `,
})
export class PublicQueuePage {
  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  private readonly queue = inject(QueueService);
  protected readonly loc = inject(LocationService);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly scope = signal<string>(this.params.get('city') ?? 'all');
  protected readonly hospitalId = signal<string>(this.params.get('hospital') ?? this.hs.inCity(this.loc.city())[0]?.id ?? '');
  protected readonly token = signal(this.params.get('token') ?? '');
  protected readonly result = signal<Lookup>({ kind: 'idle' });
  private readonly lookupCode = signal<string | null>(null);

  protected readonly hospitalGroups = computed(() =>
    this.loc.options.map((o) => ({ city: o.city, list: this.hs.inCity(o.city) })).filter((g) => g.list.length),
  );

  constructor() {
    if (this.params.get('token')) this.check();
  }

  /** Re-evaluates on every data change so an open result stays live. */
  protected check(): void {
    const code = normalizeToken(this.token());
    if (!code) {
      this.result.set({ kind: 'invalid' });
      return;
    }
    this.token.set(code);
    this.result.set({ kind: 'idle' });
    this.lookupCode.set(code);
  }

  protected reset(): void {
    this.lookupCode.set(null);
    this.result.set({ kind: 'idle' });
  }

  /** Live view of the looked-up entry (tracks queue changes after "Check"). */
  private readonly live = computed<Lookup | null>(() => {
    const code = this.lookupCode();
    if (!code) return null;
    this.db.now();
    const today = todayISO();
    const entry = this.db.queues().find((q) => q.hospital_id === this.hospitalId() && q.queue_date === today && q.token_code === code);
    const hospital = this.hs.hospital(this.hospitalId())?.name ?? 'this hospital';
    if (!entry) return { kind: 'missing', token: code, hospital };
    const st = this.queue.standing(entry);
    return { kind: 'found', entry, hospital, ahead: st.ahead, waitMin: st.waitMin };
  });

  protected readonly view = computed<Lookup>(() => this.live() ?? this.result());

  protected asMissing() {
    return this.view() as Extract<Lookup, { kind: 'missing' }>;
  }
  protected asFound() {
    return this.view() as Extract<Lookup, { kind: 'found' }>;
  }
}
