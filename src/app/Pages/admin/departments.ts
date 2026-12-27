import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DbService } from '../../core/services/db.service';
import { HospitalService } from '../../core/services/hospital.service';
import { ToastService } from '../../core/services/toast.service';
import { todayISO } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';

type Field = 'hospital_id' | 'name' | 'code';

/** Pattern 1 — List / Index of every hospital's departments, with adding in a slide-over. */
@Component({
  selector: 'app-admin-departments',
  imports: [PagerComponent, ReactiveFormsModule],
  styleUrl: '../hospital/queue.css',
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Departments</h1>
          <p>Clinical departments at every hospital. Patients can book one once it has a doctor.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" (click)="openForm()"><i class="bi bi-plus-lg" aria-hidden="true"></i> Add department</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head flex-wrap">
          <div class="search">
            <i class="bi bi-search" aria-hidden="true"></i>
            <label class="visually-hidden" for="dq">Search departments</label>
            <input id="dq" type="search" class="form-control" placeholder="Department name or code" [value]="query()"
                   (input)="query.set($any($event.target).value)" />
          </div>
          <label class="visually-hidden" for="dh">Hospital</label>
          <select id="dh" class="form-select dept" (change)="hospital.set($any($event.target).value)">
            <option value="">All hospitals</option>
            @for (h of db.hospitals(); track h.id) { <option [value]="h.id" [selected]="hospital() === h.id">{{ h.name }}</option> }
          </select>
        </div>
        <div class="table-frame">
          <table class="table table-lg">
            <thead>
              <tr>
                <th scope="col">Department</th>
                <th scope="col">Code</th>
                <th scope="col">Hospital</th>
                <th scope="col">Doctors</th>
                <th scope="col" class="text-end">Upcoming bookings</th>
              </tr>
            </thead>
            <tbody>
              @for (r of pg.rows(); track r.d.id) {
                <tr>
                  <td class="fw-medium">{{ r.d.name }}</td>
                  <td><span class="code">{{ r.d.code }}</span></td>
                  <td>{{ r.hospital }}</td>
                  <td>@if (r.doctors) { <span class="tabular">{{ r.doctors }}</span> } @else { <span class="tag tag-quiet">No doctors, can’t be booked</span> }</td>
                  <td class="text-end tabular">{{ r.upcoming }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5"><div class="empty">
                  @if (db.departments().length) { <h3>No departments match</h3><p>Try another name, or choose All hospitals.</p> }
                  @else { <h3>No departments yet</h3><p>Add the first one so doctors can be assigned to it.</p> }
                </div></td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [pager]="pg" noun="departments" />
      </div>
    </div>

    @if (open()) {
      <div class="sheet-scrim" (click)="open.set(false)"></div>
      <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="ad-h" (keydown.escape)="open.set(false)">
        <div class="sheet-head">
          <h2 id="ad-h">Add department</h2>
          <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="open.set(false)"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <form class="sheet-body" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="mb-3">
            <label class="form-label" for="ad-hosp">Hospital</label>
            <select id="ad-hosp" class="form-select" formControlName="hospital_id" [class.is-invalid]="bad('hospital_id')" aria-describedby="ad-hosp-err">
              <option value="" disabled>Choose a hospital</option>
              @for (h of db.hospitals(); track h.id) { <option [value]="h.id">{{ h.name }}, {{ h.city }}</option> }
            </select>
            @if (bad('hospital_id')) { <div class="invalid-feedback d-block" id="ad-hosp-err">Choose the hospital this department is in.</div> }
          </div>
          <div class="mb-3">
            <label class="form-label" for="ad-name">Department name</label>
            <input id="ad-name" class="form-control" formControlName="name" maxlength="80" placeholder="e.g. Ophthalmology" [class.is-invalid]="bad('name')" aria-describedby="ad-name-err" />
            @if (bad('name')) { <div class="invalid-feedback d-block" id="ad-name-err">Enter the department name, at least 3 letters.</div> }
          </div>
          <div class="mb-4">
            <label class="form-label" for="ad-code">Short code</label>
            <input id="ad-code" class="form-control code" formControlName="code" maxlength="5" placeholder="OPH" [class.is-invalid]="bad('code')" aria-describedby="ad-code-help" />
            @if (bad('code')) { <div class="invalid-feedback d-block" id="ad-code-help">Use 2 to 5 letters or numbers.</div> }
            @else { <div class="form-text" id="ad-code-help">2 to 5 letters or numbers, used once per hospital.</div> }
          </div>
          <div class="d-flex gap-2 justify-content-end">
            <button type="button" class="btn btn-quiet" (click)="open.set(false)">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Adding…' : 'Add department' }}</button>
          </div>
        </form>
      </aside>
    }
  `,
})
export class AdminDepartmentsPage {
  protected readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  private readonly toast = inject(ToastService);

  protected readonly query = signal('');
  protected readonly hospital = signal('');
  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    hospital_id: ['', Validators.required],
    name: ['', [Validators.required, Validators.pattern(/^\s*\S.{1,}\S\s*$/)]],
    code: ['', [Validators.required, Validators.pattern(/^\s*[A-Za-z0-9]{2,5}\s*$/)]],
  });

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const today = todayISO();
    return this.db
      .departments()
      .filter((d) => !this.hospital() || d.hospital_id === this.hospital())
      .filter((d) => !q || `${d.name} ${d.code}`.toLowerCase().includes(q))
      .map((d) => ({
        d,
        hospital: this.hs.hospital(d.hospital_id)?.name ?? 'Unknown hospital',
        doctors: this.hs.doctorsIn(d.id).filter((p) => p.is_active !== false).length,
        upcoming: this.db.appointments().filter((a) => a.department_id === d.id && a.appointment_date >= today && (a.status === 'scheduled' || a.status === 'confirmed')).length,
      }))
      .sort((a, b) => a.hospital.localeCompare(b.hospital) || a.d.name.localeCompare(b.d.name));
  });
  protected readonly pg = new Paged(() => this.rows(), 10, () => [this.query(), this.hospital()]);

  /** Starts on the hospital being filtered, if any. */
  protected openForm(): void {
    this.form.reset({ hospital_id: this.hospital(), name: '', code: '' });
    this.submitted.set(false);
    this.open.set(true);
  }

  protected bad(f: Field): boolean {
    const c = this.form.controls[f];
    return c.invalid && (c.touched || this.submitted());
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) return;
    const v = this.form.getRawValue();
    const name = v.name.trim();
    this.busy.set(true);
    try {
      await this.hs.addDepartment({ hospital_id: v.hospital_id, name, code: v.code.trim().toUpperCase() });
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    } finally {
      this.busy.set(false);
    }
    this.toast.show(`Added ${name} to ${this.hs.hospital(v.hospital_id)?.name ?? 'the hospital'}. Patients can book it once a doctor is assigned.`, 'success');
    this.open.set(false);
  }
}
