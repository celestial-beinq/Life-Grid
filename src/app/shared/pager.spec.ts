import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { Paged, PagerComponent } from './pager';

@Component({
  imports: [PagerComponent],
  template: `<app-pager [pager]="pg" noun="items" />`,
})
class Host {
  readonly items = signal(Array.from({ length: 23 }, (_, i) => i));
  readonly query = signal('');
  readonly pg = new Paged(() => this.items(), 10, () => this.query());
}

describe('Pager', () => {
  it('pages rows ten at a time and shows the range', async () => {
    const f = TestBed.createComponent(Host);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const pg = f.componentInstance.pg;
    expect(pg.rows()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(el.querySelector('.range')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1–10 of 23 items');
    expect(el.querySelectorAll('.num').length).toBe(3);

    (el.querySelector('[aria-label="Next page"]') as HTMLButtonElement).click();
    await f.whenStable();
    expect(pg.rows()[0]).toBe(10);
    (el.querySelectorAll('.num')[2] as HTMLButtonElement).click();
    await f.whenStable();
    expect(pg.rows()).toEqual([20, 21, 22]);
    expect(el.querySelector('.range')?.textContent).toContain('21–23');
  });

  it('clamps when rows shrink and resets to page 1 when filters change', async () => {
    const f = TestBed.createComponent(Host);
    await f.whenStable();
    const host = f.componentInstance;
    host.pg.go(2);
    host.items.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(host.pg.current()).toBe(1);
    host.query.set('x');
    await f.whenStable();
    expect(host.pg.current()).toBe(0);
  });

  it('switches rows per page from the selector and keeps the first visible row', async () => {
    const f = TestBed.createComponent(Host);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const pg = f.componentInstance.pg;
    pg.go(1);
    await f.whenStable();
    const buttons = Array.from(el.querySelectorAll('.per-btn')) as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['10', '25', '50']);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');

    buttons[1].click();
    await f.whenStable();
    expect(pg.size()).toBe(25);
    expect(pg.rows().length).toBe(23);
    expect(el.querySelector('.range')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1–23 of 23 items');
    expect(el.querySelector('.nums')).toBeNull();
  });
});
