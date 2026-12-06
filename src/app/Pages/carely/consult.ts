import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Header } from '../../Component/header/header';
import { FooterComponent } from '../../Component/footer/footer';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-carely-consult',
  imports: [RouterLink, Header, FooterComponent],
  template: `
    <app-header />

    <main id="main" class="pg">
      <section class="wrap consult-hero">
        <div class="ch-copy">
          <div class="tp-badge">
            <span class="tp-star"><i class="bi bi-star-fill" aria-hidden="true"></i></span>
            <span><strong>4.9</strong> on TrustPilot</span>
          </div>
          <h1>Get Medical Advice Without Leaving Home</h1>
          <p class="sub">
            Connect face-to-face with licensed doctors for follow-ups, prescription guidance, and specialist consultations—or reserve an in-person queue slot right away.
          </p>
          <div class="cta-row">
            <button type="button" class="pill pill-dark pill-lg" (click)="startConsult()">
              Start Consultation
            </button>
            <a routerLink="/doctors" class="pill pill-light pill-lg">Browse Specialists</a>
          </div>
          <ul class="trust-row">
            <li><i class="bi bi-shield-check" aria-hidden="true"></i> Secure</li>
            <li><i class="bi bi-lock-fill" aria-hidden="true"></i> Private</li>
            <li><i class="bi bi-person-check-fill" aria-hidden="true"></i> Licensed Professionals</li>
          </ul>
        </div>

        <div class="ch-visual">
          <div class="doc-avatars" aria-hidden="true">
            <img src="/images/doc-1.jpg" alt="" />
            <img src="/images/doc-2.jpg" alt="" />
            <img src="/images/doc-3.jpg" alt="" />
          </div>

          <div class="phone-frame">
            <img src="/images/video-doctor.jpg" alt="Dr. Sarah Tancredi on video call" class="phone-bg" />
            <div class="pip-cam">
              <img src="/images/hero-woman.jpg" alt="Patient video feed" />
            </div>

            <div class="call-overlay">
              <strong>Dr. Sarah Tancredi</strong>
              <span>{{ muted() ? 'Microphone Muted' : '29:30 · HD Encrypted' }}</span>
              <div class="call-controls">
                <button type="button" aria-label="Toggle microphone" (click)="muted.set(!muted())">
                  <i class="bi" [class.bi-mic-mute-fill]="muted()" [class.bi-mic-fill]="!muted()" aria-hidden="true"></i>
                </button>
                <button type="button" class="end-btn" aria-label="End preview call" (click)="toast.show('Video session preview ready — book a slot to start.', 'default')">
                  <i class="bi bi-telephone-x-fill" aria-hidden="true"></i>
                </button>
                <button type="button" aria-label="Toggle camera" (click)="camOff.set(!camOff())">
                  <i class="bi" [class.bi-camera-video-off-fill]="camOff()" [class.bi-camera-video-fill]="!camOff()" aria-hidden="true"></i>
                </button>
              </div>
            </div>
          </div>

          <div class="voice-memo">
            <img src="/images/doc-4.jpg" alt="Voice note avatar" />
            <button type="button" class="play-btn" aria-label="Play voice summary" (click)="playing.set(!playing())">
              <i class="bi" [class.bi-pause-fill]="playing()" [class.bi-play-fill]="!playing()" aria-hidden="true"></i>
            </button>
            <div class="wave" aria-hidden="true">
              <span></span><span></span><span></span><span></span><span></span><span></span>
              <span></span><span></span><span></span><span></span><span></span><span></span>
            </div>
            <small>{{ playing() ? '0:12' : '0:07' }} / 17:12</small>
          </div>

          <div class="float-doc-card">
            <div class="fdc-top">
              <img src="/images/doc-1.jpg" alt="Dr. Babatunde" />
              <div>
                <strong>Dr. Babatunde</strong>
                <span>Medical Specialist</span>
                <small>LASUTH · Lagos</small>
              </div>
            </div>
            <button type="button" class="pill pill-dark w-100 btn-sm" (click)="startConsult()">
              <i class="bi bi-camera-video" aria-hidden="true"></i> Video Call
            </button>
          </div>
        </div>
      </section>
    </main>

    <app-footer />
  `,
  styles: `
    .wrap { max-width: 1240px; margin: 0 auto; padding: 0 1.5rem; }
    .pg { background: #ffffff; }
    .consult-hero {
      display: grid; grid-template-columns: 1.02fr 0.98fr; gap: 3rem; align-items: center;
      padding: 4rem 1.5rem 5rem;
    }
    .tp-badge {
      display: inline-flex; align-items: center; gap: 0.55rem;
      font-size: 0.9rem; color: var(--ink); margin-bottom: 1.25rem;
    }
    .tp-star {
      width: 24px; height: 24px; border-radius: 6px; background: var(--ink); color: #fff;
      display: grid; place-items: center; font-size: 0.72rem;
    }
    .ch-copy h1 { font-size: clamp(2.3rem, 4.5vw, 3.6rem); line-height: 1.08; margin: 0 0 1rem; }
    .sub { color: var(--ink-2); font-size: 1.08rem; line-height: 1.65; margin: 0 0 2rem; max-width: 34rem; }
    .cta-row { display: flex; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 2.25rem; }
    .trust-row {
      list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 1.25rem;
      color: var(--ink-3); font-size: 0.88rem; font-weight: 500;
    }
    .trust-row li { display: inline-flex; align-items: center; gap: 0.45rem; }

    .ch-visual { position: relative; display: flex; justify-content: center; padding: 2.5rem 1rem; }
    .doc-avatars {
      position: absolute; top: 0; right: 10%; display: flex; align-items: center; gap: -6px;
    }
    .doc-avatars img {
      width: 44px; height: 44px; border-radius: 50%; object-fit: cover; object-position: top;
      border: 3px solid #fff; margin-left: -8px; box-shadow: var(--shadow-soft);
    }
    .phone-frame {
      position: relative; width: 290px; height: 520px; border-radius: 38px;
      border: 8px solid var(--ink); overflow: hidden; box-shadow: 0 28px 64px rgba(20, 20, 22, 0.22);
      background: #141416;
    }
    .phone-bg { width: 100%; height: 100%; object-fit: cover; }
    .pip-cam {
      position: absolute; top: 16px; left: 16px; width: 76px; height: 96px;
      border-radius: 16px; overflow: hidden; border: 2px solid rgba(255,255,255,0.8);
    }
    .pip-cam img { width: 100%; height: 100%; object-fit: cover; }
    .call-overlay {
      position: absolute; left: 12px; right: 12px; bottom: 14px;
      background: rgba(20, 20, 22, 0.72); backdrop-filter: blur(10px);
      border-radius: 22px; padding: 0.9rem; text-align: center; color: #fff;
    }
    .call-overlay strong { display: block; font-size: 0.95rem; }
    .call-overlay span { display: block; font-size: 0.76rem; color: #d4d4d8; margin-bottom: 0.65rem; }
    .call-controls { display: flex; justify-content: center; gap: 0.75rem; }
    .call-controls button {
      width: 38px; height: 38px; border-radius: 50%; border: 0;
      background: rgba(255,255,255,0.18); color: #fff; display: grid; place-items: center; cursor: pointer;
    }
    .call-controls .end-btn { background: var(--emergency); }

    .voice-memo {
      position: absolute; left: 0; top: 38%;
      background: #ffffff; border: 1px solid var(--border); border-radius: 18px;
      padding: 0.55rem 0.85rem; display: flex; align-items: center; gap: 0.5rem;
      box-shadow: var(--shadow-card);
    }
    .voice-memo img { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; object-position: top; }
    .play-btn { width: 26px; height: 26px; border-radius: 50%; border: 0; background: var(--ink); color: #fff; display: grid; place-items: center; font-size: 0.75rem; cursor: pointer; }
    .wave { display: flex; align-items: center; gap: 2px; height: 20px; }
    .wave span { width: 2.5px; border-radius: 2px; background: var(--ink); height: 8px; }
    .wave span:nth-child(odd) { height: 15px; background: var(--pink-hover); }
    .voice-memo small { font-size: 0.72rem; color: var(--ink-3); font-variant-numeric: tabular-nums; }

    .float-doc-card {
      position: absolute; right: 0; bottom: 18px; width: 210px;
      background: #ffffff; border: 1px solid var(--border); border-radius: 20px;
      padding: 0.9rem; box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 0.75rem;
    }
    .fdc-top { display: flex; align-items: center; gap: 0.65rem; }
    .fdc-top img { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; object-position: top; }
    .fdc-top strong { display: block; font-size: 0.88rem; }
    .fdc-top span { display: block; font-size: 0.74rem; color: var(--ink-2); }
    .fdc-top small { font-size: 0.7rem; color: var(--ink-3); }

    @media (max-width: 991.98px) {
      .consult-hero { grid-template-columns: 1fr; }
    }
    @media (max-width: 575.98px) {
      .wrap { padding: 0 1rem; }
      .voice-memo, .float-doc-card { position: static; margin-top: 1rem; }
      .ch-visual { flex-direction: column; align-items: center; }
    }
  `,
})
export class CarelyConsultPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly toast = inject(ToastService);

  protected readonly muted = signal(false);
  protected readonly camOff = signal(false);
  protected readonly playing = signal(false);

  protected startConsult(): void {
    if (!this.auth.isSignedIn()) {
      this.router.navigate(['/register']);
      return;
    }
    this.router.navigate(['/patient/book']);
  }
}
