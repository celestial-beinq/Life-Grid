import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { AppointmentService, SlotTakenError } from '../../core/services/appointment.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { DbService } from '../../core/services/db.service';
import { LocationService } from '../../core/services/location.service';
import { addDays, prettyTime, todayISO } from '../../core/utils';
import { lgasFor } from '../../core/lga';

type Step = 0 | 1 | 2 | 3 | 4;

/** Pattern 3 — Form (multi-step). UC-03 steps 1–7. */
@Component({
  selector: 'app-book',
  imports: [FormsModule, DatePipe, RouterLink],
  templateUrl: './book.html',
  styleUrl: './book.css',
})
export class BookPage {
  protected readonly hs = inject(HospitalService);
  private readonly appts = inject(AppointmentService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly db = inject(DbService);
  protected readonly loc = inject(LocationService);

  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly prettyTime = prettyTime;
  protected readonly stepNames = ['Hospital', 'Department', 'Doctor', 'Date and time', 'Confirm'];

  protected readonly step = signal<Step>(0);
  protected readonly hospitalId = signal<string | null>(null);
  protected readonly departmentId = signal<string | null>(null);
  protected readonly doctorId = signal<string | null>(null);
  protected readonly date = signal<string>(todayISO());
  protected readonly time = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly reasonTouched = signal(false);
  protected readonly busy = signal(false);

  protected readonly hospital = computed(() => this.hs.hospital(this.hospitalId() ?? undefined));
  /** Local government filter: '' shows every hospital in the city. */
  protected readonly lga = signal('');
  /** LGAs in this city that have at least one hospital, in list order. */
  protected readonly lgaOptions = computed(() => {
    const used = new Set(this.hs.inCity(this.loc.city()).map((h) => h.lga));
    return lgasFor(this.loc.city()).filter((l) => used.has(l));
  });
  protected readonly cityHospitals = computed(() =>
    this.hs.inCity(this.loc.city()).filter((h) => !this.lga() || h.lga === this.lga()),
  );
  protected readonly department = computed(() => this.hs.department(this.departmentId() ?? undefined));
  protected readonly doctor = computed(() => this.hs.profile(this.doctorId() ?? undefined));
  protected readonly departments = computed(() => (this.hospitalId() ? this.hs.departmentsOf(this.hospitalId()!) : []));
  protected readonly doctors = computed(() => (this.departmentId() ? this.hs.doctorsIn(this.departmentId()!) : []));

  constructor() {
    const qp = this.route.snapshot.queryParamMap;
    const hId = qp.get('hospital');
    const h = hId ? this.hs.hospital(hId) : undefined;
    if (h) {
      this.loc.setCity(h.city);
      this.hospitalId.set(h.id);
      const dId = qp.get('dept');
      const d = dId ? this.hs.department(dId) : undefined;
      if (d && d.hospital_id === h.id) {
        this.departmentId.set(d.id);
        this.step.set(2);
      } else {
        this.step.set(1);
      }
    }
  }

  protected switchCity(city: string): void {
    this.loc.setCity(city);
    this.lga.set('');
    if (this.hospital()?.city !== this.loc.city()) {
      this.hospitalId.set(null);
      this.departmentId.set(null);
      this.doctorId.set(null);
      this.time.set(null);
    }
  }

  protected readonly days = computed(() => {
    const working = this.doctorId() ? this.hs.workingDays(this.doctorId()!) : [];
    return Array.from({ length: 14 }, (_, i) => {
      const iso = addDays(todayISO(), i);
      const dow = new Date(iso + 'T00:00:00').getDay();
      return { iso, works: working.includes(dow) };
    });
  });

  protected readonly slots = computed(() => {
    this.db.appointments();
    return this.doctorId() ? this.appts.slotsFor(this.doctorId()!, this.date()) : [];
  });
  protected readonly freeCount = computed(() => this.slots().filter((s) => s.available).length);
  protected readonly reasonValid = computed(() => this.reason().trim().length >= 5);

  protected pickHospital(id: string): void {
    if (this.hospitalId() !== id) {
      this.departmentId.set(null);
      this.doctorId.set(null);
      this.time.set(null);
    }
    this.hospitalId.set(id);
    this.step.set(1);
  }

  protected pickDepartment(id: string): void {
    if (this.departmentId() !== id) {
      this.doctorId.set(null);
      this.time.set(null);
    }
    this.departmentId.set(id);
    this.step.set(2);
  }

  protected pickDoctor(id: string): void {
    if (this.doctorId() !== id) this.time.set(null);
    this.doctorId.set(id);
    const first = this.days().find((d) => d.works && this.appts.slotsFor(id, d.iso).some((s) => s.available));
    this.date.set(first?.iso ?? todayISO());
    this.step.set(3);
  }

  protected pickDate(iso: string): void {
    this.date.set(iso);
    this.time.set(null);
  }

  protected goTo(s: number): void {
    if (s <= this.maxReachable()) this.step.set(s as Step);
  }

  protected maxReachable(): number {
    if (!this.hospitalId()) return 0;
    if (!this.departmentId()) return 1;
    if (!this.doctorId()) return 2;
    if (!this.time()) return 3;
    return 4;
  }

  protected async confirm(): Promise<void> {
    this.reasonTouched.set(true);
    if (!this.reasonValid() || this.busy()) return;
    this.busy.set(true);
    try {
      const apt = await this.appts.book({
        patient_id: this.auth.user()!.id,
        hospital_id: this.hospitalId()!,
        department_id: this.departmentId()!,
        doctor_id: this.doctorId()!,
        appointment_date: this.date(),
        appointment_time: this.time()!,
        reason: this.reason().trim(),
      });
      this.toast.show(`Booked ${apt.booking_reference}. Confirmation sent by SMS and email.`, 'success');
      this.router.navigate(['/patient/appointments', apt.id]);
    } catch (e) {
      // UC-03 alt flow 5a: someone took the slot — keep everything else, re-pick time.
      this.toast.show((e as Error).message, 'danger');
      if (e instanceof SlotTakenError) {
        this.time.set(null);
        this.step.set(3);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
