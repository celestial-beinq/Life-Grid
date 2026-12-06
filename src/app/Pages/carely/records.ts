import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { CarelyHubService, MedicalRecordItem } from '../../core/services/carely-hub.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-carely-records',
  imports: [FormsModule, RouterLink, Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap top-grid">
        <div class="intro">
          <span class="carely-pill">Medical Records</span>
          <h1>Access your medical records, anywhere, anytime.</h1>
          <p class="sub">
            Securely review prescriptions, lab results, immunization verification, and specialist visit summaries in one organized vault.
          </p>
          <div class="cta-row">
            <button type="button" class="pill pill-dark pill-lg" (click)="addOpen.set(true)">
              <i class="bi bi-plus-lg" aria-hidden="true"></i> Add Medical Record
            </button>
            <a routerLink="/vaccinations" class="pill pill-light pill-lg">Vaccination Tracker</a>
          </div>
        </div>

        <div class="summary-widgets">
          <div class="summary-card">
            <div class="sc-head">
              <span>Health Summary</span>
              <span class="sc-badge">Up to date</span>
            </div>
            <div class="sc-num">789</div>
            <div class="sc-bars" aria-hidden="true">
              <span style="height: 44%"></span>
              <span style="height: 68%"></span>
              <span style="height: 88%" class="teal"></span>
              <span style="height: 55%"></span>
              <span style="height: 78%" class="pink"></span>
              <span style="height: 92%" class="dark"></span>
            </div>
            <p class="sc-foot">{{ hub.records().length }} verified records · Synced across clinics</p>
          </div>

          <div class="recent-card">
            <span class="rc-lbl">Recent Record</span>
            <strong>Paracetamol</strong>
            <span class="rc-sub">500mg · Dr. Tunde Bakare</span>
            <button type="button" class="pill pill-dark btn-xs mt-2" (click)="selectedRecord.set(hub.records()[0])">
              View Record
            </button>
          </div>
        </div>
      </section>

      <section class="wrap vault-sec">
        <div class="vault-bar">
          <div class="seg" role="group" aria-label="Filter record category">
            @for (c of categories; track c) {
              <button type="button" [attr.aria-pressed]="category() === c" (click)="category.set(c)">{{ c }}</button>
            }
          </div>
          <div class="search">
            <i class="bi bi-search" aria-hidden="true"></i>
            <label class="visually-hidden" for="rec-q">Search records</label>
            <input id="rec-q" type="search" class="form-control" placeholder="Search medication, doctor, hospital"
                   [ngModel]="query()" (ngModelChange)="query.set($event)" />
          </div>
        </div>

        <div class="rec-grid">
          @for (rec of filtered(); track rec.id) {
            <article class="rec-card">
              <div class="rec-top">
                <span class="rec-cat">{{ rec.category }}</span>
                <span class="rec-status">{{ rec.status }}</span>
              </div>
              <h2>{{ rec.title }}</h2>
              <p class="rec-med">{{ rec.medicationOrTest }}</p>
              <p class="rec-sum">{{ rec.summary }}</p>
              <div class="rec-foot">
                <div>
                  <strong>{{ rec.doctor }}</strong>
                  <span>{{ rec.hospital }} · {{ rec.date }}</span>
                </div>
                <button type="button" class="pill pill-dark btn-xs" (click)="selectedRecord.set(rec)">View Record</button>
              </div>
            </article>
          }
        </div>
      </section>
    </main>

    @if (selectedRecord(); as r) {
      <div class="lg-scrim" (click)="selectedRecord.set(null)">
        <div class="lg-dialog rec-modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="lg-dialog-head d-flex justify-content-between align-items-start">
            <div>
              <span class="carely-pill mb-2">{{ r.category }}</span>
              <h2>{{ r.title }}</h2>
            </div>
            <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="selectedRecord.set(null)">
              <i class="bi bi-x-lg" aria-hidden="true"></i>
            </button>
          </div>
          <div class="lg-dialog-body">
            <dl class="facts mb-3">
              <dt>Item / Test</dt><dd>{{ r.medicationOrTest }}</dd>
              <dt>Clinician</dt><dd>{{ r.doctor }}</dd>
              <dt>Facility</dt><dd>{{ r.hospital }}</dd>
              <dt>Date</dt><dd>{{ r.date }}</dd>
              <dt>Status</dt><dd>{{ r.status }}</dd>
            </dl>
            <div class="note-box">
              <strong>Summary</strong>
              <p>{{ r.summary }}</p>
              <strong>Clinical Notes</strong>
              <p class="mb-0">{{ r.notes }}</p>
            </div>
          </div>
          <div class="lg-dialog-foot">
            <button type="button" class="pill pill-dark" (click)="selectedRecord.set(null)">Close</button>
          </div>
        </div>
      </div>
    }

    @if (addOpen()) {
      <div class="lg-scrim" (click)="addOpen.set(false)">
        <form class="lg-dialog rec-modal" (ngSubmit)="saveRecord()" (click)="$event.stopPropagation()">
          <div class="lg-dialog-head"><h2>Add Medical Record</h2></div>
          <div class="lg-dialog-body d-grid gap-3">
            <div>
              <label class="form-label" for="r-title">Record title</label>
              <input id="r-title" name="title" class="form-control" required [(ngModel)]="form.title" placeholder="e.g. Malaria Panel Result" />
            </div>
            <div>
              <label class="form-label" for="r-cat">Category</label>
              <select id="r-cat" name="cat" class="form-select" [(ngModel)]="form.category">
                <option value="Prescriptions">Prescriptions</option>
                <option value="Lab Results">Lab Results</option>
                <option value="Consultations">Consultations</option>
                <option value="Immunizations">Immunizations</option>
              </select>
            </div>
            <div>
              <label class="form-label" for="r-med">Medication or Test</label>
              <input id="r-med" name="med" class="form-control" [(ngModel)]="form.medicationOrTest" placeholder="e.g. Artemether-Lumefantrine" />
            </div>
            <div>
              <label class="form-label" for="r-sum">Summary</label>
              <textarea id="r-sum" name="sum" rows="3" class="form-control" [(ngModel)]="form.summary" placeholder="Dosage or test findings"></textarea>
            </div>
          </div>
          <div class="lg-dialog-foot">
            <button type="button" class="pill pill-light" (click)="addOpen.set(false)">Cancel</button>
            <button type="submit" class="pill pill-dark">Save Record</button>
          </div>
        </form>
      </div>
    }

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: var(--canvas); }
    .top-grid {
      display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 2.5rem;
      align-items: center; padding: 3.5rem 1.5rem 2.5rem;
    }
    .intro h1 { font-size: clamp(2rem, 4vw, 3.1rem); margin: 1rem 0 0.75rem; }
    .sub { color: var(--ink-2); font-size: 1.05rem; margin: 0 0 1.75rem; max-width: 38rem; }
    .cta-row { display: flex; gap: 0.75rem; flex-wrap: wrap; }

    .summary-widgets { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 1rem; align-items: end; }
    .summary-card {
      background: #ffffff; border: 1px solid var(--border); border-radius: 24px;
      padding: 1.5rem; box-shadow: var(--shadow-card);
    }
    .sc-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; color: var(--ink-2); font-weight: 500; }
    .sc-badge { background: #e6f6ef; color: var(--teal); padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
    .sc-num { font-size: 2.75rem; font-weight: 700; letter-spacing: -0.04em; margin: 0.35rem 0 0.85rem; }
    .sc-bars { display: flex; align-items: flex-end; gap: 8px; height: 74px; padding-bottom: 0.75rem; }
    .sc-bars span { flex: 1; background: var(--lavender); border-radius: 8px; }
    .sc-bars span.teal { background: var(--teal); }
    .sc-bars span.pink { background: var(--pink); }
    .sc-bars span.dark { background: var(--ink); }
    .sc-foot { margin: 0; font-size: 0.78rem; color: var(--ink-3); }

    .recent-card {
      background: var(--lavender); border: 1px solid var(--pine-line); border-radius: 22px;
      padding: 1.25rem; display: flex; flex-direction: column; gap: 0.25rem;
    }
    .rc-lbl { font-size: 0.74rem; color: var(--ink-2); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
    .recent-card strong { font-size: 1.2rem; }
    .rc-sub { font-size: 0.8rem; color: var(--ink-2); }
    .btn-xs { height: 34px; padding: 0 0.95rem; font-size: 0.82rem; }

    .vault-sec { padding-bottom: 4rem; }
    .vault-bar {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;
      margin-bottom: 1.5rem;
    }
    .rec-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
    .rec-card {
      background: #ffffff; border: 1px solid var(--border); border-radius: 22px;
      padding: 1.5rem; display: flex; flex-direction: column; gap: 0.5rem;
      box-shadow: var(--shadow-soft);
    }
    .rec-top { display: flex; justify-content: space-between; align-items: center; }
    .rec-cat { background: var(--pink-tint); color: var(--ink); font-size: 0.76rem; font-weight: 600; padding: 0.22rem 0.65rem; border-radius: 999px; }
    .rec-status { font-size: 0.78rem; font-weight: 600; color: var(--teal); }
    .rec-card h2 { font-size: 1.15rem; margin: 0.25rem 0 0; }
    .rec-med { font-size: 0.88rem; font-weight: 600; color: var(--ink-2); margin: 0; }
    .rec-sum { font-size: 0.9rem; color: var(--ink-2); margin: 0; line-height: 1.55; }
    .rec-foot {
      margin-top: auto; padding-top: 0.9rem; border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;
    }
    .rec-foot strong { display: block; font-size: 0.86rem; }
    .rec-foot span { font-size: 0.76rem; color: var(--ink-3); }

    .rec-modal { max-width: 520px; }
    .note-box { background: var(--surface-sunk); border-radius: 16px; padding: 1rem; font-size: 0.9rem; }
    .note-box strong { display: block; margin-bottom: 0.2rem; }
    .note-box p { color: var(--ink-2); margin-bottom: 0.75rem; }

    @media (max-width: 991.98px) {
      .top-grid { grid-template-columns: 1fr; }
      .rec-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .summary-widgets { grid-template-columns: 1fr; }
    }
  `,
})
export class CarelyRecordsPage {
  protected readonly hub = inject(CarelyHubService);
  private readonly toast = inject(ToastService);

  protected readonly categories = ['All', 'Prescriptions', 'Lab Results', 'Consultations', 'Immunizations'];
  protected readonly category = signal('All');
  protected readonly query = signal('');
  protected readonly selectedRecord = signal<MedicalRecordItem | null>(null);
  protected readonly addOpen = signal(false);

  protected form = {
    title: '',
    category: 'Prescriptions' as MedicalRecordItem['category'],
    medicationOrTest: '',
    summary: '',
  };

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const c = this.category();
    return this.hub.records().filter((r) => {
      if (c !== 'All' && r.category !== c) return false;
      if (!q) return true;
      return [r.title, r.medicationOrTest, r.doctor, r.hospital, r.summary].join(' ').toLowerCase().includes(q);
    });
  });

  protected saveRecord(): void {
    if (!this.form.title.trim()) return;
    this.hub.addRecord({
      title: this.form.title,
      category: this.form.category,
      medicationOrTest: this.form.medicationOrTest || this.form.title,
      doctor: 'Personal Upload',
      hospital: 'Life-Grid Vault',
      summary: this.form.summary || 'Uploaded by patient.',
    });
    this.form = { title: '', category: 'Prescriptions', medicationOrTest: '', summary: '' };
    this.addOpen.set(false);
    this.toast.show('Medical record added to your vault.', 'success');
  }
}
