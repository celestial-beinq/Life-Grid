import { Flap } from '../../shared/flap';
import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { QueueService } from '../../core/services/queue.service';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { QueueEntry } from '../../core/models';
import { minutesSince } from '../../core/utils';
import { SeverityComponent } from '../../shared/severity';
import { categoryLabel } from '../../shared/labels';

/** Pattern 8 — Split pane: the line on the left, the patient in front of you on the right. */
@Component({
  selector: 'app-consult-desk',
  imports: [DatePipe, FormsModule, SeverityComponent, Flap],
  templateUrl: './consult-desk.html',
  styleUrl: './consult-desk.css',
})
export class ConsultDeskPage {
  private readonly queue = inject(QueueService);
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);

  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly categoryLabel = categoryLabel;
  protected readonly notes = signal('');

  protected readonly me = computed(() => this.auth.user()!);
  protected readonly hospitalId = computed(() => this.me().hospital_id!);

  protected readonly line = computed(() => {
    this.db.queues();
    return this.queue.lineFor(this.hospitalId(), this.me().id);
  });
  protected readonly active = computed(() => {
    this.db.queues();
    return this.queue.activeFor(this.hospitalId(), this.me().id);
  });
  protected readonly done = computed(() => {
    this.db.queues();
    return this.queue
      .today(this.hospitalId())
      .filter((q) => q.doctor_id === this.me().id && (q.status === 'completed' || q.status === 'no_show'))
      .sort((a, b) => (b.completed_at ?? b.called_at ?? '').localeCompare(a.completed_at ?? a.called_at ?? ''));
  });
  protected readonly avg = computed(() => this.queue.avgConsultMinutes(this.me().id));
  protected readonly emergenciesWaiting = computed(() => this.line().filter((q) => q.queue_type === 'emergency').length);

  protected patient(q: QueueEntry) {
    return this.hs.profile(q.patient_id);
  }
  protected appointment(q: QueueEntry) {
    return this.db.appointments().find((a) => a.id === q.appointment_id);
  }
  protected emergency(q: QueueEntry) {
    return this.db.emergencies().find((e) => e.id === q.emergency_id);
  }
  protected waited(q: QueueEntry): number {
    return minutesSince(q.checked_in_at, this.db.now());
  }
  protected elapsed(q: QueueEntry): number {
    return minutesSince(q.started_at ?? q.called_at ?? q.checked_in_at, this.db.now());
  }

  protected async callNext(): Promise<void> {
    try {
      const q = await this.queue.callNext(this.hospitalId(), this.me().id);
      if (q) this.toast.show(`Called ${q.token_code}. The patient has been alerted.`);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    }
  }

  protected recall(q: QueueEntry): void {
    this.run(async () => {
      await this.queue.recall(q.id, this.me().id);
      this.toast.show(`Called ${q.token_code} again.`);
    });
  }

  protected start(q: QueueEntry): void {
    this.run(async () => {
      await this.queue.start(q.id, this.me().id);
      this.notes.set('');
    });
  }

  protected finish(q: QueueEntry): void {
    this.run(async () => {
      await this.queue.complete(q.id, this.me().id, this.notes());
      this.notes.set('');
      this.toast.show(`Finished ${q.token_code}. Notes saved.`, 'success');
    });
  }

  protected flag(q: QueueEntry): void {
    this.run(async () => {
      const outcome = await this.queue.flagAbsent(q.id, this.me().id);
      this.toast.show(outcome === 'no_show' ? `${q.token_code} marked as no-show.` : `${q.token_code} moved to the back of the line.`);
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
    }
  }
}
