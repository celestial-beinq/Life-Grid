import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { AppointmentService } from '../../core/services/appointment.service';
import { EmergencyService } from '../../core/services/emergency.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { DbService } from '../../core/services/db.service';
import { LiveTokenComponent } from '../../shared/live-token';
import { prettyTime, relativeTime, todayISO } from '../../core/utils';
import { categoryLabel } from '../../shared/labels';

/** Patient Dashboard — live queue status, upcoming appointments, and emergency network. */
@Component({
  selector: 'app-patient-dashboard',
  imports: [RouterLink, DatePipe, LiveTokenComponent],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class PatientDashboard {
  private readonly auth = inject(AuthService);
  private readonly appts = inject(AppointmentService);
  private readonly emergencies = inject(EmergencyService);
  protected readonly hospitals = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  private readonly db = inject(DbService);

  protected readonly user = this.auth.user;
  protected readonly fullName = fullName;
  protected readonly prettyTime = prettyTime;
  protected readonly categoryLabel = categoryLabel;
  protected readonly relativeTime = relativeTime;
  protected readonly now = this.db.now;

  protected readonly greeting = computed(() => {
    const h = new Date(this.db.now()).getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  });

  private readonly mine = computed(() => {
    this.db.appointments();
    return this.appts.forPatient(this.user()!.id);
  });

  protected readonly today = computed(() =>
    this.mine().filter((a) => a.appointment_date === todayISO() && a.status !== 'cancelled'),
  );

  protected readonly upcoming = computed(() =>
    this.mine()
      .filter((a) => a.appointment_date > todayISO() && ['scheduled', 'confirmed'].includes(a.status))
      .slice(0, 4),
  );

  protected readonly activeEmergencyHospitals = computed(() =>
    this.hospitals.inCity(this.loc.city()).filter((h) => h.is_intake_active && h.beds_available > 0).length,
  );

  /** Hospitals in the patient’s city with free beds, most beds first. */
  protected readonly nearby = computed(() =>
    this.hospitals
      .inCity(this.loc.city())
      .filter((h) => h.is_intake_active && h.beds_available > 0)
      .sort((a, b) => b.beds_available - a.beds_available)
      .slice(0, 3),
  );

  protected readonly openEmergency = computed(() => {
    this.db.emergencies();
    return this.emergencies.forPatient(this.user()!.id).find((e) => {
      const fresh = Date.now() - new Date(e.created_at).getTime() < 1000 * 60 * 60 * 6;
      return fresh && e.status !== 'cancelled';
    });
  });
}
