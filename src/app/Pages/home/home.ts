import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { LiveQueueComponent } from './live-queue';
import { FooterComponent } from '../../Component/footer/footer';
import { HospitalMapComponent } from '../../shared/hospital-map';
import { AuthService } from '../../core/services/auth.service';
import { HospitalService, fullName } from '../../core/services/hospital.service';
import { QueueService } from '../../core/services/queue.service';
import { DbService } from '../../core/services/db.service';
import { LocationService } from '../../core/services/location.service';
import { Hospital, QueueEntry } from '../../core/models';
import { todayISO } from '../../core/utils';

/** Public home: live now-serving hero, tasks, live queue, steps, hospital finder, emergency guidance, FAQ. */
@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule, Header, FooterComponent, HospitalMapComponent, LiveQueueComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  private readonly hs = inject(HospitalService);
  protected readonly loc = inject(LocationService);
  private readonly queue = inject(QueueService);
  private readonly db = inject(DbService);

  /** Hero panel: the token being called (or in with a doctor) right now in the chosen city. */
  protected readonly heroBoard = computed(() => {
    this.db.now();
    const ids = new Set(this.allHospitals().map((h) => h.id));
    const today = todayISO();
    const active = this.db
      .queues()
      .filter((q) => ids.has(q.hospital_id) && q.queue_date === today && q.doctor_id && (q.status === 'called' || q.status === 'in_consultation'))
      .sort((a, b) => Number(b.status === 'called') - Number(a.status === 'called') || (b.called_at ?? '').localeCompare(a.called_at ?? ''));
    const q = active[0];
    if (!q) return null;
    const next: QueueEntry[] = this.queue.lineFor(q.hospital_id, q.doctor_id!).slice(0, 3);
    return {
      token: q.token_code,
      emergency: q.queue_type === 'emergency',
      calling: q.status === 'called',
      hospital: this.hs.hospital(q.hospital_id)?.name ?? '',
      doctor: fullName(this.hs.profile(q.doctor_id)),
      dept: this.hs.department(q.department_id ?? this.hs.profile(q.doctor_id)?.department_id)?.name ?? 'Emergency',
      next,
    };
  });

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

  protected readonly tasks = [
    { title: 'Book an appointment', desc: 'Pick a hospital, a doctor and a free time.', icon: 'bi-calendar2-plus', link: '/patient/book', emergency: false },
    { title: 'Follow your token', desc: 'Check in on arrival and watch your place move.', icon: 'bi-ticket-perforated', link: '/queue', emergency: false },
    { title: 'Get emergency help', desc: 'Reach the nearest hospital with a free bed.', icon: 'bi-heart-pulse', link: '/patient/emergency', emergency: true },
  ] as const;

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
