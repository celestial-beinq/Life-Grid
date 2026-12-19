import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { QueueService, lineKey } from '../../core/services/queue.service';
import { AppointmentService } from '../../core/services/appointment.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { QueueStatus } from '../../core/models';
import { minutesSince, prettyTime, todayISO } from '../../core/utils';
import { StatusComponent } from '../../shared/status';
import { Paged, PagerComponent } from '../../shared/pager';

type Filter = 'active' | QueueStatus | 'all';

/** Pattern 1 — List / Index of today’s tokens, with front-desk check-in in a slide-over. */
@Component({
  selector: 'app-live-queue',
  imports: [DatePipe, FormsModule, StatusComponent, PagerComponent],
  templateUrl: './queue.html',
  styleUrl: './queue.css',
})
export class LiveQueuePage {
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly queue = inject(QueueService);
  private readonly appts = inject(AppointmentService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);

  protected readonly fullName = fullName;
  protected readonly prettyTime = prettyTime;
  protected readonly filter = signal<Filter>('active');
  protected readonly dept = signal<string>('');
  protected readonly query = signal('');
  protected readonly checkInOpen = signal(false);
  protected readonly arrivalQuery = signal('');

  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  protected readonly departments = computed(() => this.hs.departmentsOf(this.hospitalId()));
  protected readonly filters: { id: Filter; label: string }[] = [
    { id: 'active', label: 'Active' },
    { id: 'waiting', label: 'Waiting' },
    { id: 'completed', label: 'Completed' },
    { id: 'no_show', label: 'No-show' },
    { id: 'all', label: 'All' },
  ];

  private readonly today = computed(() => {
    this.db.queues();
    return this.queue.today(this.hospitalId());
  });

  /** Ten rows per page. */

  protected readonly pg = new Paged(() => this.rows(), 10, () => [this.filter(), this.dept(), this.query()]);

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    return this.today()
      .filter((x) => (f === 'all' ? true : f === 'active' ? ['waiting', 'called', 'in_consultation'].includes(x.status) : x.status === f))
      .filter((x) => !this.dept() || x.department_id === this.dept())
      .filter((x) => !q || x.token_code.toLowerCase().includes(q) || fullName(this.hs.profile(x.patient_id)).toLowerCase().includes(q))
      .sort((a, b) => {
        const rank = (s: string) => ({ in_consultation: 0, called: 1, waiting: 2, completed: 3, no_show: 4 })[s] ?? 5;
        const emg = (x: typeof a) => (x.queue_type === 'emergency' && x.status === 'waiting' ? 0 : 1);
        return rank(a.status) - rank(b.status) || emg(a) - emg(b) || lineKey(a) - lineKey(b);
      });
  });

  protected readonly counts = computed(() => ({
    waiting: this.today().filter((x) => x.status === 'waiting').length,
    active: this.today().filter((x) => ['waiting', 'called', 'in_consultation'].includes(x.status)).length,
  }));

  /** Today’s bookings not yet checked in — for the front desk. */
  protected readonly arrivals = computed(() => {
    this.db.appointments();
    const checked = new Set(this.today().map((x) => x.appointment_id));
    const q = this.arrivalQuery().trim().toLowerCase();
    return this.db
      .appointments()
      .filter((a) => a.hospital_id === this.hospitalId() && a.appointment_date === todayISO() && ['scheduled', 'confirmed'].includes(a.status) && !checked.has(a.id))
      .filter((a) => !q || a.booking_reference.toLowerCase().includes(q) || fullName(this.hs.profile(a.patient_id)).toLowerCase().includes(q))
      .sort((a, b) => a.appointment_time.localeCompare(b.appointment_time));
  });

  protected waited(iso: string): number {
    return minutesSince(iso, this.db.now());
  }

  protected async checkIn(appointmentId: string): Promise<void> {
    try {
      const e = await this.appts.checkIn(appointmentId, this.auth.user()!.id);
      this.toast.show(`Checked in as ${e.token_code}. The patient has been sent their token.`, 'success');
    } catch (err) {
      this.toast.show((err as Error).message, 'danger');
    }
  }
}
