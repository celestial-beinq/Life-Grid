import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { prettyTime, todayISO } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';
import { StatusComponent } from '../../shared/status';

type When = 'today' | 'upcoming' | 'past' | 'all';

/** Pattern 1 — List / Index of bookings at every hospital. The visit reason is private to the hospital, so it isn't shown. */
@Component({
  selector: 'app-admin-appointments',
  imports: [DatePipe, PagerComponent, StatusComponent],
  styleUrl: '../hospital/queue.css',
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Appointments</h1>
          <p>Bookings at every hospital: the last 90 days and everything ahead.</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head flex-wrap">
          <div class="seg" role="group" aria-label="When">
            @for (w of whens; track w.id) {
              <button type="button" [attr.aria-pressed]="when() === w.id" (click)="when.set(w.id)">{{ w.label }}</button>
            }
          </div>
          <label class="visually-hidden" for="ah">Hospital</label>
          <select id="ah" class="form-select dept" (change)="hospital.set($any($event.target).value)">
            <option value="">All hospitals</option>
            @for (h of db.hospitals(); track h.id) { <option [value]="h.id" [selected]="hospital() === h.id">{{ h.name }}</option> }
          </select>
          <div class="search">
            <i class="bi bi-search" aria-hidden="true"></i>
            <label class="visually-hidden" for="aq">Search appointments</label>
            <input id="aq" type="search" class="form-control" placeholder="Patient, doctor or reference" [value]="query()"
                   (input)="query.set($any($event.target).value)" />
          </div>
        </div>
        <div class="table-frame">
          <table class="table table-lg">
            <thead>
              <tr>
                <th scope="col">Patient</th>
                <th scope="col">When</th>
                <th scope="col">Status</th>
                <th scope="col">Doctor</th>
                <th scope="col">Hospital</th>
                <th scope="col">Reference</th>
              </tr>
            </thead>
            <tbody>
              @for (r of pg.rows(); track r.a.id) {
                <tr>
                  <td class="fw-medium">{{ r.patient }}</td>
                  <td class="tabular">{{ r.a.appointment_date | date: 'EEE d MMM' }}, {{ prettyTime(r.a.appointment_time) }}</td>
                  <td><app-status [value]="r.a.status" /></td>
                  <td>{{ r.doctor }} <span class="text-meta ms-1 d-none d-xxl-inline">{{ r.department }}</span></td>
                  <td>{{ r.hospital }}</td>
                  <td><span class="code">{{ r.a.booking_reference }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="6"><div class="empty">
                  @if (db.appointments().length) { <h3>No appointments match</h3><p>Try All dates, another hospital or a different search.</p> }
                  @else { <h3>No appointments yet</h3><p>Bookings appear here as patients make them.</p> }
                </div></td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [pager]="pg" noun="appointments" />
      </div>
    </div>
  `,
})
export class AdminAppointmentsPage {
  protected readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  protected readonly prettyTime = prettyTime;

  protected readonly when = signal<When>('upcoming');
  protected readonly hospital = signal('');
  protected readonly query = signal('');
  protected readonly whens: { id: When; label: string }[] = [
    { id: 'upcoming', label: 'Today and upcoming' },
    { id: 'today', label: 'Today' },
    { id: 'past', label: 'Past' },
    { id: 'all', label: 'All dates' },
  ];

  /** Soonest first when looking ahead, newest first otherwise. */
  protected readonly rows = computed(() => {
    const today = todayISO(new Date(this.db.now()));
    const when = this.when();
    const q = this.query().trim().toLowerCase();
    const dir = when === 'upcoming' || when === 'today' ? 1 : -1;
    return this.db
      .appointments()
      .filter((a) =>
        when === 'all' ? true : when === 'today' ? a.appointment_date === today : when === 'past' ? a.appointment_date < today : a.appointment_date >= today,
      )
      .filter((a) => !this.hospital() || a.hospital_id === this.hospital())
      .map((a) => ({
        a,
        patient: fullName(this.hs.profile(a.patient_id)),
        doctor: fullName(this.hs.profile(a.doctor_id)),
        department: this.hs.department(a.department_id)?.name ?? '',
        hospital: this.hs.hospital(a.hospital_id)?.name ?? 'Unknown hospital',
      }))
      .filter((r) => !q || [r.patient, r.doctor, r.a.booking_reference].join(' ').toLowerCase().includes(q))
      .sort((x, y) => dir * (x.a.appointment_date + x.a.appointment_time).localeCompare(y.a.appointment_date + y.a.appointment_time));
  });
  protected readonly pg = new Paged(() => this.rows(), 10, () => [this.when(), this.hospital(), this.query()]);
}
