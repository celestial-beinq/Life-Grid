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
              <h2 id="lq-h">Who’s being seen right now in {{ placeLabel() }}</h2>
              <p>Tokens change the moment a doctor calls the next patient. Numbers only, never names.</p>
              @if (showMore()) {
                <a routerLink="/queue" class="lq-more">See every hospital’s queue</a>
              }
            </div>
          } @else {
            <p class="lq-inline" id="lq-h"><span class="live-dot" aria-hidden="true"></span> Live in {{ placeLabel() }}. Updates as doctors call patients.</p>
          }
          <dl class="lq-totals" aria-label="Queue totals">
            <div><dt>Waiting</dt><dd>{{ totals().waiting }}</dd></div>
            <div><dt>Seen today</dt><dd>{{ totals().seen }}</dd></div>
            <div><dt>Clinics open</dt><dd>{{ totals().clinics }}</dd></div>
          </dl>
        </div>

        <div class="lq-grid">
          <div class="boards">
            @for (b of boards(); track b.id) {
              <article class="board" [class.calling]="b.calling">
                <header class="b-top">
                  <span class="b-hosp">{{ b.hospital }}</span>
                  @if (b.calling) { <span class="b-state">Calling now</span> }
                </header>
                <p class="b-label">{{ b.calling ? 'Please come in' : 'With the doctor' }}</p>
                <p class="b-token" [class.b-token-emg]="b.now?.queue_type === 'emergency'" [attr.aria-label]="'Now serving ' + (b.now?.token_code ?? 'no one')">{{ b.now?.token_code ?? '—' }}</p>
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
                  Open waiting room screen <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i>
                </a>
              </article>
            } @empty {
              <div class="board board-empty">
                <p class="b-hosp">No clinics are running in {{ placeLabel() }} right now.</p>
                <p class="b-dept">Morning clinics usually open at 8:00 AM. You can still book ahead.</p>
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
    .wrap { max-width: 1200px; margin: 0 auto; padding: 0 1.5rem; }
    .lq { padding: 4.5rem 0; background: var(--wash); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
    .lq-compact { padding: 0; background: transparent; border: 0; }
    .lq-compact .lq-head { align-items: center; margin-bottom: 1.25rem; }
    .lq-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 1.5rem 2rem; flex-wrap: wrap; margin-bottom: 2rem; }
    .lq h2 { font-size: clamp(1.75rem, 3.2vw, 2.4rem); margin: 0 0 0.5rem; max-width: 20ch; }
    .lq-head p { color: var(--ink-2); margin: 0; max-width: 34rem; }
    .lq-more { display: inline-block; margin-top: 0.9rem; font-weight: 700; }
    .lq-inline { display: inline-flex; align-items: center; gap: 0.6rem; margin: 0; color: var(--ink-2); font-weight: 500; }

    .lq-totals { display: flex; margin: 0; background: var(--paper); border: 1px solid var(--line); border-radius: var(--radius-lg); }
    .lq-totals div { padding: 0.75rem 1.25rem; min-width: 110px; }
    .lq-totals div + div { border-left: 1px solid var(--line); }
    .lq-totals dt { font-size: var(--text-meta); color: var(--ink-3); font-weight: 500; }
    .lq-totals dd { margin: 0.15rem 0 0; font-size: 1.6rem; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }

    .lq-grid { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 1.25rem; align-items: start; }
    .boards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr)); gap: 1rem; min-width: 0; }
    .board {
      display: flex; flex-direction: column; padding: 1.1rem 1.25rem 1rem; border-radius: var(--radius-lg);
      background: var(--paper); border: 1px solid var(--line); border-top: 4px solid var(--line-strong);
      transition: border-color 300ms ease, background-color 300ms ease;
    }
    .board.calling { border-top-color: var(--amber); background: #fffcf6; }
    .b-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; min-height: 2.6em; }
    .b-hosp { font-weight: 700; font-size: 0.92rem; line-height: 1.3; margin: 0; }
    .b-state { flex: none; font-size: 0.75rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: var(--radius-xs); background: var(--amber-tint); color: var(--amber); }
    .b-label { margin: 0.9rem 0 0.25rem; font-size: var(--text-meta); color: var(--ink-3); font-weight: 500; }
    .b-token { font-weight: 800; font-size: clamp(2.3rem, 3.4vw, 2.85rem); line-height: 1; margin: 0 0 0.45rem; letter-spacing: -0.02em; white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--teal); }
    .b-token-emg { color: var(--alert); }
    .b-dept { margin: 0; font-size: 0.85rem; color: var(--ink-2); }
    .b-city { display: inline-block; margin-left: 0.4rem; padding: 0 0.4rem; border-radius: var(--radius-xs); background: var(--wash-2); font-size: 0.72rem; font-weight: 700; }
    .b-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 1rem 0 0.8rem; padding-top: 0.8rem; border-top: 1px solid var(--line); }
    .b-stats div { display: flex; flex-direction: column; min-width: 0; }
    .b-stats dt { font-size: 0.72rem; font-weight: 500; color: var(--ink-3); }
    .b-stats dd { margin: 0; font-weight: 700; font-size: 0.95rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .b-emg dt, .b-emg dd { color: var(--alert); }
    .b-link { margin-top: auto; font-size: 0.8rem; font-weight: 600; text-decoration: none; display: inline-flex; gap: 0.35rem; align-items: center; color: var(--ink-2); }
    .b-link:hover { color: var(--teal); text-decoration: underline; }
    .board-empty { grid-column: 1 / -1; border-top-color: var(--line); }

    .feed { padding: 1.1rem 1.25rem 1.25rem; border-radius: var(--radius-lg); background: var(--paper); border: 1px solid var(--line); }
    .feed h3 { font-size: 1rem; margin: 0 0 0.5rem; letter-spacing: 0; }
    .feed-list { list-style: none; margin: 0; padding: 0; }
    .feed-list li { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0; border-bottom: 1px solid var(--line); }
    .feed-tok { flex: none; min-width: 74px; font-weight: 800; font-size: 0.95rem; color: var(--teal); font-variant-numeric: tabular-nums; }
    .feed-tok.emg { color: var(--alert); }
    .feed-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .feed-text strong { font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .feed-text span { font-size: 0.78rem; color: var(--ink-3); }
    .feed-time { flex: none; font-size: 0.75rem; color: var(--ink-3); }
    .feed-empty { color: var(--ink-2); font-size: 0.9rem; }
    .feed-cta { margin-top: 1rem; }
    .feed-cta p { margin: 0 0 0.75rem; font-size: 0.85rem; color: var(--ink-2); }

    @media (max-width: 1099.98px) { .lq-grid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .lq { padding: 3rem 0; }
      .lq-totals { width: 100%; }
      .lq-totals div { flex: 1; min-width: 0; padding: 0.65rem 0.85rem; }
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

  protected hospitalName(id: string): string {
    return this.hs.hospital(id)?.name ?? '';
  }
}
