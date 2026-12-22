import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PublicQueuePage, normalizeToken } from './queue';
import { DbService } from '../../core/services/db.service';
import { fixtures } from '../../../testing/fixtures';

describe('normalizeToken', () => {
  it('accepts loose input and returns a canonical token', () => {
    expect(normalizeToken('reg 5')).toBe('REG-005');
    expect(normalizeToken('REG-014')).toBe('REG-014');
    expect(normalizeToken('7')).toBe('REG-007');
    expect(normalizeToken('emg-1')).toBe('EMG-001');
    expect(normalizeToken('hello')).toBeNull();
    expect(normalizeToken('')).toBeNull();
  });
});

describe('PublicQueuePage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [PublicQueuePage], providers: [provideRouter([])] });
    TestBed.inject(DbService).useSnapshot(fixtures());
  });

  it('is visible without signing in and finds a token’s place in line', () => {
    const fixture = TestBed.createComponent(PublicQueuePage);
    const page = fixture.componentInstance as unknown as {
      hospitalId: { set(v: string): void };
      token: { set(v: string): void };
      check(): void;
    };
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.board:not(.board-empty)').length).toBeGreaterThan(0);

    page.hospitalId.set('h-rivers-crest');
    page.token.set('reg 5');
    page.check();
    fixture.detectChanges();
    const text = fixture.nativeElement.querySelector('#f-result').textContent as string;
    expect(text).toContain('REG-005');
    expect(text).toContain('ahead of you');
    // Public page never shows patient names.
    expect(fixture.nativeElement.textContent).not.toContain('Segun Adeyemi');
  });
});
