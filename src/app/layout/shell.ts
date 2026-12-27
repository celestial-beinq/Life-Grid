import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../core/services/auth.service';
import { DbService } from '../core/services/db.service';
import { HospitalService, fullName, initials } from '../core/services/hospital.service';
import { ROLE_LABEL, UserRole } from '../core/models';
import { relativeTime } from '../core/utils';
import { playAlarm } from './alarm';
import { categoryLabel } from '../shared/labels';
import { LogoComponent } from '../shared/logo';

interface NavItem {
  label: string;
  icon: string;
  link: string;
  exact?: boolean;
  badge?: () => number;
  external?: boolean;
  tone?: 'emergency';
  /** Heading shown above this item; it starts a new group in the sidebar. */
  group?: string;
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LogoComponent],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly hospitals = inject(HospitalService);
  private readonly router = inject(Router);

  protected readonly user = this.auth.user;
  protected readonly navOpen = signal(false);
  /** Current URL, used to name the section in the top bar. */
  private readonly url = signal('');
  protected readonly inboxOpen = signal(false);
  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly relativeTime = relativeTime;
  protected readonly now = this.db.now;

  protected readonly roleLabel = computed(() => (this.user() ? ROLE_LABEL[this.user()!.role] : ''));
  protected readonly facility = computed(() => this.hospitals.hospital(this.user()?.hospital_id));

  protected readonly pendingEmergencies = computed(() => {
    const h = this.user()?.hospital_id;
    if (!h || this.user()?.role !== 'hospital_admin') return [];
    return this.db.emergencies().filter((e) => e.hospital_id === h && e.status === 'pending');
  });

  /** Undecided requests at any hospital (admin sidebar badge; hospitals get the alarm). */
  private readonly platformPending = computed(() => this.db.emergencies().filter((e) => e.status === 'pending').length);

  protected readonly notifications = computed(() =>
    this.db.notifications().filter((n) => n.user_id === this.user()?.id).slice(0, 20),
  );
  protected readonly unread = computed(() => this.notifications().filter((n) => !n.read).length);

  /** Incoming-emergency banner, shown on every staff page (FR-08). */
  protected readonly alertFor = signal<string | null>(null);
  protected readonly alertRequest = computed(() => this.db.emergencies().find((e) => e.id === this.alertFor()));
  protected readonly categoryLabel = categoryLabel;

  protected readonly nav = computed<NavItem[]>(() => {
    const u = this.user();
    if (!u) return [];
    const display = u.hospital_id ? `/display/${u.hospital_id}` : '';
    const byRole: Record<UserRole, NavItem[]> = {
      patient: [
        { label: 'Overview', icon: 'bi-house', link: '/patient', exact: true },
        { label: 'Book appointment', icon: 'bi-calendar-plus', link: '/patient/book' },
        { label: 'My appointments', icon: 'bi-calendar3', link: '/patient/appointments' },
        { label: 'Emergency help', icon: 'bi-heart-pulse', link: '/patient/emergency', tone: 'emergency' },
        { label: 'Profile', icon: 'bi-person', link: '/patient/profile' },
      ],
      doctor: [
        { label: 'Consult desk', icon: 'bi-clipboard2-pulse', link: '/doctor', exact: true },
        { label: 'My schedule', icon: 'bi-clock', link: '/doctor/schedule' },
        { label: 'Waiting room screen', icon: 'bi-display', link: display, external: true },
      ],
      hospital_admin: [
        { label: 'Overview', icon: 'bi-speedometer2', link: '/hospital', exact: true },
        { label: 'Emergency triage', icon: 'bi-heart-pulse', link: '/hospital/triage', badge: () => this.pendingEmergencies().length, tone: 'emergency' },
        { label: 'Live queue', icon: 'bi-people', link: '/hospital/queue' },
        { label: 'Departments', icon: 'bi-diagram-3', link: '/hospital/departments' },
        { label: 'Analytics', icon: 'bi-bar-chart-line', link: '/hospital/analytics' },
        { label: 'Facility settings', icon: 'bi-sliders', link: '/hospital/settings' },
        { label: 'Waiting room screen', icon: 'bi-display', link: display, external: true },
      ],
      system_admin: [
        { label: 'Overview', icon: 'bi-grid-1x2', link: '/admin', exact: true },
        { label: 'Analytics', icon: 'bi-bar-chart-line', link: '/admin/analytics' },
        { label: 'Emergencies', icon: 'bi-heart-pulse', link: '/admin/emergencies', badge: () => this.platformPending(), tone: 'emergency', group: 'Activity' },
        { label: 'Appointments', icon: 'bi-calendar3', link: '/admin/appointments' },
        { label: 'Live queues', icon: 'bi-list-ol', link: '/admin/queues' },
        { label: 'Hospitals', icon: 'bi-hospital', link: '/admin/hospitals', group: 'Directory' },
        { label: 'Departments', icon: 'bi-diagram-3', link: '/admin/departments' },
        { label: 'Users', icon: 'bi-people', link: '/admin/users' },
        { label: 'Audit log', icon: 'bi-journal-text', link: '/admin/audit', group: 'System' },
        { label: 'Settings', icon: 'bi-gear', link: '/admin/settings' },
      ],
    };
    return byRole[u.role];
  });

  /** Label of the nav item that matches the current page (longest match wins). */
  protected readonly section = computed(() => {
    const url = this.url().split(/[?#]/)[0];
    const hit = this.nav()
      .filter((n) => !n.external && (url === n.link || (!n.exact && url.startsWith(n.link + '/'))))
      .sort((a, b) => b.link.length - a.link.length)[0];
    return hit?.label ?? '';
  });


  constructor() {
    this.url.set(this.router.url);
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      this.url.set((e as NavigationEnd).urlAfterRedirects);
      this.navOpen.set(false);
      this.inboxOpen.set(false);
    });

    let known: Set<string> | null = null;
    effect(() => {
      const ids = this.pendingEmergencies().map((e) => e.id);
      untracked(() => {
        if (known) {
          const fresh = ids.find((id) => !known!.has(id));
          if (fresh) {
            this.alertFor.set(fresh);
            playAlarm();
          }
        }
        known = new Set(ids);
        if (this.alertFor() && !ids.includes(this.alertFor()!)) this.alertFor.set(null);
      });
    });
  }

  protected toggleInbox(): void {
    const open = !this.inboxOpen();
    this.inboxOpen.set(open);
    if (!open) this.markAllRead();
  }

  protected markAllRead(): void {
    const id = this.user()?.id;
    if (!id || !this.unread()) return;
    this.db.markNotificationsRead(id).catch(() => undefined);
  }

  protected openAlert(): void {
    this.alertFor.set(null);
    this.router.navigateByUrl('/hospital/triage');
  }
}
