import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppointmentService } from '../../core/services/appointment.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { DbService } from '../../core/services/db.service';
import { StatusComponent } from '../../shared/status';
import { prettyTime, todayISO } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';

type Tab = 'upcoming' | 'past' | 'cancelled';

/** Pattern 1 — List / Index. */
@Component({
  selector: 'app-appointments',
  imports: [RouterLink, DatePipe, FormsModule, StatusComponent, PagerComponent],
  templateUrl: './appointments.html',
})
export class AppointmentsPage {
  private readonly auth = inject(AuthService);
  private readonly appts = inject(AppointmentService);
  protected readonly hs = inject(HospitalService);
  private readonly db = inject(DbService);
  protected readonly router = inject(Router);

  protected readonly fullName = fullName;
  protected readonly prettyTime = prettyTime;
  protected readonly tab = signal<Tab>('upcoming');
  protected readonly query = signal('');
  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'past', label: 'Past' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  private readonly all = computed(() => {
    this.db.appointments();
    return this.appts.forPatient(this.auth.user()!.id);
  });

  /** Ten rows per page. */

  protected readonly pg = new Paged(() => this.rows(), 10, () => [this.tab(), this.query()]);

  protected readonly rows = computed(() => {
    const t = todayISO();
    const q = this.query().trim().toLowerCase();
    return this.all()
      .filter((a) => {
        if (this.tab() === 'cancelled') return a.status === 'cancelled';
        if (a.status === 'cancelled') return false;
        const upcoming = a.appointment_date >= t && ['scheduled', 'confirmed'].includes(a.status);
        return this.tab() === 'upcoming' ? upcoming : !upcoming;
      })
      .filter((a) => {
        if (!q) return true;
        const hay = [a.booking_reference, fullName(this.hs.profile(a.doctor_id)), this.hs.department(a.department_id)?.name, this.hs.hospital(a.hospital_id)?.name]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const k = (x: typeof a) => x.appointment_date + x.appointment_time;
        return this.tab() === 'upcoming' ? k(a).localeCompare(k(b)) : k(b).localeCompare(k(a));
      });
  });

  protected open(id: string): void {
    this.router.navigate(['/patient/appointments', id]);
  }
}
