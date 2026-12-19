import { Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Appointment } from '../core/models';
import { QueueService } from '../core/services/queue.service';
import { AppointmentService } from '../core/services/appointment.service';
import { HospitalService, fullName } from '../core/services/hospital.service';
import { AuthService } from '../core/services/auth.service';
import { ToastService } from '../core/services/toast.service';
import { DbService } from '../core/services/db.service';
import { TicketComponent } from './ticket';
import { prettyTime, todayISO } from '../core/utils';

/**
 * Patient-facing live queue card for one appointment (FR-05, FR-06).
 * Reads straight from the store, so it updates the moment the doctor acts.
 */
@Component({
  selector: 'app-live-token',
  imports: [TicketComponent, DatePipe],
  templateUrl: './live-token.html',
  styleUrl: './live-token.css',
})
export class LiveTokenComponent {
  readonly appointment = input.required<Appointment>();

  private readonly queue = inject(QueueService);
  private readonly appts = inject(AppointmentService);
  private readonly hospitals = inject(HospitalService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly db = inject(DbService);

  protected readonly prettyTime = prettyTime;
  protected readonly entry = computed(() => {
    this.db.queues();
    return this.queue.forAppointment(this.appointment().id);
  });
  protected readonly doctor = computed(() => this.hospitals.profile(this.appointment().doctor_id));
  protected readonly doctorName = computed(() => fullName(this.doctor()));
  protected readonly hospital = computed(() => this.hospitals.hospital(this.appointment().hospital_id));
  protected readonly isToday = computed(() => this.appointment().appointment_date === todayISO());
  protected readonly canCheckIn = computed(
    () => this.isToday() && !this.entry() && ['scheduled', 'confirmed'].includes(this.appointment().status),
  );

  protected readonly standing = computed(() => {
    this.db.now();
    this.db.queues();
    const e = this.entry();
    return e ? this.queue.standing(e) : null;
  });

  protected readonly nowServing = computed(() => {
    this.db.queues();
    const a = this.appointment();
    return this.queue.activeFor(a.hospital_id, a.doctor_id)?.token_code ?? null;
  });

  /** One square per person ahead + you; the product's grid motif, used as data. */
  protected readonly cells = computed(() => {
    const s = this.standing();
    if (!s) return [];
    const ahead = Math.min(s.ahead, 23);
    return Array.from({ length: ahead + 1 }, (_, i) => i === ahead);
  });

  protected async checkIn(): Promise<void> {
    try {
      const e = await this.appts.checkIn(this.appointment().id, this.auth.user()!.id);
      this.toast.show(`Checked in. Your token is ${e.token_code}.`, 'success');
    } catch (err) {
      this.toast.show((err as Error).message, 'danger');
    }
  }
}
