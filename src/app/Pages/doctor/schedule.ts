import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { ToastService } from '../../core/services/toast.service';
import { minutesOf, prettyTime, todayISO, uid } from '../../core/utils';

interface DayRow {
  day: number;
  name: string;
  on: boolean;
  start: string;
  end: string;
  slot: number;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Pattern 5 — Settings: the doctor configures their own hospital hours. */
@Component({
  selector: 'app-schedule',
  imports: [FormsModule, DatePipe],
  templateUrl: './schedule.html',
  styleUrl: './schedule.css',
})
export class SchedulePage {
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  private readonly toast = inject(ToastService);

  protected readonly prettyTime = prettyTime;
  protected readonly fullName = fullName;
  protected readonly slotOptions = [10, 15, 20, 30];
  protected readonly dirty = signal(false);
  protected readonly rows = signal<DayRow[]>(this.load());

  protected readonly upcoming = computed(() =>
    this.db
      .appointments()
      .filter((a) => a.doctor_id === this.auth.user()!.id && a.appointment_date >= todayISO() && ['scheduled', 'confirmed'].includes(a.status))
      .sort((a, b) => (a.appointment_date + a.appointment_time).localeCompare(b.appointment_date + b.appointment_time))
      .slice(0, 8),
  );

  protected patientName(id: string): string {
    return fullName(this.hs.profile(id));
  }

  protected invalid(r: DayRow): boolean {
    return r.on && minutesOf(r.end) - minutesOf(r.start) < r.slot;
  }

  protected slotsIn(r: DayRow): number {
    return r.on ? Math.max(0, Math.floor((minutesOf(r.end) - minutesOf(r.start)) / r.slot)) : 0;
  }

  protected readonly weekly = computed(() => this.rows().reduce((s, r) => s + this.slotsIn(r), 0));

  protected patch(day: number, change: Partial<DayRow>): void {
    this.rows.update((rows) => rows.map((r) => (r.day === day ? { ...r, ...change } : r)));
    this.dirty.set(true);
  }

  protected save(): void {
    if (this.rows().some((r) => this.invalid(r))) {
      this.toast.show('Some days end before the first slot finishes. Fix the highlighted rows.', 'danger');
      return;
    }
    const me = this.auth.user()!.id;
    this.db.mutate((d) => {
      d.schedules = d.schedules.filter((s) => s.doctor_id !== me);
      for (const r of this.rows().filter((x) => x.on)) {
        d.schedules.push({ id: uid(), doctor_id: me, day_of_week: r.day, start_time: r.start, end_time: r.end, slot_duration_minutes: r.slot });
      }
      this.db.log(me, { action: 'Updated hospital hours', entity: 'profile', entity_id: me, detail: `${this.weekly()} slots a week` }, d);
    });
    this.dirty.set(false);
    this.toast.show('Hospital hours saved. Patients can book the new slots now.', 'success');
  }

  protected reset(): void {
    this.rows.set(this.load());
    this.dirty.set(false);
  }

  private load(): DayRow[] {
    const mine = this.db.schedules().filter((s) => s.doctor_id === this.auth.user()!.id);
    return [1, 2, 3, 4, 5, 6, 0].map((day) => {
      const s = mine.find((x) => x.day_of_week === day);
      return { day, name: DAY_NAMES[day], on: !!s, start: s?.start_time ?? '08:00', end: s?.end_time ?? '14:00', slot: s?.slot_duration_minutes ?? 20 };
    });
  }
}
