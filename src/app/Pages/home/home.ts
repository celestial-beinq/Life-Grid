import { Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { pad } from '../../core/utils';

const START = 14;

@Component({
  selector: 'app-home',
  imports: [RouterLink, Header],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  /** Hero board: the one orchestrated motion on the page. */
  protected readonly serving = signal(START);
  protected readonly nowCode = computed(() => `REG-${pad(this.serving())}`);
  protected readonly upNext = computed(() => [1, 2, 3].map((i) => `REG-${pad(this.serving() + i)}`));
  protected readonly yours = `REG-${pad(START + 3)}`;
  protected readonly ahead = computed(() => Math.max(0, START + 3 - this.serving()));
  protected readonly year = new Date().getFullYear();

  protected readonly steps = [
    { title: 'Book a slot', body: 'Pick the hospital, department, doctor and a free time. Two people can’t book the same slot.' },
    { title: 'Get your booking code', body: 'You get a reference like APT-8492 by SMS and email straight away.' },
    { title: 'Check in when you arrive', body: 'Tap check in on your phone at the hospital. You get a queue token, e.g. REG-014.' },
    { title: 'Wait anywhere', body: 'Watch your token move up live. Your phone alerts you when the doctor calls you.' },
  ];

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const id = setInterval(() => this.serving.update((n) => (n >= START + 3 ? START : n + 1)), 3200);
      destroyRef.onDestroy(() => clearInterval(id));
    });
  }
}
