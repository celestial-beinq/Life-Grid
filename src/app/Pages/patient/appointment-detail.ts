import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AppointmentService } from '../../core/services/appointment.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { DbService } from '../../core/services/db.service';
import { LiveTokenComponent } from '../../shared/live-token';
import { StatusComponent } from '../../shared/status';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { directionsUrl, prettyTime } from '../../core/utils';

/** Pattern 2 — Detail / Record. */
@Component({
  selector: 'app-appointment-detail',
  imports: [RouterLink, DatePipe, LiveTokenComponent, StatusComponent, ConfirmDialogComponent],
  templateUrl: './appointment-detail.html',
  styles: `
    .grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 1.5rem; align-items: start; }
    .side { display: flex; flex-direction: column; gap: 1.25rem; }
    .reason { margin: 0; white-space: pre-line; }
    @media (max-width: 991.98px) { .grid { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class AppointmentDetailPage {
  readonly id = input.required<string>();

  private readonly appts = inject(AppointmentService);
  protected readonly hs = inject(HospitalService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly db = inject(DbService);

  protected readonly fullName = fullName;
  protected readonly prettyTime = prettyTime;
  protected readonly confirming = signal(false);

  protected readonly appt = computed(() => {
    this.db.appointments();
    const a = this.appts.get(this.id());
    return a && a.patient_id === this.auth.user()?.id ? a : undefined;
  });
  protected readonly hospital = computed(() => this.hs.hospital(this.appt()?.hospital_id));
  protected readonly canCancel = computed(() => {
    const a = this.appt();
    return !!a && ['scheduled', 'confirmed'].includes(a.status) && !this.db.queues().some((q) => q.appointment_id === a.id);
  });
  protected readonly mapsUrl = computed(() => {
    const h = this.hospital();
    return h ? `https://www.google.com/maps/search/?api=1&query=${h.latitude},${h.longitude}` : '';
  });
  protected readonly directionsUrl = directionsUrl;

  protected async cancel(): Promise<void> {
    this.confirming.set(false);
    try {
      await this.appts.cancel(this.id(), this.auth.user()!.id);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.toast.show('Appointment cancelled.', 'success');
  }
}
