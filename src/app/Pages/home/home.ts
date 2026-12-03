import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { LogoComponent } from '../../shared/logo';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';

/** Marketing home — composed sections (page-patterns: marketing route “home”). */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, LogoComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  private readonly hs = inject(HospitalService);
  protected readonly year = new Date().getFullYear();

  /** Live hospital list from the same data the app uses; filtered by the finder. */
  protected readonly query = signal('');
  protected readonly hospitals = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.hs
      .hospitals()
      .map((h) => ({ h, depts: this.hs.departmentsOf(h.id) }))
      .filter(({ h, depts }) => !q || [h.name, h.address, ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(q));
  });

  protected readonly tiles = [
    { tag: 'Outpatient clinics', title: 'Book a visit', icon: 'bi-calendar2-check', link: '/register' },
    { tag: 'On the day', title: 'Track your queue', icon: 'bi-ticket-perforated', link: '/login' },
    { tag: 'When it can’t wait', title: 'Emergency help', icon: 'bi-heart-pulse', link: '/patient/emergency', emg: true },
  ];

  protected readonly steps = [
    { title: 'Book a slot', body: 'Choose the hospital, department, doctor and a free time.' },
    { title: 'Get your code', body: 'Your booking code arrives by SMS and email straight away.' },
    { title: 'Check in on arrival', body: 'Tap check in at the hospital and get a token like REG-014.' },
    { title: 'Wait anywhere', body: 'Watch your place move up. We alert you when you’re called.' },
  ];

  protected readonly staff = [
    { icon: 'bi-broadcast', title: 'Triage desk', body: 'New emergencies arrive with an alarm. Accept in one click, or decline with a reason and the patient is referred on.' },
    { icon: 'bi-clipboard2-pulse', title: 'Consult desk', body: 'Call the next patient, start and finish consultations, and keep notes. Emergencies go first.' },
    { icon: 'bi-bar-chart-line', title: 'Analytics', body: 'Waiting times, busiest hours, department load and emergency acceptance, updated as you work.' },
  ];

  protected readonly faqs = [
    { q: 'Is Life-Grid free for patients?', a: 'Yes. Booking, tracking your queue and sending emergency requests are free. Normal hospital charges still apply for your care.' },
    { q: 'Do I still need to go to the hospital?', a: 'Yes. Life-Grid handles your booking and your place in line. You check in when you arrive and see the doctor in person.' },
    { q: 'What happens if I miss my call?', a: 'The doctor can call you twice. After that you move to the back of the line, and a second miss is recorded as a no-show.' },
    { q: 'What if a hospital can’t take my emergency?', a: 'They must give a reason, and you’ll see the nearest registered hospitals with free beds, with distance and a button to send your request there.' },
    { q: 'Does this replace calling 112?', a: 'No. If someone is unconscious, not breathing or bleeding heavily, call 112 first. Life-Grid helps you find a hospital that is ready for you.' },
  ];
  protected readonly openFaq = signal(0);

  protected readonly departments = ['General Medicine', 'Paediatrics', 'Obstetrics & Gynaecology', 'Cardiology', 'Radiology'];
  protected readonly bookName = signal('');
  protected readonly bookPhone = signal('');
  protected readonly bookDept = signal(this.departments[0]);

  protected toggleFaq(i: number): void {
    this.openFaq.set(this.openFaq() === i ? -1 : i);
  }

  protected startBooking(): void {
    if (this.auth.isSignedIn()) {
      this.router.navigate(['/patient/book']);
      return;
    }
    const [first, ...rest] = this.bookName().trim().split(/\s+/);
    this.router.navigate(['/register'], {
      queryParams: { first: first || null, last: rest.join(' ') || null, phone: this.bookPhone().trim() || null },
    });
  }
}
