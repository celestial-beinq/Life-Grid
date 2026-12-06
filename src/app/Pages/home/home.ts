import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ViewportScroller } from '@angular/common';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { HospitalMapComponent } from '../../shared/hospital-map';
import { AuthService } from '../../core/services/auth.service';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { Hospital, Profile } from '../../core/models';

const PORTRAITS = [
  '/images/doc-1.jpg',
  '/images/doc-2.jpg',
  '/images/doc-3.jpg',
  '/images/doc-4.jpg',
  '/images/doc-5.jpg',
  '/images/doc-6.jpg',
];

/** Marketing home — Carely editorial aesthetic adapted to Life-Grid hospital bookings, live queues & emergency referrals. */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, FooterComponent, HospitalMapComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  private readonly scroller = inject(ViewportScroller);
  protected readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  protected readonly fullName = fullName;

  /* ---------- Quick booking ---------- */
  protected readonly allHospitals = computed(() => this.hs.inCity(this.loc.city()));
  protected readonly pickHospital = signal('');
  protected readonly pickDept = signal('');
  protected readonly pickDepts = computed(() => (this.pickHospital() ? this.hs.departmentsOf(this.pickHospital()) : []));

  /* ---------- Hospital directory + map ---------- */
  protected readonly query = signal('');
  protected readonly hospFilter = signal('All');
  protected readonly hospFilters = ['All', 'Emergency Open', 'Paediatrics', 'Cardiology'];
  protected readonly selectedHospitalId = signal<string | null>(null);

  protected readonly directory = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.hospFilter();
    return this.allHospitals()
      .map((h) => ({ h, depts: this.hs.departmentsOf(h.id) }))
      .filter(({ h, depts }) => {
        if (f === 'Emergency Open' && (!h.is_intake_active || h.beds_available === 0)) return false;
        if (f !== 'All' && f !== 'Emergency Open' && !depts.some((d) => d.name.toLowerCase().includes(f.toLowerCase()))) {
          return false;
        }
        return !q || [h.name, h.address, h.city, ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(q);
      });
  });

  /* ---------- Core Life-Grid Feature Trio ---------- */
  protected readonly activeTrio = signal(0);
  protected readonly trioCards = [
    {
      title: 'Book an appointment',
      desc: 'Choose a registered hospital, clinic department, doctor, and a 20-minute slot.',
      img: '/images/how-doctor.jpg',
      tone: 'pink',
      link: '/patient/book',
    },
    {
      title: 'Check your queue live',
      desc: 'Check in on arrival to receive your token (e.g. REG-014) and track every move.',
      img: '/images/family-sofa.jpg',
      tone: 'dark',
      link: '/login',
    },
    {
      title: 'Get emergency help',
      desc: 'Send your symptoms and GPS location directly to the nearest hospital with free beds.',
      img: '/images/hospital-exterior.jpg',
      tone: 'lavender',
      link: '/patient/emergency',
    },
  ] as const;

  /* ---------- Real City Doctors Showcase ---------- */
  protected readonly docFilter = signal('View All');
  protected readonly activeDoc = signal<{
    doc: Profile;
    deptName: string;
    hospitalName: string;
    photo: string;
    daysCount: number;
  } | null>(null);

  private readonly cityDoctors = computed(() => {
    const ids = new Set(this.allHospitals().map((h) => h.id));
    return this.db
      .profiles()
      .filter((p) => p.role === 'doctor' && p.hospital_id && ids.has(p.hospital_id))
      .slice(0, 6)
      .map((doc, idx) => ({
        doc,
        deptName: this.hs.department(doc.department_id)?.name ?? 'General Medicine',
        hospitalName: this.hs.hospital(doc.hospital_id)?.name ?? '',
        photo: PORTRAITS[idx % PORTRAITS.length],
        daysCount: this.hs.workingDays(doc.id).length,
      }));
  });

  protected readonly docFilters = computed(() => {
    const names = Array.from(new Set(this.cityDoctors().map((r) => r.deptName))).sort();
    return ['View All', ...names];
  });

  protected readonly filteredDoctors = computed(() => {
    const f = this.docFilter();
    return f === 'View All' ? this.cityDoctors() : this.cityDoctors().filter((r) => r.deptName === f);
  });

  /* ---------- How booking works (4 steps) ---------- */
  protected readonly activeStep = signal(0);
  protected readonly steps = [
    {
      num: '01',
      icon: 'bi-calendar2-plus',
      title: 'Book online',
      body: 'Choose a hospital, department, doctor and a free time slot.',
    },
    {
      num: '02',
      icon: 'bi-chat-square-text',
      title: 'Receive your code',
      body: 'Your booking code is sent by SMS and email straight away.',
    },
    {
      num: '03',
      icon: 'bi-geo-alt',
      title: 'Check in on arrival',
      body: 'Tap “Check in” at the hospital to get a queue token such as REG-014.',
    },
    {
      num: '04',
      icon: 'bi-bell',
      title: 'Get called',
      body: 'Wait where you like. Your phone alerts you when the doctor is ready.',
    },
  ];

  /* ---------- Departments A–Z ---------- */
  protected readonly departments = computed(() => {
    const map = new Map<string, number>();
    for (const h of this.allHospitals()) {
      for (const d of this.hs.departmentsOf(h.id)) map.set(d.name, (map.get(d.name) ?? 0) + 1);
    }
    const icons: Record<string, string> = {
      'General Medicine': 'bi-clipboard2-pulse',
      Paediatrics: 'bi-balloon-heart',
      Cardiology: 'bi-heart-pulse',
      'Obstetrics & Gynaecology': 'bi-gender-female',
      Radiology: 'bi-radioactive',
      'Laboratory Services': 'bi-eyedropper',
    };
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count, icon: icons[name] ?? 'bi-hospital' }));
  });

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
      q: 'What if a hospital can’t take my emergency?',
      a: 'They must give a reason, and you will see the nearest registered hospitals with free beds, how far they are and a button to send your request there.',
    },
    {
      q: 'Does this replace calling 112?',
      a: 'No. If someone is unconscious, not breathing or bleeding heavily, call 112 first. Life-Grid helps you find a hospital that is ready for you.',
    },
    {
      q: 'Who can see my information?',
      a: 'Only you and the hospital team treating you. Access is controlled by role and enforced by the database itself.',
    },
  ];

  constructor() {
    effect(() => {
      const ids = new Set(this.allHospitals().map((h) => h.id));
      if (this.pickHospital() && !ids.has(this.pickHospital())) {
        this.pickHospital.set('');
        this.pickDept.set('');
      }
      if (this.selectedHospitalId() && !ids.has(this.selectedHospitalId()!)) {
        this.selectedHospitalId.set(null);
      }
      this.docFilter.set('View All');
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

  protected bookDoctor(doc: Profile): void {
    this.activeDoc.set(null);
    this.book(doc.hospital_id ?? '', doc.department_id ?? '');
  }
}
