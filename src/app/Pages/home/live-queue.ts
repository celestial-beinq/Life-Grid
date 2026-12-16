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
                      <app-flap [code]="b.now.token_code" [tone]="b.now.queue_type === 'emergency' ? 'emg' : 'reg'" size="1.3rem" />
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
                  <p class="b-hosp">No clinics are running in {{ placeLabel() }} right now.</p>
                  <p class="b-dept">Morning clinics usually open at 8:00 AM. You can still book ahead.</p>
                </div>
              }
            </div>

            <dl class="pb-foot" aria-label="Queue totals">
              <div><dd>{{ totals().waiting }}</dd><dt>waiting now</dt></div>
              <div><dd>{{ totals().seen }}</dd><dt>seen today</dt></div>
              <div><dd>{{ totals().clinics }}</dd><dt>{{ totals().clinics === 1 ? 'clinic' : 'clinics' }} calling</dt></div>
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
    .lq { padding: 4.5rem 0; background: var(--bottle); color: var(--on-dark); --live: var(--mint); }
    .lq-compact { padding: 0; background: transparent; }
    .lq-compact .wrap { padding: 0; max-width: none; }
    .lq a:focus-visible { outline-color: var(--amber-sign); }
    .lq-intro { margin-bottom: 2rem; }
    .lq h2 { font-size: clamp(2rem, 4vw, 3.2rem); font-weight: 900; letter-spacing: -0.03em; line-height: 0.98; margin: 0 0 0.75rem; max-width: 18ch; color: var(--on-dark); }
    .lq-intro p { color: var(--on-dark-2); margin: 0; max-width: 34rem; font-size: 1.05rem; }

    .lq-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1rem; align-items: stretch; }

    /* The board */
    .panel-board { background: var(--flap); border-radius: var(--radius-lg); box-shadow: inset 0 0 0 1px var(--bottle-3); padding: 1.1rem 1.25rem 1.25rem; min-width: 0; }
    .pb-top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 0.9rem; font-size: 0.82rem; font-weight: 700; color: var(--mint); }
    .pb-live { display: inline-flex; align-items: center; gap: 0.55rem; margin: 0; }
    .pb-time { color: var(--on-dark-3); font-weight: 500; font-variant-numeric: tabular-nums; }
    .pb-cols, .board:not(.board-empty) { display: grid; grid-template-columns: 11.5rem minmax(0, 1.4fr) 8rem minmax(0, 1.25fr) 2.5rem; gap: 1rem; align-items: center; }
    .pb-cols { padding: 0 1rem 0.35rem; font-size: 0.76rem; font-weight: 500; color: #7fa79b; }
    .boards { display: grid; gap: 6px; }
    .board { background: var(--bottle-2); border-radius: var(--radius); padding: 0.75rem 1rem; transition: background-color 300ms ease, box-shadow 300ms ease; }
    .board.calling { box-shadow: inset 3px 0 0 var(--amber-sign); }
    .b-token { margin: 0; color: var(--on-dark-3); font-family: var(--font-display); font-weight: 800; font-size: 1.3rem; }
    .b-where { display: flex; flex-direction: column; min-width: 0; }
    .b-hosp { font-weight: 700; font-size: 0.98rem; line-height: 1.3; margin: 0; color: var(--on-dark); }
    .b-dept { margin: 0.1rem 0 0; font-size: 0.84rem; color: var(--on-dark-3); }
    .b-city { display: inline-block; margin-left: 0.4rem; padding: 0 0.4rem; border-radius: 3px; background: var(--bottle-3); color: var(--on-dark-2); font-size: 0.72rem; font-weight: 700; }
    .b-state { font-weight: 700; color: var(--amber-sign); font-size: 0.98rem; white-space: nowrap; }
    .b-state.b-in { color: var(--mint); }
    .b-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 0; }
    .b-stats div { display: flex; flex-direction: column; min-width: 0; }
    .b-stats dt { font-size: 0.7rem; font-weight: 500; color: #7fa79b; }
    .b-stats dd { margin: 0; font-weight: 700; font-size: 0.92rem; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--on-dark); }
    .b-emg dt, .b-emg dd { color: var(--alarm); }
    .b-link { display: inline-grid; place-items: center; width: 36px; height: 36px; border-radius: var(--radius-xs); color: var(--on-dark-3); text-decoration: none; justify-self: end; }
    .b-link:hover { background: var(--bottle-3); color: var(--amber-sign); }
    .board-empty { padding: 1.5rem 1rem; }
    .board-empty .b-dept { margin-top: 0.35rem; }

    .pb-foot { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 0.75rem 2.5rem; margin: 1.1rem 0 0; padding-top: 1rem; border-top: 1px dashed var(--bottle-line); }
    .pb-foot div { display: flex; flex-direction: column-reverse; }
    .pb-foot dd { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: 2rem; line-height: 1; color: var(--on-dark); font-variant-numeric: tabular-nums; }
    .pb-foot dt { font-size: 0.85rem; font-weight: 500; color: var(--on-dark-3); margin-top: 0.2rem; }
    .lq-more { margin-left: auto; font-weight: 700; color: var(--amber-sign); align-self: center; }
    .lq-more:hover { color: #fff; }

    /* Latest calls */
    .feed { display: flex; flex-direction: column; padding: 1.1rem 1.25rem 1.25rem; border-radius: var(--radius-lg); background: var(--bottle-2); box-shadow: inset 0 0 0 1px var(--bottle-3); }
    .feed h3 { font-size: 1.05rem; margin: 0 0 0.4rem; letter-spacing: 0; color: var(--on-dark); }
    .feed-list { list-style: none; margin: 0; padding: 0; }
    .feed-list li { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0; border-bottom: 1px solid var(--bottle-3); }
    .feed-tok { flex: none; min-width: 72px; font-family: var(--font-display); font-weight: 800; font-size: 1rem; color: var(--amber-sign); font-variant-numeric: tabular-nums; }
    .feed-tok.emg { color: var(--alarm); }
    .feed-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .feed-text strong { font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--on-dark); }
    .feed-text span { font-size: 0.78rem; color: var(--on-dark-3); }
    .feed-time { flex: none; font-size: 0.75rem; color: var(--on-dark-3); }
    .feed-empty { color: var(--on-dark-3); font-size: 0.9rem; }
    .feed-cta { margin-top: auto; padding-top: 1rem; }
    .feed-cta p { margin: 0 0 0.75rem; font-size: 0.85rem; color: var(--on-dark-2); }

    @media (max-width: 1099.98px) { .lq-grid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 899.98px) {
      .pb-cols { display: none; }
      .board:not(.board-empty) { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'tok state link' 'where where where' 'stats stats stats'; gap: 0.6rem 0.75rem; }
      .b-token { grid-area: tok; } .b-where { grid-area: where; } .b-state { grid-area: state; justify-self: start; }
      .b-stats { grid-area: stats; padding-top: 0.6rem; border-top: 1px solid var(--bottle-3); } .b-link { grid-area: link; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .lq { padding: 3rem 0; }
      .panel-board { padding: 0.9rem 0.75rem 1rem; }
      .board { padding: 0.75rem; }
      .pb-foot { gap: 0.75rem 1.5rem; }
      .pb-foot dd { font-size: 1.6rem; }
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
  /** Maximum clinics on the board; 0 shows every clinic. */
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
