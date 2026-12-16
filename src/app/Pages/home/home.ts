import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { LiveQueueComponent } from './live-queue';
import { FooterComponent } from '../../Component/footer/footer';
import { HospitalMapComponent } from '../../shared/hospital-map';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { Hospital } from '../../core/models';
import { Flap } from '../../shared/flap';

/** Public home: headline over the live "Now serving" board, steps, hospital finder, emergency guidance, FAQ. */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, FooterComponent, HospitalMapComponent, LiveQueueComponent, Flap],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);

  protected readonly allHospitals = computed(() => this.hs.inCity(this.loc.city()));
  protected readonly query = signal('');
  protected readonly selectedHospitalId = signal<string | null>(null);

  /** Same set as the list, so searching filters the map markers too. */
  protected readonly mapHospitals = computed(() => this.directory().map((r) => r.h));

  protected readonly directory = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.allHospitals()
      .map((h) => ({ h, depts: this.hs.departmentsOf(h.id) }))
      .filter(({ h, depts }) => !q || [h.name, h.address, h.city, ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(q));
    return list;
  });

  protected readonly steps = [
    { title: 'Book online', body: 'Choose a hospital, department, doctor and a free time slot.', token: false },
    { title: 'Get your booking code', body: 'It arrives by SMS and email straight away.', token: false },
    { title: 'Check in on arrival', body: 'Tap Check in at the hospital and you get a queue token.', token: true },
    { title: 'Get called', body: 'Wait where you like. Your phone alerts you when the doctor is ready.', token: false },
  ];

  protected readonly faqs = [
    {
      q: 'Is Life-Grid free for patients?',
      a: 'Yes. Booking, tracking your queue and sending emergency requests are free. Normal hospital charges still apply for your care.',
    },
    {
      q: 'Do I still need to go to the hospital?',
      a: 'Yes. Life-Grid handles your booking and your place in the queue. You check in when you arrive and see the doctor in person.',
    },
    {
      q: 'What happens if I miss my call?',
      a: 'The doctor can call you twice. After that you move to the back of the line, and a second miss is recorded as a no-show.',
    },
    {
      q: 'Does this replace calling 112?',
      a: 'No. If someone is unconscious, not breathing or bleeding heavily, call 112 first. Life-Grid helps you find a hospital that is ready for you.',
    },
  ];

  bedStatus(h: Hospital): { label: string; tone: 'ok' | 'low' | 'none' } {
    if (!h.is_intake_active) return { label: 'Intake paused', tone: 'none' };
    if (h.beds_available === 0) return { label: 'No beds free', tone: 'none' };
    if (h.beds_available <= 4) return { label: `${h.beds_available} beds free`, tone: 'low' };
    return { label: `${h.beds_available} beds free`, tone: 'ok' };
  }

  protected book(hospitalId?: string): void {
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book'], {
      queryParams: hospitalId ? { hospital: hospitalId } : undefined,
    });
  }
}
