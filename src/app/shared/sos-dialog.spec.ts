import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SosDialogComponent } from './sos-dialog';
import { SosService } from './sos';

describe('SosDialog', () => {
  beforeEach(() => localStorage.clear());

  async function open() {
    TestBed.configureTestingModule({ imports: [SosDialogComponent], providers: [provideRouter([])] });
    const f = TestBed.createComponent(SosDialogComponent);
    TestBed.inject(SosService).open();
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const click = async (sel: string) => {
      (el.querySelector(sel) as HTMLElement).click();
      await f.whenStable();
    };
    const type = async (sel: string, v: string) => {
      const i = el.querySelector(sel) as HTMLInputElement;
      i.value = v;
      i.dispatchEvent(new Event('input'));
      await f.whenStable();
    };
    const current = () => el.querySelector('.stp.open .stp-h')?.textContent?.trim();
    const shown = () => el.querySelectorAll('.stp').length;
    const footBtn = () => el.querySelector('.sos-foot .btn:last-child') as HTMLButtonElement;
    return { f, el, click, type, current, shown, footBtn };
  }

  it('shows one step at a time and reveals the next only when the step is complete', async () => {
    const { el, click, type, current, shown, footBtn } = await open();
    expect(shown()).toBe(1);
    expect(current()).toBe('What’s happening?');

    footBtn().click(); // Continue with nothing filled in
    await new Promise((r) => setTimeout(r));
    expect(current()).toBe('What’s happening?');
    expect(shown()).toBe(1);
    expect(el.querySelector('.err')).toBeTruthy();

    await click('.cat');
    await click('.sev-critical');
    await type('#sos-desc', 'Collapsed and breathing fast');
    footBtn().click();
    await new Promise((r) => setTimeout(r));
    expect(current()).toBe('Where are you?');
    expect(shown()).toBe(2);
    expect(el.querySelector('.stp.done .stp-sum')?.textContent).toContain('Critical');
    expect(el.querySelector('.dest-txt b')?.textContent?.length).toBeGreaterThan(3);

    footBtn().click();
    await new Promise((r) => setTimeout(r));
    expect(current()).toBe('How can the team reach you?');
    expect(shown()).toBe(3);
    expect(footBtn().textContent).toContain('Send SOS alert');

    footBtn().click(); // no phone yet
    await new Promise((r) => setTimeout(r));
    expect(el.querySelector('#sos-phone')?.classList).toContain('is-invalid');

    await type('#sos-phone', '0803 123 4567');
    footBtn().click();
    await new Promise((r) => setTimeout(r));
    expect(el.querySelector('.sos-done h3')?.textContent).toContain('Alert sent to');
    expect(el.querySelector('.flow')).toBeNull();
  });

  it('reopens a finished step with Edit and keeps what was entered', async () => {
    const { el, click, type, current, footBtn } = await open();
    await click('.cat');
    await click('.sev-urgent');
    await type('#sos-desc', 'Deep cut on the arm');
    footBtn().click();
    await new Promise((r) => setTimeout(r));
    expect(current()).toBe('Where are you?');

    (el.querySelector('.stp.done .edit') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r));
    expect(current()).toBe('What’s happening?');
    expect((el.querySelector('#sos-desc') as HTMLTextAreaElement).value).toBe('Deep cut on the arm');
    expect(el.querySelector('.sev-urgent')?.getAttribute('aria-pressed')).toBe('true');
  });
});
