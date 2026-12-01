import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { LogoComponent } from '../../shared/logo';
import { PhotoComponent } from './photo';
import { AuthService } from '../../core/services/auth.service';

/** Marketing home — composed sections (page-patterns: marketing route “home”). */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, LogoComponent, PhotoComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly year = new Date().getFullYear();

  protected readonly services = [
    { icon: 'bi-calendar2-check', title: 'Book online', body: 'Choose a hospital, department, doctor and a free slot. No phone calls, no paper cards.', img: 'service-booking', alt: 'Patient booking an appointment on a phone' },
    { icon: 'bi-ticket-perforated', title: 'Live queue token', body: 'Check in when you arrive and get a token like REG-014. Your place in line updates by itself.', img: 'service-queue', alt: 'Patients in a hospital waiting area' },
    { icon: 'bi-heart-pulse', title: 'Emergency requests', body: 'Send symptoms and your GPS location to the nearest hospital, which accepts or declines in minutes.', img: 'service-emergency', alt: 'Emergency team moving a patient' },
    { icon: 'bi-signpost-split', title: 'Automatic referrals', body: 'If a hospital has no bed, you see the closest ones that do, with distance and directions.', img: 'service-referral', alt: 'Doctor pointing to directions on a tablet' },
  ];

  protected readonly reasons = [
    { icon: 'bi-broadcast', title: 'Updates as they happen', body: 'Queue calls and emergency decisions reach your phone the moment staff act.' },
    { icon: 'bi-shield-lock', title: 'Private by design', body: 'Your records are visible only to you and the team treating you, enforced in the database.' },
    { icon: 'bi-phone', title: 'Works on any phone', body: 'Runs in the browser on a basic smartphone. Nothing to install.' },
    { icon: 'bi-sort-up', title: 'Fair priority', body: 'Emergencies are seen first, then everyone else in check-in order.' },
  ];

  protected readonly departments = [
    { name: 'General Medicine', body: 'Everyday illness, check-ups and long-term conditions.', img: 'dept-general', icon: 'bi-clipboard2-pulse' },
    { name: 'Paediatrics', body: 'Care for babies, children and teenagers.', img: 'dept-paediatrics', icon: 'bi-balloon-heart' },
    { name: 'Obstetrics & Gynaecology', body: 'Antenatal visits, pregnancy and women’s health.', img: 'dept-obstetrics', icon: 'bi-gender-female' },
    { name: 'Cardiology', body: 'Heart checks, blood pressure and ECG follow-up.', img: 'dept-cardiology', icon: 'bi-heart' },
  ];

  protected readonly audiences = [
    {
      tag: 'Patients and carers', title: 'Free', body: 'Book, check in and get emergency help from your phone.', ideal: 'Ideal for anyone visiting a clinic',
      points: ['Book any registered hospital', 'Live place in line', 'Emergency requests with GPS'], cta: 'Create an account', link: '/register', dark: false,
    },
    {
      tag: 'Hospital teams', title: 'Triage desk', body: 'See every incoming emergency with an alarm and decide in one click.', ideal: 'Ideal for triage and front desk',
      points: ['Accept or decline with a reason', 'Front-desk check-in', 'Bed and intake controls'], cta: 'Staff sign in', link: '/login', dark: true,
    },
    {
      tag: 'Doctors', title: 'Consult desk', body: 'Call patients in order and keep notes, without shouting names down a corridor.', ideal: 'Ideal for outpatient clinics',
      points: ['Call next with one click', 'Emergencies go first', 'Notes saved to the visit'], cta: 'Doctor sign in', link: '/login', dark: false,
    },
  ];

  protected readonly stories = [
    { kind: 'text', text: 'Ada checks in from the car park at 10:32 and waits in the shade outside. Her phone buzzes when REG-014 is called.', who: 'Patient', where: 'General Medicine' },
    { kind: 'text', text: 'Dr. Bakare clicks “Call next” and the waiting room screen shows the token. No one has to shout a name down the corridor.', who: 'Doctor', where: 'Consult desk' },
    { kind: 'image', img: 'story-checkin', title: 'Check in from your phone' },
    { kind: 'image', img: 'story-called', title: 'Called when it’s your turn' },
    { kind: 'text', text: 'A carer sends a breathing emergency at night. The first hospital has no ICU bed, so the request is re-routed to one 9 minutes away.', who: 'Carer', where: 'Emergency referral' },
    { kind: 'text', text: 'The triage officer hears the alarm, reads the symptoms and accepts. The patient gets token EMG-003 and directions.', who: 'Triage officer', where: 'Triage desk' },
  ];

  /** Real Commons photos, so captions describe the work, not invented names. */
  protected readonly doctors = [
    { name: 'On call, day and night', role: 'Emergency and general medicine', img: 'doctor-1', alt: 'A Nigerian doctor on call holding a stethoscope' },
    { name: 'Ward rounds', role: 'Paediatrics', img: 'doctor-2', alt: 'A Nigerian doctor examining a child on a children’s ward' },
    { name: 'Clinic consultations', role: 'Outpatient care', img: 'doctor-3', alt: 'A doctor with a young girl receiving medical care' },
  ];

  protected readonly faqs = [
    { q: 'Is Life-Grid free for patients?', a: 'Yes. Creating an account, booking, tracking your queue and sending emergency requests are free. Normal hospital charges still apply for your care.' },
    { q: 'Do I still need to go to the hospital?', a: 'Yes. Life-Grid manages your booking and your place in the queue. You check in when you arrive and see the doctor in person.' },
    { q: 'What happens if I miss my call?', a: 'The doctor can call you twice. If you’re still not there, you’re moved to the back of the line, and after a second miss the visit is marked as a no-show.' },
    { q: 'What if a hospital can’t take my emergency?', a: 'They must give a reason, and you’ll immediately see the nearest registered hospitals with free beds, how far they are, and a button to send your request there.' },
    { q: 'Does this replace calling 112?', a: 'No. If someone is unconscious, not breathing or bleeding heavily, call 112 first. Life-Grid helps you find a hospital that is ready for you.' },
    { q: 'Can I choose my doctor?', a: 'Yes. You pick the hospital, the department and the doctor, then choose one of their free time slots.' },
  ];

  protected readonly openFaq = signal(0);
  protected readonly bookName = signal('');
  protected readonly bookPhone = signal('');
  protected readonly bookDept = signal(this.departments[0].name);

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
