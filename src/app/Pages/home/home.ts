import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ViewportScroller } from '@angular/common';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { HospitalMapComponent } from '../../shared/hospital-map';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService } from '../../core/services/hospital.service';
import { LocationService } from '../../core/services/location.service';
import { CarelyDoctor, CarelyHubService } from '../../core/services/carely-hub.service';
import { Hospital } from '../../core/models';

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
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  protected readonly hub = inject(CarelyHubService);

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

  /* ---------- Carely feature trio ---------- */
  protected readonly activeTrio = signal(0);
  protected readonly trioCards = [
    {
      title: 'Vaccination Tracker',
      desc: 'Track childhood & adult immunization milestones with verified dates and reminders.',
      img: '/images/feat-vaccine.svg',
      tone: 'pink',
      link: '/vaccinations',
    },
    {
      title: 'Medication Tracker',
      desc: 'Never miss a daily antibiotic or prescription dose with scheduled alerts.',
      img: '/images/feat-meds.jpg',
      tone: 'dark',
      link: '/medications',
    },
    {
      title: 'Medical Records',
      desc: 'Access lab summaries, prescriptions, and clinical notes in one secure vault.',
      img: '/images/feat-records.svg',
      tone: 'lavender',
      link: '/records',
    },
  ] as const;

  /* ---------- Doctors showcase ---------- */
  protected readonly docSpecialties = ['View All', 'Cardiologist', 'Gynecologist', 'Pediatricians', 'Orthopedic'];
  protected readonly docSpecialty = signal('View All');
  protected readonly selectedDoc = signal<CarelyDoctor | null>(null);
  protected readonly filteredDoctors = computed(() => {
    const s = this.docSpecialty();
    return s === 'View All' ? this.hub.doctors : this.hub.doctors.filter((d) => d.specialty === s);
  });

  /* ---------- How it works interactive steps ---------- */
  protected readonly activeStep = signal(0);
  protected readonly howSteps = [
    {
      num: '01',
      icon: 'bi-person',
      title: 'Create Your Health Profile',
      cardTitle: 'Create your Health Profile',
      body: 'Set up your personal or family health profile in minutes and keep your records ready.',
      cardBody: 'Set up your personal or family health profile in minutes and start booking or chatting with doctors...',
    },
    {
      num: '02',
      icon: 'bi-chat-dots',
      title: 'Describe Your Symptoms',
      cardTitle: 'Describe your Symptoms',
      body: 'Tell us how you are feeling or select a clinic department across partner hospitals.',
      cardBody: 'Share symptoms safely so triage teams or specialists prepare before your visit...',
    },
    {
      num: '03',
      icon: 'bi-heart-pulse',
      title: 'Connect With a Doctor',
      cardTitle: 'Connect with a Doctor',
      body: 'Get matched with a qualified healthcare professional via video or live outpatient queue.',
      cardBody: 'See your live queue token REG-014 move in real time or join a secure HD video consult...',
    },
    {
      num: '04',
      icon: 'bi-asterisk',
      title: 'Receive Care & Follow Up',
      cardTitle: 'Receive Care & Follow Up',
      body: 'Get medical advice, prescriptions, vaccination updates, and follow-up reminders.',
      cardBody: 'Review consultation summaries, Amoxicillin reminders, and next check-up dates anytime...',
    },
  ];

  /* ---------- Pricing plans ---------- */
  protected readonly plans = [
    {
      name: 'Starter Plan',
      price: 'Free',
      period: '',
      sub: 'For quick health questions, hospital bookings, and basic support',
      dark: false,
      features: [
        'Limited chat consultations',
        'General health guidance',
        'Hospital queue & symptom check',
        'Access to health resources',
        'Basic chat & visit history',
      ],
    },
    {
      name: 'Standard Plan',
      price: '₦4,500',
      period: '/ month',
      sub: 'For individuals and families who need regular access to healthcare advice',
      dark: true,
      features: [
        'Unlimited DocChat conversations',
        'Faster response times',
        'Medication and treatment guidance',
        'Health record & vaccine access',
        'All Basic Features Included',
      ],
    },
    {
      name: 'Premium Care Plan',
      price: '₦9,500',
      period: '/ month',
      sub: 'For comprehensive care, priority clinical triage, and continuous support',
      dark: false,
      features: [
        'Everything in Standard',
        'Instant priority responses',
        'Family profile support',
        'Early access to new features',
        'Prescription review assistance',
      ],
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
    });
  }

  bedStatus(h: Hospital): { label: string; tone: 'ok' | 'low' | 'none' } {
    if (!h.is_intake_active) return { label: 'Intake paused', tone: 'none' };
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

  protected bookDoctor(doc: CarelyDoctor): void {
    this.selectedDoc.set(null);
    this.book(doc.hospitalId);
  }
}
