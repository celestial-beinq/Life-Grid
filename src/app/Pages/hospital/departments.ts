import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { DbService } from '../../core/services/db.service';
import { ToastService } from '../../core/services/toast.service';
import { todayISO, uid } from '../../core/utils';
import { Paged, PagerComponent } from '../../shared/pager';

/** Pattern 1 — List / Index of departments and their doctors. */
@Component({
  selector: 'app-departments',
  imports: [FormsModule, PagerComponent],
  templateUrl: './departments.html',
  styleUrl: './departments.css',
})
export class DepartmentsPage {
  private readonly auth = inject(AuthService);
  protected readonly hs = inject(HospitalService);
  private readonly db = inject(DbService);
  private readonly toast = inject(ToastService);

  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly adding = signal(false);
  protected readonly name = signal('');
  protected readonly code = signal('');
  protected readonly tried = signal(false);

  protected readonly hospitalId = computed(() => this.auth.user()!.hospital_id!);
  /** Ten rows per page. */
  protected readonly pg = new Paged(() => this.rows(), 10);
  protected readonly rows = computed(() => {
    this.db.departments();
    this.db.profiles();
    const today = todayISO();
    return this.hs.departmentsOf(this.hospitalId()).map((d) => ({
      dept: d,
      doctors: this.hs.doctorsIn(d.id),
      waiting: this.db.queues().filter((q) => q.department_id === d.id && q.queue_date === today && q.status === 'waiting').length,
    }));
  });

  protected readonly codeTaken = computed(() =>
    this.hs.departmentsOf(this.hospitalId()).some((d) => d.code.toLowerCase() === this.code().trim().toLowerCase()),
  );
  protected readonly valid = computed(() => this.name().trim().length >= 3 && /^[A-Za-z]{2,5}$/.test(this.code().trim()) && !this.codeTaken());

  protected days(doctorId: string): string {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const d = this.hs.workingDays(doctorId).sort();
    return d.length ? d.map((x) => names[x]).join(', ') : 'No hospital hours set';
  }

  protected async add(): Promise<void> {
    this.tried.set(true);
    if (!this.valid()) return;
    try {
      await this.hs.addDepartment(
        { id: uid(), hospital_id: this.hospitalId(), name: this.name().trim(), code: this.code().trim().toUpperCase(), created_at: new Date().toISOString() },
        this.auth.user()!.id,
      );
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    }
    this.toast.show(`Added ${this.name().trim()}. Patients can book it once a doctor is assigned.`, 'success');
    this.name.set('');
    this.code.set('');
    this.tried.set(false);
    this.adding.set(false);
  }
}
