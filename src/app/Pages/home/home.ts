import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { LiveQueueComponent } from './live-queue';
import { FooterComponent } from '../../Component/footer/footer';
import { HospitalMapComponent } from '../../shared/hospital-map';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { DbService } from '../../core/services/db.service';
import { QueueService } from '../../core/services/queue.service';
import { LocationService } from '../../core/services/location.service';
import { Hospital } from '../../core/models';
import { Flap } from '../../shared/flap';
import { BedBoardComponent } from '../../shared/bed-board';
import { SosFabComponent } from '../../shared/sos-fab';
import { SosService } from '../../shared/sos';
import { prettyTime, relativeTime, todayISO } from '../../core/utils';

/** Public home: headline over a live operations stage (bed board, now calling, a waiting token), why it works, the connected views, the journey, hospital finder, emergency, FAQ and a booking call to action. */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, FooterComponent, HospitalMapComponent, LiveQueueComponent, Flap, BedBoardComponent, SosFabComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  protected readonly sos = inject(SosService);
  private readonly db = inject(DbService);
  private readonly queue = inject(QueueService);
  protected readonly fullName = fullName;
  protected readonly prettyTime = prettyTime;
  protected readonly relativeTime = relativeTime;
  protected readonly now = this.db.now;

  /** Tabs in the "connected" section and the FAQ. */
  protected readonly view = signal<'queue' | 'beds' | 'emergency'>('queue');
  protected readonly faqTab = signal<'Patients' | 'Hospitals' | 'Emergencies'>('Patients');

  /** The most recent call in the city: the dark notice on the hero stage. */
  protected readonly lastCall = computed(() => {
    const ids = new Set(this.allHospitals().map((h) => h.id));
    const today = todayISO();
    const q = this.db
      .queues()
      .filter((e) => e.queue_date === today && ids.has(e.hospital_id) && e.called_at)
      .sort((a, b) => b.called_at!.localeCompare(a.called_at!))[0];
    if (!q) return null;
    return {
      token: q.token_code,
      emergency: q.queue_type === 'emergency',
      calling: q.status === 'called',
      hospital: this.hs.hospital(q.hospital_id)?.name ?? '',
      doctor: fullName(this.hs.profile(q.doctor_id)),
      dept: this.hs.department(q.department_id)?.name ?? 'Emergency',
      at: q.called_at!,
    };
  });

  /** Booking widget in the closing call to action: the next five days and a few times. */
  protected readonly days = (() => {
    const out: { key: string; dow: string; day: number }[] = [];
    const d = new Date();
    for (let i = 0; out.length < 5 && i < 9; i++) {
      const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
      if (x.getDay() === 0 || x.getDay() === 6) continue;
      out.push({ key: x.toDateString(), dow: x.toLocaleDateString('en-GB', { weekday: 'short' }), day: x.getDate() });
    }
    return out;
  })();
  protected readonly times = ['09:00', '10:20', '11:40', '14:00'];
  protected readonly pickDay = signal(0);
  protected readonly pickTime = signal('10:20');

  /** Today's numbers for the chosen city, from the same rows the hospitals update. */
  protected readonly pulse = computed(() => {
    const list = this.allHospitals();
    const ids = new Set(list.map((h) => h.id));
    const today = todayISO();
    const rows = this.db.queues().filter((q) => q.queue_date === today && ids.has(q.hospital_id));
    return {
      hospitals: list.length,
      doctors: list.reduce((n, h) => n + this.hs.doctorsAt(h.id).length, 0),
      beds: list.filter((h) => h.is_intake_active).reduce((n, h) => n + h.beds_available, 0),
      waiting: rows.filter((q) => q.status === 'waiting').length,
      seen: rows.filter((q) => q.status === 'completed').length,
      calling: rows.filter((q) => q.status === 'called' || q.status === 'in_consultation').length,
    };
  });

  /** A real token waiting in the city right now, shown as an example of what patients see. */
  protected readonly sample = computed(() => {
    this.db.now();
    const ids = new Set(this.allHospitals().map((h) => h.id));
    const today = todayISO();
    const q = this.db
      .queues()
      .filter((e) => e.queue_date === today && ids.has(e.hospital_id) && e.status === 'waiting' && e.queue_type === 'regular')
      .map((e) => ({ e, st: this.queue.standing(e) }))
      .sort((a, b) => a.st.position - b.st.position)[0];
    if (!q) return null;
    return { token: q.e.token_code, hospital: this.hs.hospital(q.e.hospital_id)?.name ?? '', ...q.st };
  });

  /** One doctor to introduce in the "what you can do" grid. */
  protected readonly featuredDoctor = computed(() => {
    for (const h of this.allHospitals()) {
      const d = this.hs.doctorsAt(h.id)[0];
      if (d) return { name: fullName(d), dept: this.hs.department(d.department_id)?.name ?? '', hospital: h.name, initials: (d.first_name[0] ?? '') + (d.last_name[0] ?? '') };
    }
    return null;
  });

  protected readonly allHospitals = computed(() => this.hs.inCity(this.loc.city()));

  /** Hospital names for the scrolling strip, repeated so one copy is wider than the screen. */
  protected readonly marquee = computed(() => {
    const names = this.allHospitals().map((h) => h.name);
    if (!names.length) return [];
    const out: string[] = [];
    while (out.length < 8) out.push(...names);
    return out;
  });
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

  /** The journey, in order: each step is a real screen in the app. */
  protected readonly steps = [
    { when: 'Mon 08:12', title: 'Booked from home', body: 'Hospital, department, doctor and a free slot, picked in about two minutes.', by: 'Patient app' },
    { when: 'Thu 10:24', title: 'Checked in at the desk', body: 'One tap on arrival turns the booking into a queue token.', by: 'Front desk, patient app' },
    { when: 'Thu 10:51', title: 'Called to the room', body: 'The doctor calls the next token. Phone, SMS and the waiting room screen all change at once.', by: 'Consult desk' },
    { when: 'Thu 11:07', title: 'Seen, notes saved', body: 'Consultation notes go straight onto the visit record the patient can read.', by: 'Doctor, patient' },
  ];

  protected readonly faqGroups = {
    Patients: [
      { q: 'Is Life-Grid free for patients?', a: 'Yes. Booking, tracking your queue and sending emergency requests are free. Normal hospital charges still apply for your care.' },
      { q: 'Do I still need to go to the hospital?', a: 'Yes. Life-Grid handles your booking and your place in the queue. You check in when you arrive and see the doctor in person.' },
      { q: 'What happens if I miss my call?', a: 'The doctor can call you twice. After that you move to the back of the line, and a second miss is recorded as a no-show.' },
    ],
    Hospitals: [
      { q: 'What does the hospital team use?', a: 'Doctors run their line from the consult desk, the front desk checks patients in, and the facility admin keeps beds, intake and departments up to date.' },
      { q: 'Can we show the queue in our waiting room?', a: 'Yes. Every hospital has a waiting room screen that shows who is being called, room by room. Open it on any TV with a browser.' },
    ],
    Emergencies: [
      { q: 'Does this replace calling 112?', a: 'No. If someone is unconscious, not breathing or bleeding heavily, call 112 first. Life-Grid helps you find a hospital that is ready for you.' },
      { q: 'How is an emergency request routed?', a: 'It goes to the nearest hospital taking emergencies with free beds. If they cannot take you, you see other hospitals that can.' },
    ],
  } as const;
  protected readonly faqTabs = ['Patients', 'Hospitals', 'Emergencies'] as const;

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
