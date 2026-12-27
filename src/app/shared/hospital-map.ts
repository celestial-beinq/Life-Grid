import {
  Component, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, effect, inject, input, output, signal, viewChild,
} from '@angular/core';
import type * as Leaflet from 'leaflet';
import { Hospital } from '../core/models';

type Tone = 'ok' | 'low' | 'none';

const CITY_CENTRES: Record<string, [number, number]> = {
  Lagos: [6.5244, 3.3792],
  Abuja: [9.0765, 7.3986],
  'Port Harcourt': [4.8156, 7.0498],
  Ogun: [7.0, 3.35],
};
/** Ogun is a whole state, so its empty map starts further out than a city's. */
const EMPTY_ZOOM: Record<string, number> = { Ogun: 9 };

function toneOf(h: Hospital): Tone {
  if (!h.is_intake_active || h.beds_available === 0) return 'none';
  return h.beds_available <= 4 ? 'low' : 'ok';
}

function bedLabel(h: Hospital): string {
  if (!h.is_intake_active) return 'Paused';
  if (h.beds_available === 0) return 'Full';
  return `${h.beds_available} beds`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Live, interactive hospital map (Leaflet + OpenStreetMap tiles, softened to match the UI).
 * Markers show free beds and are coloured by intake status. Leaflet is loaded
 * in the browser only, so the prerendered page stays SSR-safe.
 */
@Component({
  selector: 'app-hospital-map',
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="lgm">
      <div #mapEl class="lgm-canvas" role="application" [attr.aria-label]="'Map of hospitals in ' + city()"></div>

      @if (!ready()) {
        <div class="lgm-loading" aria-hidden="true"><span class="spinner-border spinner-border-sm"></span> Loading map…</div>
      }

      <div class="lgm-legend" aria-hidden="true">
        <span><i class="lgm-dot lgm-dot-ok"></i>Beds free</span>
        <span><i class="lgm-dot lgm-dot-low"></i>Few left</span>
        <span><i class="lgm-dot lgm-dot-none"></i>Paused or full</span>
      </div>

      <div class="lgm-tools">
        <button type="button" class="lgm-tool" (click)="fitAll()" title="Show all hospitals" aria-label="Show all hospitals">
          <i class="bi bi-arrows-fullscreen" aria-hidden="true"></i>
        </button>
        <button type="button" class="lgm-tool" [class.on]="locating()" (click)="locate()" title="Near me" aria-label="Show my location">
          <i class="bi bi-crosshair" aria-hidden="true"></i>
        </button>
      </div>

      @if (geoError()) {
        <p class="lgm-toast" role="status">{{ geoError() }}</p>
      }
    </div>
  `,
  styles: `
    app-hospital-map { display: block; height: 100%; }
    .lgm { position: relative; height: 100%; min-height: 360px; border-radius: var(--lgm-radius, 12px); border: var(--lgm-border, 1px solid var(--border)); overflow: hidden; background: var(--wash); isolation: isolate; }
    .lgm-canvas { position: absolute; inset: 0; z-index: 0; font-family: var(--font-ui); }
    .lgm-loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink-2); font-size: .9rem; gap: .5rem; z-index: 1; }

    .lgm-legend {
      position: absolute; left: 14px; bottom: 14px; z-index: 500; display: flex; gap: .85rem; padding: .5rem .85rem;
      background: #fff; border: 1px solid var(--border); border-radius: 6px; font-size: .78rem; color: var(--ink-2); box-shadow: 0 4px 14px rgba(20,20,22,.08);
    }
    .lgm-legend span { display: inline-flex; align-items: center; gap: .4rem; white-space: nowrap; }
    .lgm-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
    .lgm-dot-ok { background: var(--teal); }
    .lgm-dot-low { background: var(--amber); }
    .lgm-dot-none { background: var(--muted-dot); }

    .lgm-tools { position: absolute; right: 14px; top: 14px; z-index: 500; display: flex; flex-direction: column; gap: .5rem; }
    .lgm-tool {
      width: 42px; height: 42px; border-radius: 6px; border: 1px solid var(--border); background: #fff; color: var(--ink);
      display: grid; place-items: center; box-shadow: 0 4px 14px rgba(20,20,22,.08); font-size: 1rem;
    }
    .lgm-tool:hover { border-color: var(--teal); color: var(--teal); }
    .lgm-tool.on { background: var(--navy); border-color: var(--navy); color: #fff; }
    .lgm-toast { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); z-index: 600; margin: 0; background: var(--ink); color: #fff; font-size: .82rem; padding: .45rem .9rem; border-radius: 6px; white-space: nowrap; }


    /* Zoom control restyle */
    .lgm .leaflet-control-zoom { border: 0 !important; box-shadow: 0 4px 14px rgba(20,20,22,.08) !important; border-radius: 6px !important; overflow: hidden; margin: 0 14px 64px 0 !important; }
    .lgm .leaflet-control-zoom a { width: 42px !important; height: 42px !important; line-height: 42px !important; color: var(--ink) !important; border-color: var(--border) !important; font-size: 18px !important; }
    .lgm .leaflet-control-attribution { font-size: 10px; background: rgba(255,255,255,.85); border-top-left-radius: 8px; }

    /* Markers */
    .lgm-pin { background: none; border: 0; }
    .lgm-pin-body {
      position: absolute; left: 0; bottom: 0; transform: translate(-50%, 0); display: inline-flex; align-items: center; gap: .35rem;
      padding: .42rem .75rem .42rem .45rem; border-radius: 8px; background: var(--teal); color: #fff; white-space: nowrap;
      font: 600 13.5px/1 var(--font-ui); box-shadow: 0 6px 18px rgba(14,26,58,.32); border: 2px solid #fff; cursor: pointer;
      transition: transform 160ms ease, background-color 160ms ease;
    }
    .lgm-pin-body::after { content: ''; position: absolute; left: 50%; bottom: -8px; transform: translateX(-50%); border: 7px solid transparent; border-top-color: #fff; border-bottom: 0; }
    .lgm-pin-ico { width: 22px; height: 22px; border-radius: 50%; background: #fff; color: var(--ink); display: grid; place-items: center; font-size: 12px; }
    .lgm-pin.tone-low .lgm-pin-body { background: var(--amber); }
    .lgm-pin.tone-low .lgm-pin-ico { color: var(--amber); }
    .lgm-pin.tone-none .lgm-pin-body { background: #7b8b88; }
    .lgm-pin.tone-none .lgm-pin-ico { color: #7b8b88; }
    .lgm-pin.selected .lgm-pin-body { background: var(--navy); color: #fff; transform: translate(-50%, -4px) scale(1.12); }
    .lgm-pin.selected .lgm-pin-ico { background: #fff; color: var(--ink); }
    .lgm-pin:hover .lgm-pin-body { transform: translate(-50%, -2px); }
    .lgm-pin.selected:hover .lgm-pin-body { transform: translate(-50%, -4px) scale(1.12); }

    .lgm-me { width: 16px; height: 16px; border-radius: 50%; background: #2563eb; border: 3px solid #fff; box-shadow: 0 0 0 6px rgba(37,99,235,.22); }

    /* Popup */
    .lgm .leaflet-popup-content-wrapper { border-radius: 12px; padding: 0; box-shadow: 0 18px 40px rgba(20,20,22,.18); }
    .lgm .leaflet-popup-content { margin: 0; width: 260px !important; font-family: var(--font-ui); }
    .lgm .leaflet-popup-tip { box-shadow: none; }
    .lgm .leaflet-container a.leaflet-popup-close-button { top: 8px; right: 8px; color: var(--ink-3); }
    .lgm-pop { padding: 1rem 1.1rem 1.05rem; }
    .lgm-pop h4 { font: 700 1rem/1.25 var(--font-ui); margin: 0 1.25rem .3rem 0; color: var(--ink); letter-spacing: 0; }
    .lgm-pop p { margin: 0 0 .65rem; color: var(--ink-2); font-size: .82rem; line-height: 1.45; }
    .lgm-pop-badge { display: inline-block; font-size: .72rem; font-weight: 500; padding: .18rem .55rem; border-radius: 6px; margin-bottom: .55rem; }
    .lgm-pop-badge.tone-ok { background: var(--teal-tint); color: var(--teal-hover); }
    .lgm-pop-badge.tone-low { background: var(--amber-tint); color: var(--amber); }
    .lgm-pop-badge.tone-none { background: var(--wash-2); color: var(--ink-2); }
    .lgm-pop-actions { display: flex; gap: .5rem; }
    .lgm-pop-actions button, .lgm-pop-actions a {
      flex: 1; height: 38px; border-radius: 6px; font: 600 .82rem var(--font-ui); display: inline-flex; align-items: center; justify-content: center; gap: .35rem; text-decoration: none;
    }
    .lgm-pop-actions button { border: 0; background: var(--blue); color: #fff; }
    .lgm-pop-actions a { border: 1px solid var(--border-strong); color: var(--ink) !important; background: #fff; }
    @media (max-width: 575.98px) { .lgm-legend { left: 10px; right: 10px; bottom: 10px; justify-content: center; font-size: .72rem; } }
  `,
})
export class HospitalMapComponent {
  readonly hospitals = input.required<Hospital[]>();
  readonly city = input.required<string>();
  readonly selectedId = input<string | null>(null);
  readonly selectHospital = output<string>();
  readonly bookHospital = output<string>();

  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('mapEl');
  protected readonly ready = signal(false);
  protected readonly locating = signal(false);
  protected readonly geoError = signal<string | null>(null);

  private L?: typeof Leaflet;
  private map?: Leaflet.Map;
  private layer?: Leaflet.LayerGroup;
  private markers = new Map<string, Leaflet.Marker>();
  private me?: Leaflet.Marker;
  private lastCity = '';
  private userMoved = false;

  constructor() {
    let ro: ResizeObserver | undefined;
    let destroyed = false;
    // Register cleanup synchronously: the view may be gone before the async import resolves.
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      ro?.disconnect();
      this.map?.remove();
    });

    afterNextRender(async () => {
      const mod = await import('leaflet');
      if (destroyed) return;
      const L = ((mod as unknown as { default?: typeof Leaflet }).default ?? mod) as typeof Leaflet;
      this.L = L;
      const map = L.map(this.mapEl().nativeElement, { zoomControl: false, scrollWheelZoom: false, attributionControl: true });
      L.control.zoom({ position: 'bottomright' }).addTo(map);
      // Full-colour OpenStreetMap tiles (no key needed), shown unfiltered so roads and labels read clearly.
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      // Wheel zoom only after the user clicks into the map, so page scrolling isn't hijacked.
      map.on('click', () => map.scrollWheelZoom.enable());
      map.on('mouseout', () => map.scrollWheelZoom.disable());
      this.layer = L.layerGroup().addTo(map);
      this.map = map;
      this.ready.set(true);

      map.on('dragstart', () => (this.userMoved = true));
      ro = new ResizeObserver(() => {
        map.invalidateSize();
        if (!this.userMoved) this.fitAll(false);
      });
      ro.observe(this.mapEl().nativeElement);
    });

    // Redraw markers when the hospital list (or city) changes.
    effect(() => {
      const list = this.hospitals();
      const city = this.city();
      if (!this.ready()) return;
      this.drawMarkers(list);
      if (city !== this.lastCity) {
        this.lastCity = city;
        this.userMoved = false;
        this.fitAll(false);
      }
    });

    // Focus the selected hospital.
    effect(() => {
      const id = this.selectedId();
      this.hospitals();
      if (!this.ready() || !this.map) return;
      for (const [hid, m] of this.markers) {
        m.getElement()?.classList.toggle('selected', hid === id);
        m.setZIndexOffset(hid === id ? 1000 : 0);
      }
      const m = id ? this.markers.get(id) : undefined;
      if (m) {
        this.userMoved = true;
        this.map.flyTo(m.getLatLng(), Math.max(this.map.getZoom(), 14), { duration: 0.6 });
        m.openPopup();
      }
    });
  }

  protected fitAll(animate = true): void {
    const L = this.L;
    const map = this.map;
    if (!L || !map) return;
    const pts = this.hospitals().map((h) => L.latLng(h.latitude, h.longitude));
    if (this.me) pts.push(this.me.getLatLng());
    if (pts.length === 0) {
      map.setView(CITY_CENTRES[this.city()] ?? [6.5244, 3.3792], EMPTY_ZOOM[this.city()] ?? 11, { animate });
    } else if (pts.length === 1) {
      map.setView(pts[0], 14, { animate });
    } else {
      map.fitBounds(L.latLngBounds(pts), { padding: [70, 70], maxZoom: 14, animate });
    }
  }

  protected locate(): void {
    if (!this.L || !this.map || !('geolocation' in navigator)) return;
    this.locating.set(true);
    this.geoError.set(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const L = this.L!;
        const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
        this.me?.remove();
        this.me = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="lgm-me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), interactive: false, keyboard: false }).addTo(this.map!);
        this.fitAll();
        this.locating.set(false);
      },
      () => {
        this.locating.set(false);
        this.geoError.set('Allow location access to see hospitals near you.');
        setTimeout(() => this.geoError.set(null), 3500);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  private drawMarkers(list: Hospital[]): void {
    const L = this.L!;
    this.layer!.clearLayers();
    this.markers.clear();
    for (const h of list) {
      const tone = toneOf(h);
      const icon = L.divIcon({
        className: `lgm-pin tone-${tone}`,
        html: `<span class="lgm-pin-body"><span class="lgm-pin-ico"><i class="bi bi-hospital"></i></span>${esc(bedLabel(h))}</span>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        popupAnchor: [0, -38],
      });
      const marker = L.marker([h.latitude, h.longitude], { icon, title: h.name, riseOnHover: true, keyboard: true });
      const directions = `https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`;
      marker.bindPopup(
        `<div class="lgm-pop">
           <span class="lgm-pop-badge tone-${tone}">${esc(bedLabel(h) === 'Paused' ? 'Emergency intake paused' : bedLabel(h) + (h.beds_available ? ' free' : ''))}</span>
           <h4>${esc(h.name)}</h4>
           <p>${esc(h.address)}, ${esc(h.city)}<br>${esc(h.emergency_phone)}</p>
           <div class="lgm-pop-actions">
             <button type="button" data-book="${esc(h.id)}">Book here</button>
             <a href="${directions}" target="_blank" rel="noopener">Directions</a>
           </div>
         </div>`,
        { closeButton: true, autoPanPadding: [40, 40] },
      );
      marker.on('click', () => this.selectHospital.emit(h.id));
      marker.on('popupopen', (e: Leaflet.PopupEvent) => {
        e.popup.getElement()?.querySelector<HTMLButtonElement>('[data-book]')?.addEventListener('click', () => this.bookHospital.emit(h.id), { once: true });
      });
      marker.addTo(this.layer!);
      this.markers.set(h.id, marker);
    }
  }
}
