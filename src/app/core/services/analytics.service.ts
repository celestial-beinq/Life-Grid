import { Injectable, inject } from '@angular/core';
import { DbService } from './db.service';
import { addDays, todayISO } from '../utils';
import { QueueEntry } from '../models';

export interface HospitalStats {
  visits: number;
  completed: number;
  noShows: number;
  avgWait: number;
  avgConsult: number;
  emergencies: number;
  accepted: number;
  declined: number;
  daily: { date: string; count: number }[];
  waitByHour: { hour: number; wait: number; count: number }[];
  byDepartment: { id: string; name: string; count: number }[];
}

const mins = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/** FR-13: hospital performance figures, computed from queue + emergency rows. */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly db = inject(DbService);

  /** Pass null for every hospital together. */
  forHospital(hospitalId: string | null, days: number, departmentId: string | null = null): HospitalStats {
    const from = addDays(todayISO(), -(days - 1));
    const q = this.db
      .queues()
      .filter((x) => (!hospitalId || x.hospital_id === hospitalId) && x.queue_date >= from && x.queue_type === 'regular')
      .filter((x) => !departmentId || x.department_id === departmentId);
    const em = this.db.emergencies().filter((e) => (!hospitalId || e.hospital_id === hospitalId) && e.created_at.slice(0, 10) >= from);

    const served = q.filter((x) => x.called_at);
    const done = q.filter((x): x is QueueEntry & { started_at: string; completed_at: string } => !!x.started_at && !!x.completed_at && x.status === 'completed');

    const daily = Array.from({ length: days }, (_, i) => {
      const date = addDays(from, i);
      return { date, count: q.filter((x) => x.queue_date === date).length };
    });

    const waitByHour = Array.from({ length: 10 }, (_, i) => {
      const hour = 8 + i;
      const inHour = served.filter((x) => new Date(x.checked_in_at).getHours() === hour);
      return { hour, wait: Math.round(avg(inHour.map((x) => mins(x.checked_in_at, x.called_at!)))), count: inHour.length };
    });

    const deps = this.db.departments().filter((d) => !hospitalId || d.hospital_id === hospitalId);
    const byDepartment = deps
      .map((d) => ({ id: d.id, name: d.name, count: q.filter((x) => x.department_id === d.id).length }))
      .sort((a, b) => b.count - a.count);

    return {
      visits: q.length,
      completed: q.filter((x) => x.status === 'completed').length,
      noShows: q.filter((x) => x.status === 'no_show').length,
      avgWait: Math.round(avg(served.map((x) => mins(x.checked_in_at, x.called_at!)))),
      avgConsult: Math.round(avg(done.map((x) => mins(x.started_at, x.completed_at)))),
      emergencies: em.length,
      accepted: em.filter((e) => e.status === 'accepted').length,
      declined: em.filter((e) => e.status === 'declined').length,
      daily,
      waitByHour,
      byDepartment,
    };
  }
}
