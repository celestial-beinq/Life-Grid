import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Flap } from '../../shared/flap';
import { DbService } from '../../core/services/db.service';
import { QueueService } from '../../core/services/queue.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { AuthService } from '../../core/services/auth.service';
import { QueueEntry } from '../../core/models';
import { minutesSince, prettyTime, relativeTime, todayISO } from '../../core/utils';

interface Board {
  id: string;
  hospital: string;
  city: string;
  dept: string;
  doctor: string;
  now: QueueEntry | undefined;
  calling: boolean;
  waiting: number;
  emergencies: number;
  waitMin: number;
  seen: number;
}

/**
 * Landing-page live queue board. Every number comes from today's queue rows —
 * the same data doctors change from the consult desk — so it moves when they
 * call, start or finish a patient (including from another browser tab).
 * Shows tokens only, never patient names.
 */
@Component({
  selector: 'app-live-queue',
  imports: [RouterLink, Flap],
  template: `
    <section class="lq" [class.lq-compact]="!showIntro()" id="live-queue" aria-labelledby="lq-h">
      <div class="wrap">
        @if (showIntro()) {
          <div class="lq-intro">
            <h2 id="lq-h">Who’s being seen right now in {{ placeLabel() }}</h2>
            <p>Tokens flip the moment a doctor calls the next patient. Numbers only, never names.</p>
          </div>
        }

        <div class="lq-grid">
          <div class="panel-board">
            <div class="pb-top">
              @if (showIntro()) {
                <span class="pb-live"><span class="live-dot" aria-hidden="true"></span> Now serving in {{ placeLabel() }}</span>
              } @else {
                <p class="pb-live" id="lq-h"><span class="live-dot" aria-hidden="true"></span> Now serving in {{ placeLabel() }}</p>
              }
              <span class="pb-time">Updated {{ clock() }}</span>
            </div>

            <div class="pb-cols" aria-hidden="true">
              <span>Token</span><span>Hospital</span><span>Status</span><span>Queue</span>
            </div>

            <div class="boards">
              @for (b of boards(); track b.id) {
                <article class="board" [class.calling]="b.calling">
                  <p class="b-token" [attr.aria-label]="'Now serving ' + (b.now?.token_code ?? 'no one')">
                    @if (b.now) {
                      <app-flap [code]="b.now.token_code" [tone]="b.now.queue_type === 'emergency' ? 'emg' : 'reg'" size="1.1rem" />
                    } @else { — }
                  </p>
                  <div class="b-where">
                    <span class="b-hosp">{{ b.hospital }}</span>
                    <span class="b-dept">{{ b.dept }}, {{ b.doctor }}@if (isAll()) { <span class="b-city">{{ b.city }}</span> }</span>
                  </div>
                  <span class="b-state" [class.b-in]="!b.calling">{{ b.calling ? 'Calling now' : 'With doctor' }}</span>
                  <dl class="b-stats">
                    <div><dt>Waiting</dt><dd>{{ b.waiting }}</dd></div>
                    <div><dt>Est. wait</dt><dd>~{{ b.waitMin }} min</dd></div>
                    @if (b.emergencies) {
                      <div class="b-emg"><dt>Emergency</dt><dd>{{ b.emergencies }} first</dd></div>
                    } @else {
                      <div><dt>Seen</dt><dd>{{ b.seen }}</dd></div>
                    }
                  </dl>
                  <a class="b-link" [href]="'/display/' + b.id" target="_blank" rel="noopener" [attr.aria-label]="'Open the waiting room screen for ' + b.hospital" title="Waiting room screen">
                    <i class="bi bi-display" aria-hidden="true"></i>
                  </a>
                </article>
              } @empty {
                <div class="board board-empty">
                  <p class="b-hosp">No hospital queues are running in {{ placeLabel() }} right now.</p>
                  <p class="b-dept">Hospital queues usually open at 8:00 AM. You can still book ahead.</p>
                </div>
              }
            </div>

            <dl class="pb-foot" aria-label="Queue totals">
              <div><dd>{{ totals().waiting }}</dd><dt>waiting now</dt></div>
              <div><dd>{{ totals().seen }}</dd><dt>seen today</dt></div>
              <div><dd>{{ totals().clinics }}</dd><dt>{{ totals().clinics === 1 ? 'hospital' : 'hospitals' }} calling</dt></div>
              @if (showMore()) {
                <a routerLink="/queue" class="lq-more">See every hospital’s board</a>
              }
            </dl>
          </div>

          <aside class="feed" aria-labelledby="feed-h">
            <h3 id="feed-h">Latest calls</h3>
            <ol class="feed-list">
              @for (c of recent(); track c.id) {
                <li>
                  <span class="feed-tok" [class.emg]="c.queue_type === 'emergency'">{{ c.token_code }}</span>
                  <span class="feed-text">
                    <strong>{{ hospitalName(c.hospital_id) }}</strong>
                    <span>{{ c.status === 'called' ? 'Called to the room' : c.status === 'in_consultation' ? 'Now with the doctor' : 'Consultation finished' }}</span>
                  </span>
                  <time class="feed-time">{{ relativeTime(c.called_at!, db.now()) }}</time>
                </li>
              } @empty {
                <li class="feed-empty">No calls yet today.</li>
              }
            </ol>
            <div class="feed-cta">
              <p>Booked for today? Check in when you arrive and your token joins this board.</p>
              <a class="btn btn-primary w-100" [routerLink]="auth.user() ? auth.homeFor() : '/login'">Track my token</a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .lq { padding: 4.5rem 0; }
    .lq-compact { padding: 0; }
    .lq-compact .wrap { padding: 0; max-width: none; }
    .lq-intro { margin-bottom: 2rem; }
    .lq h2 { font-size: clamp(2rem, 3.6vw, 2.8rem); font-weight: 500; letter-spacing: -0.045em; line-height: 1.05; margin: 0 0 0.75rem; max-width: 18ch; }
    .lq-intro p { color: var(--ink-2); margin: 0; max-width: 34rem; }

    .lq-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1rem; align-items: stretch; }

    .panel-board { background: var(--paper); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 1.15rem 1.25rem 1.25rem; min-width: 0; }
    .pb-top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 0.9rem; font-size: 0.85rem; }
    .pb-live { display: inline-flex; align-items: center; gap: 0.55rem; margin: 0; font-weight: 500; color: var(--ink); }
    .pb-live .live-dot { --live: var(--ok); }
    .pb-time { color: var(--ink-3); font-family: var(--font-mono); font-size: 0.75rem; }
    .pb-cols, .board:not(.board-empty) { display: grid; grid-template-columns: 9.5rem minmax(0, 1.4fr) 7rem minmax(0, 1.25fr) 2.25rem; gap: 1rem; align-items: center; }
    .pb-cols { padding: 0 0.9rem 0.4rem; font-size: 0.74rem; color: var(--ink-3); }
    .boards { display: grid; gap: 6px; }
    .board { background: var(--wash); border-radius: var(--radius); padding: 0.7rem 0.9rem; transition: background-color 300ms ease, box-shadow 300ms ease; }
    .board.calling { background: var(--blue-tint); box-shadow: inset 3px 0 0 var(--blue); }
    .board.calling .b-token ::ng-deep .flaps span { background: #fff; }
    .b-token { margin: 0; color: var(--ink-3); font-family: var(--font-mono); font-size: 1.2rem; }
    .board .flaps > span { background: var(--paper); }
    .board .flaps-emg > span { background: var(--paper); color: var(--alert); }
    .b-where { display: flex; flex-direction: column; min-width: 0; }
    .b-hosp { font-weight: 500; font-size: 0.93rem; line-height: 1.3; margin: 0; color: var(--ink); }
    .b-dept { margin: 0.1rem 0 0; font-size: 0.8rem; color: var(--ink-3); }
    .b-city { display: inline-block; margin-left: 0.4rem; padding: 0 0.45rem; border-radius: 999px; background: var(--paper); color: var(--ink-2); font-size: 0.7rem; }
    .b-state { justify-self: start; font-size: 0.78rem; font-weight: 500; white-space: nowrap; padding: 0.2rem 0.6rem; border-radius: 999px; background: var(--blue); color: #fff; }
    .b-state.b-in { background: var(--ok-tint); color: var(--ok); }
    .b-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 0; }
    .b-stats div { display: flex; flex-direction: column; min-width: 0; }
    .b-stats dt { font-size: 0.68rem; font-weight: 400; color: var(--ink-3); }
    .b-stats dd { margin: 0; font-family: var(--font-mono); font-weight: 500; font-size: 0.88rem; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--ink); }
    .b-emg dt, .b-emg dd { color: var(--alert); }
    .b-link { display: inline-grid; place-items: center; width: 34px; height: 34px; border-radius: var(--radius-sm); color: var(--ink-3); text-decoration: none; justify-self: end; }
    .b-link:hover { background: var(--paper); color: var(--blue); }
    .board-empty { padding: 1.5rem 1rem; }
    .board-empty .b-dept { margin-top: 0.35rem; }

    .pb-foot { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 0.75rem 2.5rem; margin: 1.1rem 0 0; padding-top: 1rem; border-top: 1px solid var(--line); }
    .pb-foot div { display: flex; flex-direction: column-reverse; }
    .pb-foot dd { margin: 0; font-family: var(--font-mono); font-weight: 500; font-size: 1.7rem; letter-spacing: -0.05em; line-height: 1; color: var(--ink); }
    .pb-foot dt { font-size: 0.8rem; font-weight: 400; color: var(--ink-3); margin-top: 0.25rem; }
    .lq-more { margin-left: auto; font-weight: 500; align-self: center; text-decoration: none; }
    .lq-more:hover { text-decoration: underline; }

    .feed { display: flex; flex-direction: column; padding: 1.15rem 1.25rem 1.25rem; border-radius: var(--radius-lg); background: var(--navy); color: #fff; box-shadow: var(--shadow-card); }
    .feed h3 { font-size: 1rem; font-weight: 500; margin: 0 0 0.4rem; letter-spacing: -0.01em; color: #fff; }
    .feed-list { list-style: none; margin: 0; padding: 0; }
    .feed-list li { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
    .feed-tok { flex: none; min-width: 70px; font-family: var(--font-mono); font-weight: 500; font-size: 0.88rem; color: #8fa6ff; }
    .feed-tok.emg { color: #ff8f86; }
    .feed-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .feed-text strong { font-weight: 500; font-size: 0.83rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #fff; }
    .feed-text span { font-size: 0.75rem; color: #8f9bc0; }
    .feed-time { flex: none; font-family: var(--font-mono); font-size: 0.7rem; color: #8f9bc0; }
    .feed-empty { color: #8f9bc0; font-size: 0.9rem; }
    .feed-cta { margin-top: auto; padding-top: 1rem; }
    .feed-cta p { margin: 0 0 0.75rem; font-size: 0.83rem; color: #aab4d4; }

    @media (max-width: 1099.98px) { .lq-grid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 899.98px) {
      .pb-cols { display: none; }
      .board:not(.board-empty) { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'tok state link' 'where where where' 'stats stats stats'; gap: 0.6rem 0.75rem; }
      .b-token { grid-area: tok; } .b-where { grid-area: where; } .b-state { grid-area: state; }
      .b-stats { grid-area: stats; padding-top: 0.6rem; border-top: 1px solid var(--line); } .b-link { grid-area: link; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .lq { padding: 3rem 0; }
      .panel-board { padding: 0.9rem 0.75rem 1rem; }
      .board { padding: 0.75rem; }
      .pb-foot { gap: 0.75rem 1.5rem; }
      .lq-more { margin-left: 0; width: 100%; }
    }
  `,
})
export class LiveQueueComponent {
  protected readonly db = inject(DbService);
  private readonly queue = inject(QueueService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  protected readonly auth = inject(AuthService);
  protected readonly relativeTime = relativeTime;

  /** City to show: null follows the visitor's chosen city, 'all' shows every city. */
  readonly scope = input<string | null>(null);
  /** Maximum hospitals on the board; 0 shows every hospital. */
  readonly limit = input(6);
  /** Show the section's own heading (off when a page already has one). */
  readonly showIntro = input(true);
  /** Link through to the full public /queue page. */
  readonly showMore = input(false);

  protected readonly isAll = computed(() => this.scope() === 'all');
  private readonly city = computed(() => (this.scope() && this.scope() !== 'all' ? this.scope()! : this.loc.city()));
  protected readonly placeLabel = computed(() => (this.isAll() ? 'every city' : this.city()));

  private readonly cityToday = computed(() => {
    const list = this.isAll() ? this.hs.hospitals() : this.hs.inCity(this.city());
    const ids = new Set(list.map((h) => h.id));
    const today = todayISO();
    return this.db.queues().filter((q) => q.queue_date === today && ids.has(q.hospital_id));
  });

  protected readonly boards = computed<Board[]>(() => {
    this.db.now();
    const rows = this.cityToday();
    const byHospital = new Map<string, QueueEntry[]>();
    for (const q of rows) byHospital.set(q.hospital_id, [...(byHospital.get(q.hospital_id) ?? []), q]);

    const out: Board[] = [];
    for (const [hid, list] of byHospital) {
      const active = list
        .filter((q) => q.status === 'called' || q.status === 'in_consultation')
        .sort((a, b) => (b.called_at ?? '').localeCompare(a.called_at ?? ''));
      const calling = active.find((q) => q.status === 'called');
      const now = calling ?? active[0];
      const doctorId = now?.doctor_id ?? list.find((q) => q.doctor_id)?.doctor_id;
      const waiting = list.filter((q) => q.status === 'waiting');
      const avg = this.queue.avgConsultMinutes(doctorId);
      const inRoom = active.find((q) => q.status === 'in_consultation');
      const remaining = inRoom?.started_at ? Math.max(2, avg - minutesSince(inRoom.started_at, this.db.now())) : 0;
      out.push({
        id: hid,
        hospital: this.hs.hospital(hid)?.name ?? '',
        city: this.hs.hospital(hid)?.city ?? '',
        dept: this.hs.department(now?.department_id ?? list.find((q) => q.department_id)?.department_id)?.name ?? 'Emergency',
        doctor: fullName(this.hs.profile(doctorId)),
        now,
        calling: !!calling,
        waiting: waiting.length,
        emergencies: waiting.filter((q) => q.queue_type === 'emergency').length,
        waitMin: Math.round(waiting.length * avg + remaining),
        seen: list.filter((q) => q.status === 'completed').length,
      });
    }
    // Calling first, then busiest.
    const sorted = out.sort((a, b) => Number(b.calling) - Number(a.calling) || b.waiting - a.waiting);
    return this.limit() > 0 ? sorted.slice(0, this.limit()) : sorted;
  });

  protected readonly recent = computed(() =>
    this.cityToday()
      .filter((q) => q.called_at)
      .sort((a, b) => b.called_at!.localeCompare(a.called_at!))
      .slice(0, 6),
  );

  protected readonly totals = computed(() => {
    const rows = this.cityToday();
    return {
      waiting: rows.filter((q) => q.status === 'waiting').length,
      seen: rows.filter((q) => q.status === 'completed').length,
      clinics: this.boards().length,
    };
  });

  /** Clock for the board header, ticking with the shared app clock. */
  protected readonly clock = computed(() => {
    const d = new Date(this.db.now());
    return prettyTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  });

  protected hospitalName(id: string): string {
    return this.hs.hospital(id)?.name ?? '';
  }
}
