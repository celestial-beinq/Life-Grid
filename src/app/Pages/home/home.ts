import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ViewportScroller } from '@angular/common';
import { Header } from '../../Component/header/header';
import { LogoComponent } from '../../shared/logo';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { Hospital } from '../../core/models';

/** Marketing home — classic hospital information layout (page-patterns: marketing route “home”). */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, LogoComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  private readonly scroller = inject(ViewportScroller);
  protected readonly auth = inject(AuthService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  protected readonly year = new Date().getFullYear();

  /* ---------- Quick booking (hero card) ---------- */
  protected readonly allHospitals = computed(() => this.hs.inCity(this.loc.city()));
  protected readonly pickHospital = signal('');
  protected readonly pickDept = signal('');
  protected readonly pickDepts = computed(() => (this.pickHospital() ? this.hs.departmentsOf(this.pickHospital()) : []));

  /* ---------- Hospital directory (live data) ---------- */
  protected readonly query = signal('');
  protected readonly directory = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.allHospitals()
      .map((h) => ({ h, depts: this.hs.departmentsOf(h.id) }))
      .filter(({ h, depts }) => !q || [h.name, h.address, h.city, ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(q));
  });

  /* ---------- Departments A–Z ---------- */
  protected readonly departments = computed(() => {
    const map = new Map<string, number>();
    for (const h of this.allHospitals()) for (const d of this.hs.departmentsOf(h.id)) map.set(d.name, (map.get(d.name) ?? 0) + 1);
    const icons: Record<string, string> = {
      'General Medicine': 'bi-clipboard2-pulse', Paediatrics: 'bi-balloon-heart', Cardiology: 'bi-heart-pulse',
      'Obstetrics & Gynaecology': 'bi-gender-female', Radiology: 'bi-radioactive', 'Laboratory Services': 'bi-eyedropper',
    };
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count, icon: icons[name] ?? 'bi-hospital' }));
  });

  protected readonly steps = [
    { title: 'Book online', body: 'Choose a hospital, department, doctor and a free time slot.' },
    { title: 'Receive your code', body: 'Your booking code is sent by SMS and email straight away.' },
    { title: 'Check in on arrival', body: 'Tap “Check in” at the hospital to get a queue token such as REG-014.' },
    { title: 'Get called', body: 'Wait where you like. Your phone alerts you when the doctor is ready.' },
  ];

  protected readonly faqs = [
    { q: 'Is Life-Grid free for patients?', a: 'Yes. Booking, tracking your queue and sending emergency requests are free. Normal hospital charges still apply for your care.' },
    { q: 'Do I still need to go to the hospital?', a: 'Yes. Life-Grid handles your booking and your place in the queue. You check in when you arrive and see the doctor in person.' },
    { q: 'What happens if I miss my call?', a: 'The doctor can call you twice. After that you move to the back of the line, and a second miss is recorded as a no-show.' },
    { q: 'What if a hospital can’t take my emergency?', a: 'They must give a reason, and you will see the nearest registered hospitals with free beds, how far they are and a button to send your request there.' },
    { q: 'Does this replace calling 112?', a: 'No. If someone is unconscious, not breathing or bleeding heavily, call 112 first. Life-Grid helps you find a hospital that is ready for you.' },
    { q: 'Who can see my information?', a: 'Only you and the hospital team treating you. Access is controlled by role and enforced by the database itself.' },
  ];

  constructor() {
    effect(() => {
      const ids = new Set(this.allHospitals().map((h) => h.id));
      if (this.pickHospital() && !ids.has(this.pickHospital())) {
        this.pickHospital.set('');
        this.pickDept.set('');
      }
    });
  }

  bedStatus(h: Hospital): { label: string; tone: 'ok' | 'low' | 'none' } {
    if (!h.is_intake_active) return { label: 'Not taking emergencies', tone: 'none' };
    if (h.beds_available === 0) return { label: 'No beds free', tone: 'none' };
    if (h.beds_available <= 4) return { label: `${h.beds_available} beds free`, tone: 'low' };
    return { label: `${h.beds_available} beds free`, tone: 'ok' };
  }

  protected onSearch(term: string): void {
    this.query.set(term);
    this.scroller.scrollToAnchor('hospitals');
  }

  protected book(hospitalId = this.pickHospital(), deptId = this.pickDept()): void {
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book'], {
      queryParams: hospitalId ? { hospital: hospitalId, dept: deptId || null } : undefined,
    });
  }
}
