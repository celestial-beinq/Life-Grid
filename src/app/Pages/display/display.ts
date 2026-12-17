import { Flap } from '../../shared/flap';
import { Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DbService } from '../../core/services/db.service';
import { HospitalService } from '../../core/services/hospital.service';
import { QueueService } from '../../core/services/queue.service';
import { LogoComponent } from '../../shared/logo';

/**
 * Waiting room screen for a TV in the hall (UC-03 step 12). Public, read-only.
 * Shows tokens only — never patient names.
 */
@Component({
  selector: 'app-display',
  imports: [DatePipe, LogoComponent, Flap],
  templateUrl: './display.html',
  styleUrl: './display.css',
})
export class DisplayPage {
  readonly hospitalId = input.required<string>();

  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  private readonly queue = inject(QueueService);

  protected readonly now = this.db.now;
  protected readonly hospital = computed(() => this.hs.hospital(this.hospitalId()));

  private readonly today = computed(() => {
    this.db.queues();
    return this.queue.today(this.hospitalId());
  });

  /** Most recent call — shown big. */
  protected readonly latestCall = computed(() =>
    this.today()
      .filter((q) => q.status === 'called')
      .sort((a, b) => (b.called_at ?? '').localeCompare(a.called_at ?? ''))[0],
  );

  protected readonly rooms = computed(() =>
    this.hs
      .doctorsAt(this.hospitalId())
      .map((doc) => {
        const active = this.queue.activeFor(this.hospitalId(), doc.id);
        const next = this.queue.lineFor(this.hospitalId(), doc.id).slice(0, 3);
        return { doc, dept: this.hs.department(doc.department_id), active, next };
      })
      .filter((r) => r.active || r.next.length),
  );

  protected readonly callRoom = computed(() => {
    const c = this.latestCall();
    return c ? this.rooms().findIndex((r) => r.doc.id === c.doctor_id) + 1 : 0;
  });

  protected readonly emergencyWaiting = computed(() => this.today().filter((q) => q.queue_type === 'emergency' && q.status === 'waiting').length);
}
