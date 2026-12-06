import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { CarelyHubService } from '../../core/services/carely-hub.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-carely-medications',
  imports: [FormsModule, RouterLink, Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap hero-row">
        <div>
          <span class="carely-pill">Medication Tracker</span>
          <h1>Never miss a dose with timely reminders, dosage tracking, and refill alerts.</h1>
          <p class="sub">
            Keep prescriptions like Amoxicillin and daily therapies organized, log doses taken today, and get notified ahead of low supplies.
          </p>
          <div class="cta-row">
            <button type="button" class="pill pill-dark pill-lg" (click)="addOpen.set(true)">
              <i class="bi bi-plus-lg" aria-hidden="true"></i> Add Medication
            </button>
            <a routerLink="/records" class="pill pill-light pill-lg">Prescriptions Vault</a>
          </div>
        </div>

        <div class="med-spotlight">
          <div class="spot-pill">
            <span class="pill-ico"><i class="bi bi-capsule" aria-hidden="true"></i></span>
            <div>
              <strong>Amoxicillin</strong>
              <span>500mg Antibiotic · 8:00 AM</span>
            </div>
            <span class="spot-badge">On track ✓</span>
          </div>

          <div class="spot-stats">
            <div>
              <small>Doses today</small>
              <strong>{{ hub.medStats().taken }} / {{ hub.medStats().total }}</strong>
            </div>
            <div>
              <small>Refill alerts</small>
              <strong>{{ hub.medStats().refillSoon }} due soon</strong>
            </div>
          </div>
        </div>
      </section>

      <section class="wrap list-sec">
        <div class="med-grid">
          @for (m of hub.medications(); track m.id) {
            <article class="med-card" [class.taken]="m.takenToday">
              <div class="med-top">
                <span class="med-ico"><i class="bi bi-capsule-pill" aria-hidden="true"></i></span>
                <div class="med-info">
                  <h2>{{ m.name }}</h2>
                  <p>{{ m.dosage }} · {{ m.frequency }}</p>
                </div>
                <span class="med-time">{{ m.time }}</span>
              </div>

              <div class="med-meta">
                <span><i class="bi bi-tag" aria-hidden="true"></i> {{ m.category }}</span>
                <span [class.warn]="m.refillDays <= 5">
                  <i class="bi bi-arrow-repeat" aria-hidden="true"></i> Refill in {{ m.refillDays }} days
                </span>
              </div>

              <div class="med-actions">
                <button
                  type="button"
                  class="pill"
                  [class.pill-dark]="!m.takenToday"
                  [class.pill-pink]="m.takenToday"
                  (click)="toggleTaken(m.id, m.name, !m.takenToday)"
                >
                  @if (m.takenToday) {
                    <i class="bi bi-check-lg" aria-hidden="true"></i> Taken Today
                  } @else {
                    Mark Taken
                  }
                </button>
                <button
                  type="button"
                  class="pill pill-light"
                  (click)="hub.toggleMedicationReminder(m.id)"
                >
                  <i class="bi" [class.bi-bell-fill]="m.reminderEnabled" [class.bi-bell-slash]="!m.reminderEnabled" aria-hidden="true"></i>
                  {{ m.reminderEnabled ? 'Alerts On' : 'Alerts Off' }}
                </button>
              </div>
            </article>
          }
        </div>
      </section>
    </main>

    @if (addOpen()) {
      <div class="lg-scrim" (click)="addOpen.set(false)">
        <form class="lg-dialog med-modal" (ngSubmit)="saveMed()" (click)="$event.stopPropagation()">
          <div class="lg-dialog-head"><h2>Add Medication</h2></div>
          <div class="lg-dialog-body d-grid gap-3">
            <div>
              <label class="form-label" for="m-name">Medication name</label>
              <input id="m-name" name="name" class="form-control" required [(ngModel)]="form.name" placeholder="e.g. Amoxicillin" />
            </div>
            <div>
              <label class="form-label" for="m-dose">Dosage</label>
              <input id="m-dose" name="dosage" class="form-control" [(ngModel)]="form.dosage" placeholder="e.g. 500mg Antibiotic" />
            </div>
            <div class="row g-2">
              <div class="col-6">
                <label class="form-label" for="m-time">Reminder time</label>
                <input id="m-time" name="time" class="form-control" [(ngModel)]="form.time" placeholder="8:00 AM" />
              </div>
              <div class="col-6">
                <label class="form-label" for="m-freq">Frequency</label>
                <input id="m-freq" name="freq" class="form-control" [(ngModel)]="form.frequency" placeholder="Twice daily" />
              </div>
            </div>
          </div>
          <div class="lg-dialog-foot">
            <button type="button" class="pill pill-light" (click)="addOpen.set(false)">Cancel</button>
            <button type="submit" class="pill pill-dark">Add Schedule</button>
          </div>
        </form>
      </div>
    }

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: var(--canvas); }
    .hero-row {
      display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 2.5rem; align-items: center;
      padding: 3.5rem 1.5rem 2.5rem;
    }
    h1 { font-size: clamp(2rem, 3.8vw, 2.9rem); margin: 1rem 0 0.75rem; }
    .sub { color: var(--ink-2); font-size: 1.05rem; margin: 0 0 1.75rem; max-width: 38rem; }
    .cta-row { display: flex; gap: 0.75rem; flex-wrap: wrap; }

    .med-spotlight {
      background: var(--surface-ink); color: #ffffff; border-radius: 26px; padding: 1.75rem;
      display: flex; flex-direction: column; gap: 1.25rem; box-shadow: var(--shadow-card);
    }
    .spot-pill {
      background: #ffffff; color: var(--ink); border-radius: 18px; padding: 1rem 1.15rem;
      display: flex; align-items: center; gap: 0.85rem;
    }
    .pill-ico {
      width: 44px; height: 44px; border-radius: 50%; background: var(--pink);
      display: grid; place-items: center; font-size: 1.15rem; flex: none;
    }
    .spot-pill strong { display: block; font-size: 1rem; }
    .spot-pill span { font-size: 0.8rem; color: var(--ink-2); }
    .spot-badge {
      margin-left: auto; background: #e6f6ef; color: var(--teal);
      font-size: 0.75rem; font-weight: 600; padding: 0.28rem 0.65rem; border-radius: 999px; white-space: nowrap;
    }
    .spot-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .spot-stats > div {
      background: rgba(255, 255, 255, 0.08); border-radius: 16px; padding: 1rem;
    }
    .spot-stats small { display: block; color: var(--ink-on-dark-2); font-size: 0.78rem; }
    .spot-stats strong { font-size: 1.4rem; }

    .list-sec { padding-bottom: 4rem; }
    .med-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
    .med-card {
      background: #ffffff; border: 1px solid var(--border); border-radius: 22px; padding: 1.5rem;
      display: flex; flex-direction: column; gap: 1rem;
    }
    .med-card.taken { border-color: #d8ccf8; background: linear-gradient(180deg, #ffffff 0%, #faf6ff 100%); }
    .med-top { display: flex; align-items: center; gap: 0.85rem; }
    .med-ico {
      width: 46px; height: 46px; border-radius: 14px; background: var(--lavender);
      display: grid; place-items: center; font-size: 1.2rem; flex: none;
    }
    .med-info h2 { font-size: 1.15rem; margin: 0 0 0.15rem; }
    .med-info p { margin: 0; font-size: 0.86rem; color: var(--ink-2); }
    .med-time {
      margin-left: auto; background: var(--surface-sunk); padding: 0.3rem 0.75rem;
      border-radius: 999px; font-size: 0.8rem; font-weight: 600;
    }
    .med-meta { display: flex; justify-content: space-between; font-size: 0.82rem; color: var(--ink-2); }
    .med-meta .warn { color: var(--amber); font-weight: 600; }
    .med-actions { display: flex; gap: 0.65rem; flex-wrap: wrap; }
    .med-modal { max-width: 480px; }

    @media (max-width: 991.98px) {
      .hero-row, .med-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 575.98px) { .wrap { padding: 0 1rem; } }
  `,
})
export class CarelyMedicationsPage {
  protected readonly hub = inject(CarelyHubService);
  private readonly toast = inject(ToastService);

  protected readonly addOpen = signal(false);
  protected form = { name: '', dosage: '', category: 'Prescription', time: '8:00 AM', frequency: 'Once daily' };

  protected toggleTaken(id: string, name: string, taken: boolean): void {
    this.hub.toggleMedicationTaken(id);
    this.toast.show(`${name} ${taken ? 'marked as taken' : 'set to pending'}.`, 'success');
  }

  protected saveMed(): void {
    if (!this.form.name.trim()) return;
    this.hub.addMedication(this.form);
    this.form = { name: '', dosage: '', category: 'Prescription', time: '8:00 AM', frequency: 'Once daily' };
    this.addOpen.set(false);
    this.toast.show('Medication reminder added.', 'success');
  }
}
