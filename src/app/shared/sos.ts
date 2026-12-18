import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { DbService } from '../core/services/db.service';

const STORAGE_KEY = 'lifegrid.sos';

/**
 * Opens the public Emergency SOS form and remembers the alerts sent from
 * this browser, so the caller can get back to the one they're tracking.
 * Signed-in patients go to their own emergency page instead, where the
 * request is tied to their account.
 */
@Injectable({ providedIn: 'root' })
export class SosService {
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly isOpen = signal(false);
  private readonly ids = signal<string[]>(this.load());
  private opener: HTMLElement | null = null;

  /** The newest alert from this browser that still needs the caller's attention. */
  readonly active = computed(() => {
    const mine = new Set(this.ids());
    const dayAgo = this.db.now() - 24 * 3600_000;
    return this.db
      .emergencies()
      .filter((e) => mine.has(e.id) && (e.status === 'pending' || (e.status === 'accepted' && Date.parse(e.created_at) > dayAgo)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  });

  open(): void {
    if (this.auth.user()?.role === 'patient') {
      this.router.navigate(['/patient/emergency']);
      return;
    }
    if (this.browser) this.opener = document.activeElement as HTMLElement | null;
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
    // Hand focus back to whatever opened the form.
    const el = this.opener;
    this.opener = null;
    if (el?.isConnected) setTimeout(() => el.focus());
  }

  remember(id: string): void {
    const next = [id, ...this.ids().filter((x) => x !== id)].slice(0, 10);
    this.ids.set(next);
    if (this.browser) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
    }
  }

  private load(): string[] {
    if (!this.browser) return [];
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 10) : [];
    } catch {
      return [];
    }
  }
}
