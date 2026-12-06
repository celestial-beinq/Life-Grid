import { Component, computed, input, output } from '@angular/core';
import { Hospital } from '../core/models';

/** Crisp vector city map showing live hospital locations for Lagos, Abuja, or Port Harcourt. */
@Component({
  selector: 'app-hospital-map',
  template: `
    <div class="map-shell">
      <div class="map-top">
        <span class="map-city">
          <i class="bi bi-compass" aria-hidden="true"></i>
          {{ city() }} Live Hospital Map
        </span>
        <span class="map-legend">
          <span><i class="dot-on" aria-hidden="true"></i> Intake Open</span>
          <span><i class="dot-off" aria-hidden="true"></i> Paused</span>
        </span>
      </div>

      <svg class="map-svg" viewBox="0 0 600 440" role="img" [attr.aria-label]="city() + ' hospital locations map'">
        <!-- Soft cream/ivory terrain -->
        <rect width="600" height="440" fill="#F5F4EE" />

        <!-- Parks / Green areas -->
        <path d="M24 30 C110 20, 145 75, 110 130 C70 165, 18 140, 24 30Z" fill="#DFECE2" />
        <path d="M430 270 C505 245, 575 290, 560 365 C530 410, 445 395, 430 270Z" fill="#DFECE2" />

        <!-- Water / Lagoon / River accent -->
        <path
          d="M0 360 Q140 325 270 370 T600 340 L600 440 L0 440 Z"
          fill="#DDEBF7"
        />

        <!-- Arterial Roads -->
        <g stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" fill="none">
          <path d="M-20 120 Q180 155 340 110 T620 145" />
          <path d="M-20 245 Q210 220 390 265 T620 230" />
          <path d="M160 -10 Q185 170 150 450" />
          <path d="M355 -10 Q320 200 375 450" />
          <path d="M485 -10 Q465 180 510 450" />
        </g>

        <!-- Secondary street grid -->
        <g stroke="#E7E5DC" stroke-width="3" fill="none">
          <line x1="0" y1="65" x2="600" y2="85" />
          <line x1="0" y1="185" x2="600" y2="195" />
          <line x1="0" y1="305" x2="600" y2="295" />
          <line x1="80" y1="0" x2="95" y2="440" />
          <line x1="255" y1="0" x2="265" y2="440" />
          <line x1="425" y1="0" x2="415" y2="440" />
        </g>

        <!-- Watermark district label -->
        <text x="26" y="418" fill="#8B99A8" font-size="13" font-weight="600" letter-spacing="1.4">
          {{ city().toUpperCase() }} METROPOLITAN CARE GRID
        </text>

        <!-- Hospital Pins -->
        @for (p of pins(); track p.hospital.id) {
          <g
            class="pin-group"
            [class.selected]="p.hospital.id === selectedId()"
            [attr.transform]="'translate(' + p.x + ',' + p.y + ')'"
            (click)="selectHospital.emit(p.hospital.id)"
            tabindex="0"
            role="button"
            [attr.aria-label]="p.hospital.name + ', ' + p.hospital.beds_available + ' beds free'"
            (keydown.enter)="selectHospital.emit(p.hospital.id)"
          >
            @if (p.hospital.id === selectedId()) {
              <circle r="24" fill="#F69DFF" opacity="0.38" />
            }
            <circle
              r="14"
              [attr.fill]="p.hospital.id === selectedId() ? '#F69DFF' : (p.hospital.is_intake_active ? '#141416' : '#71717A')"
              stroke="#FFFFFF"
              stroke-width="3"
            />
            <text
              y="4"
              text-anchor="middle"
              [attr.fill]="p.hospital.id === selectedId() ? '#141416' : '#FFFFFF'"
              font-size="11"
              font-weight="700"
            >
              H
            </text>
          </g>
        }
      </svg>

      @if (activeHospital(); as h) {
        <div class="map-popup">
          <div>
            <strong>{{ h.name }}</strong>
            <span>{{ h.address }}</span>
          </div>
          <div class="popup-right">
            <span class="popup-beds" [class.paused]="!h.is_intake_active">
              {{ h.is_intake_active ? h.beds_available + ' beds free' : 'Paused' }}
            </span>
            <button type="button" class="pill pill-dark btn-xs" (click)="bookHospital.emit(h.id)">
              Book
            </button>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .map-shell {
      position: relative;
      border-radius: 22px;
      border: 1px solid var(--border);
      background: #f5f4ee;
      overflow: hidden;
      height: 100%;
      min-height: 410px;
      display: flex;
      flex-direction: column;
    }
    .map-top {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      z-index: 2;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.45rem;
      pointer-events: none;
    }
    .map-city, .map-legend {
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 0.35rem 0.85rem;
      font-size: 0.78rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      box-shadow: 0 4px 12px rgba(20, 20, 22, 0.06);
    }
    .map-legend span { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 500; color: var(--ink-2); }
    .dot-on, .dot-off { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
    .dot-on { background: var(--ink); }
    .dot-off { background: var(--ink-3); }
    .map-svg {
      width: 100%;
      flex: 1;
      display: block;
      min-height: 360px;
    }
    .pin-group { cursor: pointer; outline: none; transition: transform 140ms ease; }
    .pin-group:hover { filter: drop-shadow(0 4px 8px rgba(20, 20, 22, 0.25)); }
    .map-popup {
      position: absolute;
      bottom: 12px;
      left: 12px;
      right: 12px;
      background: rgba(255, 255, 255, 0.96);
      border: 1px solid var(--border-strong);
      border-radius: 16px;
      padding: 0.85rem 1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem 1rem;
      box-shadow: 0 12px 28px rgba(20, 20, 22, 0.12);
    }
    .map-popup strong { display: block; font-size: 0.92rem; color: var(--ink); }
    .map-popup span { font-size: 0.8rem; color: var(--ink-2); }
    .popup-right { display: flex; align-items: center; gap: 0.65rem; flex: none; }
    .popup-beds {
      font-size: 0.76rem;
      font-weight: 600;
      padding: 0.25rem 0.6rem;
      border-radius: 999px;
      background: #e6f6ef;
      color: var(--teal);
      white-space: nowrap;
    }
    .popup-beds.paused { background: var(--emergency-tint); color: var(--emergency); }
    .btn-xs { height: 34px; padding: 0 0.95rem; font-size: 0.82rem; }
  `,
})
export class HospitalMapComponent {
  readonly hospitals = input.required<Hospital[]>();
  readonly city = input.required<string>();
  readonly selectedId = input<string | null>(null);

  readonly selectHospital = output<string>();
  readonly bookHospital = output<string>();

  protected readonly pins = computed(() => {
    const list = this.hospitals();
    if (!list.length) return [];
    const lats = list.map((h) => h.latitude);
    const lngs = list.map((h) => h.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.02, maxLat - minLat);
    const lngSpan = Math.max(0.02, maxLng - minLng);

    return list.map((h, idx) => {
      const nx = (h.longitude - minLng) / lngSpan;
      const ny = 1 - (h.latitude - minLat) / latSpan;
      const x = Math.round(95 + nx * 410 + (idx % 2 === 0 ? 0 : 8));
      const y = Math.round(85 + ny * 215);
      return { hospital: h, x, y };
    });
  });

  protected readonly activeHospital = computed(() => {
    const list = this.hospitals();
    if (!list.length) return null;
    return list.find((h) => h.id === this.selectedId()) ?? list[0];
  });
}
