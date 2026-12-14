import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DbService } from '../../core/services/db.service';
import { QueueService } from '../../core/services/queue.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { AuthService } from '../../core/services/auth.service';
import { QueueEntry } from '../../core/models';
import { minutesSince, relativeTime, todayISO } from '../../core/utils';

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
  imports: [RouterLink],
  template: `
    <section class="lq" [class.lq-compact]="!showIntro()" id="live-queue" aria-labelledby="lq-h">
      <div class="wrap">
        <div class="lq-head">
          @if (showIntro()) {
            <div>
              <span class="lq-pill"><span class="pulse" aria-hidden="true"></span> Live queue</span>
              <h2 id="lq-h">Who’s being seen right now in {{ placeLabel() }}</h2>
              <p>Tokens update the moment a doctor calls the next patient. No names, just numbers.</p>
              @if (showMore()) {
                <a routerLink="/queue" class="lq-more">See the full live queue for every hospital <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
              }
            </div>
          } @else {
            <p class="lq-inline" id="lq-h"><span class="pulse" aria-hidden="true"></span> Live in {{ placeLabel() }}. Updates as doctors call patients.</p>
          }
          <div class="lq-totals" aria-label="Queue totals">
            <div><strong>{{ totals().waiting }}</strong><span>waiting</span></div>
            <div><strong>{{ totals().seen }}</strong><span>seen today</span></div>
            <div><strong>{{ totals().clinics }}</strong><span>clinics open</span></div>
          </div>
        </div>

        <div class="lq-grid">
          <div class="boards">
            @for (b of boards(); track b.id) {
              <article class="board" [class.calling]="b.calling">
                <header class="b-top">
                  <span class="b-hosp">{{ b.hospital }}</span>
                  <span class="b-state">
                    @if (b.calling) { <span class="ring" aria-hidden="true"></span> Calling now } @else { In consultation }
                  </span>
                </header>
                <p class="b-token" [attr.aria-label]="'Now serving ' + (b.now?.token_code ?? 'no one')">{{ b.now?.token_code ?? '—' }}</p>
                <p class="b-dept">{{ b.dept }}, {{ b.doctor }}@if (isAll()) { <span class="b-city">{{ b.city }}</span> }</p>
                <dl class="b-stats">
                  <div><dt>Waiting</dt><dd>{{ b.waiting }}</dd></div>
                  <div><dt>Est. wait</dt><dd>~{{ b.waitMin }} min</dd></div>
                  @if (b.emergencies) {
                    <div class="b-emg"><dt>Emergency</dt><dd>{{ b.emergencies }} first</dd></div>
                  } @else {
                    <div><dt>Seen</dt><dd>{{ b.seen }}</dd></div>
                  }
                </dl>
                <a class="b-link" [href]="'/display/' + b.id" target="_blank" rel="noopener">
                  Waiting room screen <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i>
                </a>
              </article>
            } @empty {
              <div class="board board-empty">
                <p class="b-hosp">No clinics are running in {{ placeLabel() }} right now.</p>
                <p class="b-dept">Morning clinics usually open at 8:00 am. You can still book ahead.</p>
              </div>
            }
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
              <p>Booked today? Check in on arrival and your token appears here.</p>
              <a class="track" [routerLink]="auth.user() ? auth.homeFor() : '/login'">
                <span>Track my token</span><span class="track-ico" aria-hidden="true"><i class="bi bi-arrow-up-right"></i></span>
              </a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .lq { background: var(--ink); color: #fff; padding: 5rem 0; margin: 2rem .75rem 0; border-radius: 36px; }
    .lq-compact { padding-top: 2.75rem; }
    .lq-compact .lq-head { align-items: center; margin-bottom: 1.5rem; }
    .lq-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 2rem; flex-wrap: wrap; margin-bottom: 2.25rem; }
    .lq-pill { display: inline-flex; align-items: center; gap: .55rem; padding: .35rem .85rem; border-radius: 999px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); font-size: .85rem; font-weight: 600; }
    .lq h2 { color: #fff; font-size: clamp(2rem, 4vw, 3.1rem); line-height: 1.05; margin: 1rem 0 .6rem; max-width: 16ch; }
    .lq-head p { color: rgba(255,255,255,.68); margin: 0; max-width: 34rem; }
    .lq-more { display: inline-flex; align-items: center; gap: .4rem; margin-top: 1.1rem; color: var(--pink); font-weight: 700; text-decoration: none; }
    .lq-more:hover { color: #fff; }
    .lq-more i { transition: transform 160ms ease; }
    .lq-more:hover i { transform: translateX(3px); }
    .lq-inline { display: inline-flex; align-items: center; gap: .6rem; margin: 0; color: rgba(255,255,255,.75); font-weight: 500; }
    .b-city { display: inline-block; margin-left: .45rem; padding: .05rem .5rem; border-radius: 999px; background: rgba(255,255,255,.1); font-size: .72rem; font-weight: 700; }
    .calling .b-city { background: rgba(20,20,22,.12); }
    .lq-totals { display: flex; gap: .6rem; }
    .lq-totals div { display: flex; flex-direction: column; min-width: 104px; padding: .85rem 1rem; border-radius: 18px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); }
    .lq-totals strong { font-family: var(--font-display); font-size: 1.9rem; font-weight: 600; line-height: 1; }
    .lq-totals span { font-size: .8rem; color: rgba(255,255,255,.6); margin-top: .3rem; }

    .pulse { position: relative; width: 8px; height: 8px; border-radius: 50%; background: #34d399; display: inline-block; flex: none; }
    .pulse::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: #34d399; animation: lq-pulse 2s ease-out infinite; }
    @keyframes lq-pulse { 0% { transform: scale(1); opacity: .6; } 100% { transform: scale(3); opacity: 0; } }

    .lq-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 1rem; align-items: start; }
    .boards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr)); gap: 1rem; min-width: 0; }
    .board { display: flex; flex-direction: column; padding: 1.2rem 1.3rem; border-radius: 24px; background: #1f1f24; border: 1px solid rgba(255,255,255,.08); transition: background-color 300ms ease, border-color 300ms ease; }
    .board.calling { background: var(--pink); color: var(--ink); border-color: var(--pink); }
    .b-top { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
    .b-hosp { font-weight: 700; font-size: .92rem; line-height: 1.3; margin: 0; }
    .b-state { flex: none; display: inline-flex; align-items: center; gap: .4rem; font-size: .72rem; font-weight: 700; padding: .2rem .55rem; border-radius: 999px; background: rgba(255,255,255,.08); color: rgba(255,255,255,.75); }
    .calling .b-state { background: var(--ink); color: #fff; }
    .ring { width: 7px; height: 7px; border-radius: 50%; background: var(--pink); animation: lq-blink 1s steps(2, jump-none) infinite; }
    @keyframes lq-blink { 50% { opacity: .2; } }
    .b-token { font-family: var(--font-display); font-weight: 600; font-size: clamp(2.2rem, 3.2vw, 2.7rem); line-height: 1; margin: 1.4rem 0 .35rem; letter-spacing: 0; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .b-dept { margin: 0; font-size: .85rem; color: rgba(255,255,255,.62); }
    .calling .b-dept { color: rgba(20,20,22,.7); }
    .b-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; margin: 1.1rem 0 .9rem; padding-top: .9rem; border-top: 1px solid rgba(255,255,255,.1); }
    .calling .b-stats { border-top-color: rgba(20,20,22,.15); }
    .b-stats div { display: flex; flex-direction: column; }
    .b-stats dt { font-size: .7rem; font-weight: 600; color: rgba(255,255,255,.5); }
    .calling .b-stats dt { color: rgba(20,20,22,.6); }
    .b-stats dd { margin: 0; font-weight: 700; font-size: .95rem; }
    .b-emg dd, .b-emg dt { color: #fca5a5 !important; }
    .calling .b-emg dd, .calling .b-emg dt { color: #991b1b !important; }
    .b-link { margin-top: auto; font-size: .8rem; font-weight: 600; color: rgba(255,255,255,.7); text-decoration: none; display: inline-flex; gap: .35rem; align-items: center; }
    .b-link:hover { color: #fff; text-decoration: underline; text-underline-offset: 3px; }
    .calling .b-link { color: var(--ink); }
    .board-empty { grid-column: 1 / -1; }

    .feed { padding: 1.25rem; border-radius: 24px; background: #fff; color: var(--ink); }
    .feed h3 { font-family: var(--font-ui); font-size: 1rem; font-weight: 700; letter-spacing: 0; margin: 0 0 .75rem; }
    .feed-list { list-style: none; margin: 0; padding: 0; }
    .feed-list li { display: flex; align-items: center; gap: .75rem; padding: .65rem 0; border-bottom: 1px solid var(--border); }
    .feed-tok { flex: none; min-width: 72px; text-align: center; font-family: var(--font-display); font-weight: 600; font-size: .95rem; padding: .35rem .5rem; border-radius: 10px; background: var(--lavender); }
    .feed-tok.emg { background: var(--emergency-tint); color: var(--emergency); }
    .feed-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .feed-text strong { font-size: .85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .feed-text span { font-size: .78rem; color: var(--ink-3); }
    .feed-time { flex: none; font-size: .75rem; color: var(--ink-3); }
    .feed-empty { color: var(--ink-2); font-size: .9rem; }
    .feed-cta { margin-top: 1rem; padding: 1rem; border-radius: 18px; background: var(--surface-sunk); }
    .feed-cta p { margin: 0 0 .75rem; font-size: .85rem; color: var(--ink-2); }
    .track { display: flex; align-items: center; justify-content: space-between; height: 48px; padding: 0 5px 0 1.1rem; border-radius: 999px; background: var(--ink); color: #fff; font-weight: 700; text-decoration: none; }
    .track:hover { color: #fff; background: #2a2a30; }
    .track-ico { width: 38px; height: 38px; border-radius: 50%; background: var(--pink); color: var(--ink); display: grid; place-items: center; transition: transform 200ms ease; }
    .track:hover .track-ico { transform: rotate(45deg); }

    @media (max-width: 1099.98px) { .lq-grid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .lq { padding: 3.25rem 0; margin: 1.5rem .5rem 0; border-radius: 26px; }
      .lq-totals { width: 100%; }
      .lq-totals div { flex: 1; min-width: 0; }
      .b-token { font-size: 2.4rem; }
    }
    @media (prefers-reduced-motion: reduce) { .pulse::after, .ring { animation: none; } }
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

  protected hospitalName(id: string): string {
    return this.hs.hospital(id)?.name ?? '';
  }
}
