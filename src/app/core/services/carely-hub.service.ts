import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export interface CarelyDoctor {
  id: string;
  name: string;
  specialty: 'Pediatricians' | 'Gynecologist' | 'Cardiologist' | 'Orthopedic' | 'General Medicine';
  roleLabel: string;
  hospitalId: string;
  hospitalName: string;
  city: string;
  photo: string;
  rating: string;
  experience: string;
  nextSlot: string;
  bio: string;
  videoAvailable: boolean;
}

export interface MedicalRecordItem {
  id: string;
  title: string;
  category: 'Prescriptions' | 'Lab Results' | 'Consultations' | 'Immunizations';
  medicationOrTest: string;
  doctor: string;
  hospital: string;
  date: string;
  status: 'Verified' | 'Active' | 'Reviewed';
  summary: string;
  notes: string;
}

export interface VaccinationMilestone {
  id: string;
  code: string;
  name: string;
  ageStage: string;
  dueDate: string;
  completed: boolean;
  clinic: string;
  note: string;
}

export interface MedicationItem {
  id: string;
  name: string;
  dosage: string;
  category: string;
  time: string;
  frequency: string;
  takenToday: boolean;
  refillDays: number;
  reminderEnabled: boolean;
}

export interface BlogArticle {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  author: string;
  authorRole: string;
  authorAvatar: string;
  readTime: string;
  publishedAt: string;
  image: string;
  keyTakeaways: string[];
  paragraphs: string[];
}

export const CARELY_DOCTORS: CarelyDoctor[] = [
  {
    id: 'cd-1',
    name: 'Dr. Adekunle',
    specialty: 'Pediatricians',
    roleLabel: 'Pediatrician Specialist',
    hospitalId: 'h-lagos-island',
    hospitalName: 'Lagos Island General Hospital',
    city: 'Lagos',
    photo: '/images/doc-1.jpg',
    rating: '4.9',
    experience: '12 yrs experience',
    nextSlot: 'Today, 11:20 AM',
    bio: 'Consultant pediatrician focused on childhood immunizations, developmental screening, and acute pediatric care.',
    videoAvailable: true,
  },
  {
    id: 'cd-2',
    name: 'Dr. Sarah T.',
    specialty: 'Gynecologist',
    roleLabel: 'Gynecology Specialist',
    hospitalId: 'h-victoria-crest',
    hospitalName: 'Victoria Island Specialist Hospital',
    city: 'Lagos',
    photo: '/images/doc-2.jpg',
    rating: '4.9',
    experience: '10 yrs experience',
    nextSlot: 'Today, 12:40 PM',
    bio: 'Specialist in maternal care, prenatal follow-ups, hormonal health, and confidential women’s telehealth consults.',
    videoAvailable: true,
  },
  {
    id: 'cd-3',
    name: 'Dr. Michael',
    specialty: 'Cardiologist',
    roleLabel: 'Cardiologist Specialist',
    hospitalId: 'h-ikeja-metro',
    hospitalName: 'Ikeja Metropolitan Medical Centre',
    city: 'Lagos',
    photo: '/images/doc-3.jpg',
    rating: '4.9',
    experience: '14 yrs experience',
    nextSlot: 'Today, 2:00 PM',
    bio: 'Clinical cardiologist managing hypertension, chest pain triage reviews, ECG assessments, and preventive heart care.',
    videoAvailable: true,
  },
  {
    id: 'cd-4',
    name: 'Dr. Stanley',
    specialty: 'Orthopedic',
    roleLabel: 'Orthopedic Specialist',
    hospitalId: 'h-wuse-teaching',
    hospitalName: 'Wuse Central Teaching Hospital',
    city: 'Abuja',
    photo: '/images/doc-4.jpg',
    rating: '4.8',
    experience: '9 yrs experience',
    nextSlot: 'Tomorrow, 9:00 AM',
    bio: 'Orthopedic trauma and joint recovery specialist supporting fracture follow-ups and sports injury rehabilitation.',
    videoAvailable: true,
  },
  {
    id: 'cd-5',
    name: 'Dr. Stones',
    specialty: 'Gynecologist',
    roleLabel: 'Gynecology Specialist',
    hospitalId: 'h-rivers-crest',
    hospitalName: 'Rivers Crest Teaching Hospital',
    city: 'Port Harcourt',
    photo: '/images/doc-5.jpg',
    rating: '4.9',
    experience: '22 yrs experience',
    nextSlot: 'Today, 3:20 PM',
    bio: 'Senior obstetrician & gynecologist coordinating high-risk prenatal clinics and specialist outpatient referrals.',
    videoAvailable: false,
  },
  {
    id: 'cd-6',
    name: 'Dr. Jane',
    specialty: 'Gynecologist',
    roleLabel: 'Gynecology Specialist',
    hospitalId: 'h-garden-city',
    hospitalName: 'Garden City Specialist Hospital',
    city: 'Port Harcourt',
    photo: '/images/doc-6.jpg',
    rating: '4.9',
    experience: '17 yrs experience',
    nextSlot: 'Tomorrow, 10:20 AM',
    bio: 'Focused on family wellness, preventive screenings, and seamless continuity between virtual and clinic visits.',
    videoAvailable: true,
  },
];

const INITIAL_RECORDS: MedicalRecordItem[] = [
  {
    id: 'rec-1',
    title: 'Paracetamol 500mg — Acute Fever Care',
    category: 'Prescriptions',
    medicationOrTest: 'Paracetamol 500mg Tablets',
    doctor: 'Dr. Tunde Bakare',
    hospital: 'Rivers Crest Teaching Hospital',
    date: '2026-12-03',
    status: 'Active',
    summary: 'Prescribed 500mg every 8 hours after meals for fever and tension headache.',
    notes: 'Stay hydrated; return to General Medicine outpatient clinic if temperature exceeds 38.5°C after 48 hours.',
  },
  {
    id: 'rec-2',
    title: 'Amoxicillin 500mg — Bacterial Infection Course',
    category: 'Prescriptions',
    medicationOrTest: 'Amoxicillin 500mg Capsules',
    doctor: 'Dr. Adekunle',
    hospital: 'Lagos Island General Hospital',
    date: '2026-11-24',
    status: 'Active',
    summary: '7-day antibiotic course taken morning and evening with scheduled adherence reminders.',
    notes: 'Complete the full 7-day regimen even if symptoms resolve early.',
  },
  {
    id: 'rec-3',
    title: 'Comprehensive Blood Count & Lipid Panel',
    category: 'Lab Results',
    medicationOrTest: 'CBC + Fasting Lipid Profile',
    doctor: 'Dr. Michael',
    hospital: 'Ikeja Metropolitan Medical Centre',
    date: '2026-11-18',
    status: 'Verified',
    summary: 'Hemoglobin 13.8 g/dL, WBC 6.2 ×10⁹/L, Total Cholesterol 174 mg/dL — all within normal reference range.',
    notes: 'Routine annual screening cleared. Continue balanced nutrition and light cardio 4x weekly.',
  },
  {
    id: 'rec-4',
    title: 'Cardiology Follow-up & ECG Assessment',
    category: 'Consultations',
    medicationOrTest: '12-Lead ECG + BP Review',
    doctor: 'Dr. Michael',
    hospital: 'Garden City Specialist Hospital',
    date: '2026-11-12',
    status: 'Reviewed',
    summary: 'Normal sinus rhythm at 72 bpm. Blood pressure measured 118/76 mmHg.',
    notes: 'No structural abnormalities noted. Follow-up recommended in 6 months.',
  },
  {
    id: 'rec-5',
    title: 'Childhood & Adult Immunization Certificate',
    category: 'Immunizations',
    medicationOrTest: '12 of 15 Core Milestones Verified',
    doctor: 'Dr. Adekunle',
    hospital: 'Lagos Island General Hospital',
    date: '2026-10-30',
    status: 'Verified',
    summary: 'BCG, OPV 1–3, PENTA 1–3, PCV 1, HepB, and Yellow Fever verified on digital card.',
    notes: 'Next scheduled milestone: MMR booster dose.',
  },
];

const INITIAL_VACCINES: VaccinationMilestone[] = [
  { id: 'v-1', code: 'BCG', name: 'BCG Tuberculosis Vaccine', ageStage: 'At Birth', dueDate: 'Completed', completed: true, clinic: 'Lagos Island General Hospital', note: 'Single intradermal dose verified.' },
  { id: 'v-2', code: 'OPV 0', name: 'Oral Polio Dose 0', ageStage: 'At Birth', dueDate: 'Completed', completed: true, clinic: 'Lagos Island General Hospital', note: 'Birth polio protection.' },
  { id: 'v-3', code: 'HepB', name: 'Hepatitis B Birth Dose', ageStage: 'At Birth', dueDate: 'Completed', completed: true, clinic: 'Lagos Island General Hospital', note: 'Administered within 24h.' },
  { id: 'v-4', code: 'OPV 1', name: 'Oral Polio Dose 1', ageStage: '6 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Recorded in immunization log.' },
  { id: 'v-5', code: 'PENTA 1', name: 'Pentavalent (DTP-HepB-Hib) 1', ageStage: '6 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Batch verified.' },
  { id: 'v-6', code: 'PCV 1', name: 'Pneumococcal Conjugate 1', ageStage: '6 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Recorded without reaction.' },
  { id: 'v-7', code: 'ROTA 1', name: 'Rotavirus Oral Dose 1', ageStage: '6 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Completed on schedule.' },
  { id: 'v-8', code: 'OPV 2', name: 'Oral Polio Dose 2', ageStage: '10 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Second booster verified.' },
  { id: 'v-9', code: 'PENTA 2', name: 'Pentavalent Dose 2', ageStage: '10 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Completed.' },
  { id: 'v-10', code: 'PCV 2', name: 'Pneumococcal Conjugate 2', ageStage: '10 Weeks', dueDate: 'Completed', completed: true, clinic: 'Rivers Crest Teaching Hospital', note: 'Completed.' },
  { id: 'v-11', code: 'IPV', name: 'Inactivated Polio Vaccine', ageStage: '14 Weeks', dueDate: 'Completed', completed: true, clinic: 'Ikeja Metropolitan Medical Centre', note: 'Verified.' },
  { id: 'v-12', code: 'YF', name: 'Yellow Fever Protection', ageStage: '9 Months', dueDate: 'Completed', completed: true, clinic: 'Ikeja Metropolitan Medical Centre', note: 'Digital yellow card issued.' },
  { id: 'v-13', code: 'MMR', name: 'Measles, Mumps & Rubella', ageStage: '12 Months', dueDate: 'Due this week', completed: false, clinic: 'Book at Paediatrics Clinic', note: 'Next priority milestone.' },
  { id: 'v-14', code: 'MEN-A', name: 'Meningococcal Conjugate', ageStage: '15 Months', dueDate: 'Upcoming', completed: false, clinic: 'Book at Paediatrics Clinic', note: 'Recommended seasonal protection.' },
  { id: 'v-15', code: 'TDAP', name: 'Tetanus & Diphtheria Booster', ageStage: 'Booster', dueDate: 'Upcoming', completed: false, clinic: 'General Medicine', note: 'Scheduled routine booster.' },
];

const INITIAL_MEDICATIONS: MedicationItem[] = [
  { id: 'm-1', name: 'Amoxicillin', dosage: '500mg Antibiotic', category: 'Antibiotic', time: '8:00 AM', frequency: 'Every 12 hours', takenToday: true, refillDays: 4, reminderEnabled: true },
  { id: 'm-2', name: 'Arventin', dosage: '200mg Inhaler / Tab', category: 'Respiratory', time: '12:00 PM', frequency: 'Once daily', takenToday: false, refillDays: 6, reminderEnabled: true },
  { id: 'm-3', name: 'Paracetamol', dosage: '500mg Analgesic', category: 'Pain & Fever', time: '6:00 PM', frequency: 'As needed', takenToday: false, refillDays: 12, reminderEnabled: true },
  { id: 'm-4', name: 'Vitamin D3', dosage: '1000 IU Softgel', category: 'Supplement', time: '9:00 AM', frequency: 'Daily with food', takenToday: true, refillDays: 18, reminderEnabled: false },
];

export const CARELY_BLOG_POSTS: BlogArticle[] = [
  {
    id: 'blog-1',
    title: 'Understanding Childhood Vaccination Schedules',
    excerpt: 'A clear milestone-by-milestone guide from birth through school age so parents never miss key doses.',
    category: 'Vaccination',
    author: 'Dr. Adekunle',
    authorRole: 'Pediatrician Specialist',
    authorAvatar: '/images/doc-1.jpg',
    readTime: '5 min read',
    publishedAt: 'Dec 2, 2026',
    image: '/images/family-sofa.jpg',
    keyTakeaways: [
      'Birth doses (BCG, OPV 0, HepB) establish critical early immunity in the first 72 hours.',
      'Six-week, ten-week, and fourteen-week clinic visits align multi-dose schedules cleanly.',
      'Use digital reminders to track catch-up windows without restarting a series.',
    ],
    paragraphs: [
      'Keeping up with immunization dates during the first year of life can feel overwhelming when balancing newborn checkups, work, and clinic queues. Grouping vaccines around standard 6-week, 10-week, 14-week, and 9-month milestones turns an intimidating chart into a predictable routine.',
      'Each milestone builds layered protection against preventable infections like tuberculosis, polio, pneumococcal disease, and measles. When a visit is delayed by travel or illness, clinics rarely restart the sequence—simply continuing from the next overdue dose restores protection safely.',
      'With Life-Grid’s Vaccination Tracker and online outpatient queue check-in, families can verify completed batch records from any hospital and reserve a pediatric slot ahead of busy morning hours.',
    ],
  },
  {
    id: 'blog-2',
    title: 'Common Vaccine Myths and the Facts Behind Them',
    excerpt: 'Evidence-based answers to the top questions patients ask clinicians before routine immunizations.',
    category: 'Immunity',
    author: 'Dr. Sarah T.',
    authorRole: 'Gynecology Specialist',
    authorAvatar: '/images/doc-2.jpg',
    readTime: '4 min read',
    publishedAt: 'Nov 28, 2026',
    image: '/images/feat-vaccine.svg',
    keyTakeaways: [
      'Mild soreness or low-grade warmth after a shot signals a normal immune training response.',
      'Combination vaccines safely protect against multiple conditions in fewer clinic visits.',
      'Licensed clinicians review allergies and medical history prior to every dose.',
    ],
    paragraphs: [
      'Questions about vaccines are healthy—and speaking openly with your doctor is the best way to feel confident before any clinic appointment. One common misconception is that receiving combination vaccines overwhelms the immune system; in reality, modern vaccines expose the body to only tiny, targeted proteins.',
      'Another frequent concern is mild fever or arm tenderness following immunization. Rather than indicating illness, those brief symptoms show that immune cells are recognizing the antigen and building durable memory.',
      'Always bring your digital immunization log to your appointment so your clinician can review prior batches and answer family-specific questions.',
    ],
  },
  {
    id: 'blog-3',
    title: '5 Tips for Managing Your Medications Effectively',
    excerpt: 'Simple daily habits, timing cues, and refill checkpoints that keep prescriptions working safely.',
    category: 'Medication',
    author: 'Dr. Michael',
    authorRole: 'Cardiologist Specialist',
    authorAvatar: '/images/doc-3.jpg',
    readTime: '6 min read',
    publishedAt: 'Nov 21, 2026',
    image: '/images/feat-meds.jpg',
    keyTakeaways: [
      'Anchor daily doses to consistent routines such as morning tea or brushing your teeth.',
      'Never stop antibiotic courses early even when fever and discomfort subside.',
      'Set refill alerts at least 4 days before a bottle runs empty.',
    ],
    paragraphs: [
      'Even the right prescription loses effectiveness when doses are skipped or taken at irregular intervals. Pairing your 8:00 AM and 8:00 PM medications with daily anchors you never skip dramatically improves consistency.',
      'For antibiotics like Amoxicillin, stopping halfway leaves resilient bacteria behind. Meanwhile, chronic therapies like blood pressure or asthma inhalers require steady daily coverage and timely refills.',
      'Life-Grid’s Medication Tracker logs every taken dose, flags low-supply refills 4 days ahead, and lets you share an accurate medication list during video or in-person consultations.',
    ],
  },
  {
    id: 'blog-4',
    title: 'How to Keep Your Medical Records Organized',
    excerpt: 'Why centralizing prescriptions, lab panels, and hospital visit summaries speeds up every clinic visit.',
    category: 'Records',
    author: 'Dr. Jane',
    authorRole: 'Gynecology Specialist',
    authorAvatar: '/images/doc-6.jpg',
    readTime: '5 min read',
    publishedAt: 'Nov 14, 2026',
    image: '/images/feat-records.svg',
    keyTakeaways: [
      'Keep lab panels, allergies, and active prescriptions searchable in one digital vault.',
      'Carry your latest medication dosages when visiting a new specialist or triage desk.',
      'Review post-consultation doctor notes immediately after each visit.',
    ],
    paragraphs: [
      'Walking into a new specialist clinic with loose paper slips makes it harder for doctors to spot trends in blood pressure, lab markers, or prior prescriptions. Having chronological digital summaries saves valuable consultation time.',
      'Whenever you finish a Life-Grid appointment or lab check, store the verified summary alongside your prescriptions and immunization card. In urgent situations, immediate clarity on medications and conditions helps triage teams act faster.',
    ],
  },
];

const HUB_KEY = 'lifegrid.carely_hub.v1';

interface HubState {
  records: MedicalRecordItem[];
  vaccines: VaccinationMilestone[];
  medications: MedicationItem[];
  newsletterEmail: string | null;
}

@Injectable({ providedIn: 'root' })
export class CarelyHubService {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly state = signal<HubState>(this.load());

  readonly doctors = CARELY_DOCTORS;
  readonly blogPosts = CARELY_BLOG_POSTS;

  readonly records = computed(() => this.state().records);
  readonly vaccines = computed(() => this.state().vaccines);
  readonly medications = computed(() => this.state().medications);
  readonly newsletterEmail = computed(() => this.state().newsletterEmail);

  readonly vaccineStats = computed(() => {
    const list = this.state().vaccines;
    const done = list.filter((v) => v.completed).length;
    return { done, total: list.length, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
  });

  readonly medStats = computed(() => {
    const list = this.state().medications;
    const taken = list.filter((m) => m.takenToday).length;
    const refillSoon = list.filter((m) => m.refillDays <= 5).length;
    return { taken, total: list.length, refillSoon };
  });

  toggleVaccine(id: string): void {
    this.update((s) => ({
      ...s,
      vaccines: s.vaccines.map((v) =>
        v.id === id
          ? { ...v, completed: !v.completed, dueDate: !v.completed ? 'Completed' : 'Due this week' }
          : v,
      ),
    }));
  }

  toggleMedicationTaken(id: string): void {
    this.update((s) => ({
      ...s,
      medications: s.medications.map((m) => (m.id === id ? { ...m, takenToday: !m.takenToday } : m)),
    }));
  }

  toggleMedicationReminder(id: string): void {
    this.update((s) => ({
      ...s,
      medications: s.medications.map((m) =>
        m.id === id ? { ...m, reminderEnabled: !m.reminderEnabled } : m,
      ),
    }));
  }

  addMedication(input: { name: string; dosage: string; category: string; time: string; frequency: string }): void {
    const item: MedicationItem = {
      id: `m-${Date.now()}`,
      name: input.name.trim(),
      dosage: input.dosage.trim(),
      category: input.category.trim() || 'Prescription',
      time: input.time.trim() || '8:00 AM',
      frequency: input.frequency.trim() || 'Daily',
      takenToday: false,
      refillDays: 14,
      reminderEnabled: true,
    };
    this.update((s) => ({ ...s, medications: [item, ...s.medications] }));
  }

  addRecord(input: {
    title: string;
    category: MedicalRecordItem['category'];
    medicationOrTest: string;
    doctor: string;
    hospital: string;
    summary: string;
  }): void {
    const item: MedicalRecordItem = {
      id: `rec-${Date.now()}`,
      title: input.title.trim(),
      category: input.category,
      medicationOrTest: input.medicationOrTest.trim(),
      doctor: input.doctor.trim() || 'Self-recorded',
      hospital: input.hospital.trim() || 'Carely Personal Vault',
      date: new Date().toISOString().slice(0, 10),
      status: 'Active',
      summary: input.summary.trim(),
      notes: 'Added to your personal Life-Grid health vault.',
    };
    this.update((s) => ({ ...s, records: [item, ...s.records] }));
  }

  subscribeNewsletter(email: string): void {
    this.update((s) => ({ ...s, newsletterEmail: email.trim() }));
  }

  private update(fn: (s: HubState) => HubState): void {
    const next = fn(this.state());
    this.state.set(next);
    if (!this.browser) return;
    try {
      localStorage.setItem(HUB_KEY, JSON.stringify(next));
    } catch {
      /* ignore storage quota */
    }
  }

  private load(): HubState {
    const fallback: HubState = {
      records: INITIAL_RECORDS,
      vaccines: INITIAL_VACCINES,
      medications: INITIAL_MEDICATIONS,
      newsletterEmail: null,
    };
    if (!this.browser) return fallback;
    try {
      const raw = localStorage.getItem(HUB_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<HubState>;
      return {
        records: parsed.records?.length ? parsed.records : INITIAL_RECORDS,
        vaccines: parsed.vaccines?.length ? parsed.vaccines : INITIAL_VACCINES,
        medications: parsed.medications?.length ? parsed.medications : INITIAL_MEDICATIONS,
        newsletterEmail: parsed.newsletterEmail ?? null,
      };
    } catch {
      return fallback;
    }
  }
}
