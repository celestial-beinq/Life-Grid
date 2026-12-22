import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LiveQueueComponent } from './live-queue';
import { LocationService } from '../../core/services/location.service';
import { DbService } from '../../core/services/db.service';
import { fixtures, minutesAgo } from '../../../testing/fixtures';

describe('LiveQueueComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [LiveQueueComponent], providers: [provideRouter([])] });
    TestBed.inject(DbService).useSnapshot(fixtures());
  });

  it('shows a live board for every city', () => {
    const loc = TestBed.inject(LocationService);
    const fixture = TestBed.createComponent(LiveQueueComponent);
    for (const city of ['Lagos', 'Abuja', 'Port Harcourt']) {
      loc.setCity(city);
      fixture.detectChanges();
      const boards = fixture.nativeElement.querySelectorAll('.board:not(.board-empty)');
      expect(boards.length).toBeGreaterThan(0);
      expect(fixture.nativeElement.querySelector('#lq-h').textContent).toContain(city);
    }
  });

  it('updates the board when a doctor calls the next patient', () => {
    TestBed.inject(LocationService).setCity('Port Harcourt');
    const fixture = TestBed.createComponent(LiveQueueComponent);
    fixture.detectChanges();
    const board = () =>
      [...fixture.nativeElement.querySelectorAll('.board')].find((b: Element) => b.textContent?.includes('Rivers Crest')) as HTMLElement;
    expect(board().querySelector('.b-token')!.textContent!.trim()).toBe('REG-004');

    // The doctor finishes REG-004 and calls the next patient (the server picks the emergency first).
    const rows = fixtures();
    rows.queues = rows.queues!.map((q) =>
      q.id === 'q-r4' ? { ...q, status: 'completed' as const, completed_at: minutesAgo(0) }
      : q.id === 'q-re1' ? { ...q, status: 'called' as const, doctor_id: 'u-dr-bakare', call_count: 1, called_at: minutesAgo(0) }
      : q);
    TestBed.inject(DbService).useSnapshot(rows);
    fixture.detectChanges();

    // Emergency tokens are called ahead of regular ones.
    expect(board().querySelector('.b-token')!.textContent!.trim()).toBe('EMG-001');
    expect(board().classList).toContain('calling');
  });
});
