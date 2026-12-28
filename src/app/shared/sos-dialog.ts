import { Component, ElementRef, PLATFORM_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { DuplicateSosError, EmergencyService } from '../core/services/emergency.service';
import { HospitalService, onlyLga, takesEmergencies } from '../core/services/hospital.service';
import { DbService } from '../core/services/db.service';
import { LocationService } from '../core/services/location.service';
import { EmergencyRequest, Severity, TRIAGE_CATEGORIES } from '../core/models';
import { cityOfLga, lgaGroups } from '../core/lga';
import { SosService } from './sos';

type Geo = 'idle' | 'locating' | 'found' | 'failed' | 'approx';

/**
 * Public Emergency SOS form (no account). Follows the SOS flow:
 * 1 raise the alert, 2 basic details (name optional, phone, location, type,
 * a short description), 3 submit → a reference number, 4 the nearest
 * emergency team with free beds (the caller's own local government first) is alerted on its triage desk, 5 they call
 * the caller back. Mounted once in the app root; opened by SosService.
 */
@Component({
  selector: 'app-sos-dialog',
  template: `
    @if (sos.isOpen()) {
      <div class="lg-scrim sos-scrim" (click)="sos.close()">
        <div class="sos" role="dialog" aria-modal="true" aria-labelledby="sos-h" aria-describedby="sos-sub"
             (click)="$event.stopPropagation()" (keydown)="trap($event)">
          <header class="sos-head">
            <span class="sos-ico" aria-hidden="true"><i class="bi bi-broadcast"></i></span>
            <div class="sos-titles">
              <h2 id="sos-h">Emergency SOS</h2>
              <p id="sos-sub">No account needed. Your alert goes straight to an emergency team near you with free beds.</p>
            </div>
            <button type="button" class="sos-x" aria-label="Close" (click)="sos.close()"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
          </header>

          @if (sent(); as r) {
            <div class="sos-body sos-done" aria-live="polite">
              <span class="done-ico" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
              <h3>Alert sent to {{ hospitalName(r.hospital_id) }}</h3>
              <p class="done-ref">Reference <b class="mono">{{ r.reference }}</b></p>
              <p class="done-note">Their emergency team has it on the triage desk now and will call you on <b class="tabular">{{ phone().trim() }}</b>. Keep your phone close.</p>
              <div class="done-qr">
                <span class="qr-box">
                  @if (qr()) { <img [src]="qr()" width="104" height="104" [alt]="'QR code to track alert ' + r.reference" /> }
                </span>
                <span class="qr-txt">
                  <b>Scan to follow this alert</b>
                  <span>A relative can scan this to see when the team responds, from any phone.</span>
                </span>
              </div>
              <ol class="done-steps">
                <li class="ok"><i class="bi bi-check-circle-fill" aria-hidden="true"></i> Emergency raised</li>
                <li class="ok"><i class="bi bi-check-circle-fill" aria-hidden="true"></i> Details and location shared</li>
                <li class="ok"><i class="bi bi-check-circle-fill" aria-hidden="true"></i> Reference {{ r.reference }} created</li>
                <li class="ok"><i class="bi bi-check-circle-fill" aria-hidden="true"></i> Emergency department notified</li>
                <li class="now"><span class="now-dot" aria-hidden="true"></span> Waiting for the team to respond</li>
              </ol>
            </div>
            <footer class="sos-foot">
              <button type="button" class="btn btn-quiet" (click)="sos.close()">Close</button>
              <button type="button" class="btn btn-primary" (click)="track(r)">Track this alert <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
            </footer>
          } @else {
            <div class="prog">
              <p class="prog-t">
                <span class="prog-k">Step {{ step() }} of 3</span>
                <b>{{ steps[step() - 1].title }}</b>
                @if (step() > 1) {
                  <button type="button" class="prog-back" (click)="back()"><i class="bi bi-arrow-left" aria-hidden="true"></i> Back</button>
                }
              </p>
              <div class="prog-bar" role="progressbar" aria-label="SOS progress" aria-valuemin="1" aria-valuemax="3" [attr.aria-valuenow]="step()">
                @for (st of steps; track st.n) { <span [class.on]="st.n <= step()"></span> }
              </div>
            </div>

            <form class="sos-body" novalidate (submit)="$event.preventDefault(); primary()">
              @switch (step()) {
                @case (1) {
                  <div class="sos-112">
                    <span class="t112-ico" aria-hidden="true"><i class="bi bi-telephone-fill"></i></span>
                    @if (target()?.hospital; as th) {
                      <span class="t112-txt"><b>Not breathing, unconscious or bleeding heavily?</b> Call {{ th.name }}’s emergency line now, then send this.</span>
                      <a [href]="'tel:' + th.emergency_phone" class="t112-call" [attr.aria-label]="'Call ' + th.name + ' emergency line, ' + th.emergency_phone">
                        <i class="bi bi-telephone-fill" aria-hidden="true"></i> <span class="mono">{{ th.emergency_phone }}</span>
                      </a>
                    } @else {
                      <span class="t112-txt"><b>Not breathing, unconscious or bleeding heavily?</b> Call 112 first, then send this.</span>
                      <a href="tel:112" class="t112-call">Call <span class="mono">112</span></a>
                    }
                  </div>

                  <fieldset class="field">
                    <legend class="lbl" tabindex="-1">What kind of emergency is it?</legend>
                    <div class="cards cards-2" role="radiogroup" aria-label="Type of emergency">
                      @for (c of categories; track c.id) {
                        <button type="button" role="radio" class="card-opt sm" [attr.aria-checked]="category() === c.id" (click)="category.set(c.id)">
                          <span class="co-ico" aria-hidden="true"><i [class]="'bi ' + catIcon[c.id]"></i></span>
                          <span class="co-txt"><b>{{ c.label }}</b><span>{{ c.hint }}</span></span>
                          <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                        </button>
                      }
                    </div>
                    @if (show('category') && !category()) { <p class="err">Choose the closest match.</p> }
                  </fieldset>

                  <fieldset class="field">
                    <legend class="lbl">How serious is it?</legend>
                    <div class="cards-row" role="radiogroup" aria-label="How serious is it">
                      @for (sv of severities; track sv.id) {
                        <button type="button" role="radio" [class]="'card-opt sev-' + sv.id" [attr.aria-checked]="severity() === sv.id" (click)="severity.set(sv.id)">
                          <span class="co-ico" aria-hidden="true"><i [class]="'bi ' + sv.icon"></i></span>
                          <span class="co-txt"><b>{{ sv.label }}</b><span>{{ sv.hint }}</span></span>
                          <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                        </button>
                      }
                    </div>
                    @if (show('severity') && !severity()) { <p class="err">Choose how serious it is.</p> }
                  </fieldset>

                  <div class="field">
                    <label for="sos-desc" class="lbl">Briefly, what happened?</label>
                    <textarea id="sos-desc" class="form-control" rows="2" maxlength="500"
                              placeholder="e.g. My father collapsed and is breathing fast"
                              [value]="symptoms()" (input)="symptoms.set(val($event))" (blur)="touch('symptoms')"
                              [class.is-invalid]="show('symptoms') && !descOk()" aria-describedby="sos-desc-err"></textarea>
                    @if (show('symptoms') && !descOk()) { <p class="err" id="sos-desc-err">A few words help the team prepare (at least 10 characters).</p> }
                  </div>
                }

                @case (2) {
                  <fieldset class="field">
                    <legend class="lbl" tabindex="-1">Where should the team come?</legend>
                    <div class="cards" role="radiogroup" aria-label="Your location">
                      <button type="button" role="radio" class="card-opt" [attr.aria-checked]="geo() === 'found' || geo() === 'locating'" (click)="locate()">
                        <span class="co-ico" aria-hidden="true">
                          @if (geo() === 'locating') { <span class="spin"></span> } @else { <i class="bi bi-crosshair"></i> }
                        </span>
                        <span class="co-txt">
                          <b>My current location</b>
                          <span>
                            @switch (geo()) {
                              @case ('locating') { Finding you… }
                              @case ('found') { Found @if (accuracy()) { <span class="mono">within {{ accuracy() }} m</span> } }
                              @case ('failed') { Location is off on this device. Pick your city instead. }
                              @default { Most accurate. Uses your phone’s GPS. }
                            }
                          </span>
                        </span>
                        <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                      </button>
                    </div>
                    <div class="cards cards-3 mt-2" role="radiogroup" aria-label="Or choose your city">
                      @for (o of loc.options; track o.city) {
                        <button type="button" role="radio" class="card-opt sm city-opt" [attr.aria-checked]="geo() === 'approx' && loc.city() === o.city" (click)="useCity(o.city)">
                          <span class="co-txt"><b>{{ o.city }}</b><span>{{ o.state }}</span></span>
                          <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                        </button>
                      }
                    </div>
                  </fieldset>

                  <div class="field">
                    <label for="sos-lga" class="lbl">Your local government <span class="opt">optional</span></label>
                    <select id="sos-lga" class="form-select" (change)="pickLga(val($event))" aria-describedby="sos-lga-note">
                      <option value="" [selected]="!lga()">Not sure</option>
                      @for (g of lgaOptions(); track g.city) {
                        <optgroup [label]="g.city">
                          @for (l of g.lgas; track l) { <option [value]="l" [selected]="lga() === l">{{ l }}</option> }
                        </optgroup>
                      }
                    </select>
                    <p class="note" id="sos-lga-note" aria-live="polite">
                      @if (lga() && !lgaHasHospital()) { No hospital in {{ lga() }} can take an emergency right now, so your alert goes to another one nearby. }
                      @else if (lga()) { Showing hospitals in {{ lga() }} only. }
                      @else { Choose it to see only the hospitals there. }
                    </p>
                  </div>

                  <div class="field">
                    <label for="sos-landmark" class="lbl">Nearest landmark or street <span class="opt">optional</span></label>
                    <input id="sos-landmark" class="form-control" maxlength="130" placeholder="e.g. opposite Shoprite, Lekki Phase 1"
                           [value]="landmark()" (input)="landmark.set(val($event))" />
                  </div>

                  <fieldset class="field">
                    <legend class="lbl">Your alert goes to</legend>
                    @if (choices().length) {
                      <div class="cards" role="radiogroup" aria-label="Hospital">
                        @for (o of (picking() ? choices() : choices().slice(0, 1)); track o.hospital.id) {
                          <button type="button" role="radio" class="card-opt" [attr.aria-checked]="isTarget(o.hospital.id)"
                                  (click)="hospitalId.set(o.hospital.id); picking.set(false)">
                            <span class="co-ico" aria-hidden="true"><i class="bi bi-hospital"></i></span>
                            <span class="co-txt">
                              <b>{{ o.hospital.name }}</b>
                              <span>{{ o.hospital.lga ?? o.hospital.city }}, <span class="beds">{{ o.hospital.beds_available }} beds free</span></span>
                            </span>
                            <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                          </button>
                        }
                      </div>
                      @if (choices().length > 1) {
                        <button type="button" class="more" [attr.aria-expanded]="picking()" (click)="picking.set(!picking())">
                          {{ picking() ? 'Show fewer' : 'Choose another hospital (' + (choices().length - 1) + ' more)' }}
                        </button>
                      }
                    } @else {
                      <div class="none"><i class="bi bi-exclamation-circle" aria-hidden="true"></i> No hospital near you is taking emergencies right now. Call 112.</div>
                    }
                  </fieldset>
                }

                @case (3) {
                  <fieldset class="field">
                    <legend class="lbl" tabindex="-1">Who needs help?</legend>
                    <div class="cards" role="radiogroup" aria-label="Who needs help">
                      <button type="button" role="radio" class="card-opt" [attr.aria-checked]="!onBehalf()" (click)="onBehalf.set(false)">
                        <span class="co-ico" aria-hidden="true"><i class="bi bi-person"></i></span>
                        <span class="co-txt"><b>Me</b><span>The team calls this phone about my emergency</span></span>
                        <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                      </button>
                      <button type="button" role="radio" class="card-opt" [attr.aria-checked]="onBehalf()" (click)="onBehalf.set(true)">
                        <span class="co-ico" aria-hidden="true"><i class="bi bi-people"></i></span>
                        <span class="co-txt"><b>Someone else</b><span>I’m with them and can answer for them</span></span>
                        <span class="co-tick" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                      </button>
                    </div>
                  </fieldset>

                  <div class="sos-grid field">
                    <div>
                      <label for="sos-phone" class="lbl">Phone number</label>
                      <input id="sos-phone" class="form-control" type="tel" inputmode="tel" autocomplete="tel" maxlength="16"
                             placeholder="0803 123 4567"
                             [value]="phone()" (input)="phone.set(val($event))" (blur)="touch('phone')"
                             [class.is-invalid]="show('phone') && !phoneOk()" aria-describedby="sos-phone-err" aria-required="true" />
                      @if (show('phone') && !phoneOk()) { <p class="err" id="sos-phone-err">Enter a number they can call back, like 0803 123 4567.</p> }
                    </div>
                    <div>
                      <label for="sos-name" class="lbl">Your name <span class="opt">optional</span></label>
                      <input id="sos-name" class="form-control" autocomplete="name" maxlength="60" [value]="name()" (input)="name.set(val($event))" />
                    </div>
                  </div>
                }
              }

              @if (error(); as e) { <p class="sos-error" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i> {{ e }}</p> }
            </form>
            <footer class="sos-foot">
              @if (step() < 3) {
                <button type="button" class="btn btn-go" (click)="next()">Continue <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
              } @else {
                <button type="button" class="btn btn-go btn-send" [disabled]="sending()" (click)="send()">
                  <i class="bi bi-broadcast" aria-hidden="true"></i> {{ sending() ? 'Sending…' : 'Send SOS alert' }}
                </button>
              }
            </footer>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .sos-scrim { z-index: 1080; align-items: center; overflow-y: auto; }
    .sos {
      width: 100%; max-width: 600px; max-height: calc(100dvh - 2rem); display: flex; flex-direction: column;
      background: var(--paper); border-radius: 10px; box-shadow: var(--shadow-pop); overflow: hidden;
      animation: rise-in var(--dur) var(--ease);
    }

    /* Header: white, quiet, with the dotted brand pattern behind the icon. */
    .sos-head {
      display: flex; align-items: flex-start; gap: 0.85rem; padding: 1.1rem 1.25rem 1rem;
      background: var(--dots), var(--paper); border-bottom: 1px solid var(--line);
    }
    .sos-ico {
      flex: none; width: 38px; height: 38px; border-radius: 7px; display: grid; place-items: center; font-size: 1.1rem;
      background: var(--alert-tint); color: var(--alert); position: relative;
    }
    .sos-ico::after { content: ''; position: absolute; inset: -3px; border-radius: 9px; border: 1.5px solid var(--alert); opacity: 0; animation: sos-ring 2s ease-out infinite; }
    @keyframes sos-ring { from { opacity: .5; transform: scale(.92); } to { opacity: 0; transform: scale(1.2); } }
    .sos-titles { flex: 1; min-width: 0; }
    .sos-titles h2 { font-size: 1.2rem; font-weight: 500; letter-spacing: -0.02em; margin: 0.05rem 0 0.2rem; color: var(--ink); }
    .sos-titles p { margin: 0; font-size: var(--text-meta); color: var(--ink-3); max-width: 46ch; }
    .sos-x {
      flex: none; width: 34px; height: 34px; display: grid; place-items: center;
      border: 1px solid var(--line); border-radius: 6px; background: var(--paper); color: var(--ink-2);
    }
    .sos-x:hover { background: var(--wash); color: var(--ink); }

    /* 112 reminder: a slim row, red only on the call itself. */
    .sos-112 {
      display: flex; align-items: center; gap: 0.65rem; margin: 0.2rem 0 1rem; padding: 0.5rem 0.5rem 0.5rem 0.6rem;
      border: 1px solid var(--line); border-radius: 7px; background: var(--wash); font-size: var(--text-meta); color: var(--ink-2);
    }
    .t112-ico { flex: none; width: 26px; height: 26px; border-radius: 5px; display: grid; place-items: center; background: var(--alert); color: #fff; font-size: 0.75rem; }
    .t112-txt { flex: 1; min-width: 0; }
    .t112-txt b { color: var(--ink); font-weight: 500; }
    .t112-call {
      flex: none; display: inline-flex; align-items: center; gap: 0.3rem; min-height: 32px; padding: 0 0.8rem;
      border: 1px solid var(--alert); border-radius: 6px; background: var(--paper); color: var(--alert);
      font-weight: 500; text-decoration: none; white-space: nowrap;
    }
    .t112-call:hover { background: var(--alert); color: #fff; }

    .sos-body { flex: 1; overflow-y: auto; padding: 1.1rem 1.25rem 0.5rem; }
    .sos .form-control, .sos .form-select { border-radius: 7px; }
    .sos .btn { border-radius: 7px; }
    .sos .seg { border-radius: 8px; }
    .sos .seg button { border-radius: 6px; }

    .field { margin-bottom: 1.05rem; }
    .lbl { display: block; font-size: var(--text-meta); color: var(--ink-2); margin-bottom: 0.4rem; }

    .opt { color: var(--ink-3); font-weight: 400; font-size: var(--text-meta); }
    .sos-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
    .sos-seg { display: flex; width: max-content; }
    .note { color: var(--ink-3); font-size: var(--text-meta); margin: 0.3rem 0 0; }
    .err { color: var(--alert); font-size: var(--text-meta); margin: 0.3rem 0 0; }


    /* Progress: "Step 1 of 3" with a three-part bar */
    .prog { padding: 0.9rem 1.25rem 0.75rem; border-bottom: 1px solid var(--line); }
    .prog-t { display: flex; align-items: center; gap: 0.45rem; margin: 0 0 0.55rem; font-size: var(--text-secondary); }
    .prog-k { color: var(--ink-3); }
    .prog-k::after { content: ''; display: inline-block; width: 3px; height: 3px; margin: 0 0 0.2rem 0.45rem; border-radius: 50%; background: var(--ink-3); }
    .prog-t b { font-weight: 500; color: var(--ink); }
    .prog-back { margin-left: auto; display: inline-flex; align-items: center; gap: 0.3rem; border: 0; background: none; padding: 0.15rem 0.35rem; border-radius: 5px; color: var(--ink-2); font: inherit; font-size: var(--text-meta); }
    .prog-back:hover { background: var(--wash); color: var(--ink); }
    .prog-bar { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .prog-bar span { height: 4px; border-radius: 2px; background: var(--wash-2); transition: background-color 200ms var(--ease); }
    .prog-bar span.on { background: var(--blue); }

    .field { border: 0; padding: 0; margin: 0 0 1.1rem; min-width: 0; }
    .lbl { float: none; display: block; width: auto; padding: 0; font-size: var(--text-secondary); font-weight: 500; color: var(--ink); margin: 0 0 0.5rem; outline: none; }
    .lbl .opt { font-weight: 400; }

    /* Option cards: icon tile, title + description, tick when chosen */
    .cards { display: grid; gap: 0.5rem; }
    .cards-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .cards-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .card-opt {
      --tone: var(--blue); --tone-tint: var(--blue-tint);
      display: flex; align-items: center; gap: 0.8rem; width: 100%; min-width: 0; padding: 0.75rem 0.85rem;
      border: 1px solid var(--line); border-radius: 8px; background: var(--paper); text-align: left; font: inherit; color: var(--ink);
      transition: border-color 150ms var(--ease), background-color 150ms var(--ease);
    }
    .card-opt:hover { border-color: var(--line-strong); }
    .card-opt[aria-checked='true'] { border-color: var(--tone); background: var(--tone-tint); }
    .co-ico {
      flex: none; width: 40px; height: 40px; border-radius: 7px; display: grid; place-items: center;
      background: var(--wash); color: var(--ink-2); font-size: 1.1rem;
      transition: background-color 150ms var(--ease), color 150ms var(--ease);
    }
    .card-opt[aria-checked='true'] .co-ico { background: var(--tone); color: #fff; }
    .co-txt { flex: 1; min-width: 0; display: grid; gap: 0.1rem; }
    .co-txt b { font-weight: 500; font-size: 0.98rem; }
    .co-txt > span { font-size: var(--text-meta); color: var(--ink-2); line-height: 1.35; }
    .co-txt .beds { color: var(--ok); }
    .co-tick {
      flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
      background: var(--tone); color: #fff; font-size: 0.8rem; opacity: 0; transform: scale(0.6);
      transition: opacity 150ms var(--ease), transform 150ms var(--ease);
    }
    .card-opt[aria-checked='true'] .co-tick { opacity: 1; transform: none; }
    .card-opt.sm { padding: 0.55rem 0.65rem; gap: 0.6rem; }
    .card-opt.sm .co-ico { width: 32px; height: 32px; font-size: 0.95rem; }
    .card-opt.sm .co-txt b { font-size: var(--text-secondary); }
    .card-opt.sm .co-txt > span { font-size: 0.72rem; }
    .card-opt.sm .co-tick { width: 18px; height: 18px; font-size: 0.68rem; }
    .city-opt { padding: 0.55rem 0.7rem; }
    /* One-line row that scrolls sideways */
    .cards-row {
      display: flex; gap: 0.5rem; overflow-x: auto; overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory; scroll-padding-inline: 0; padding-bottom: 0.4rem;
      scrollbar-width: thin; scrollbar-color: var(--line-strong) transparent;
    }
    .cards-row::-webkit-scrollbar { height: 6px; }
    .cards-row::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 3px; }
    .cards-row > .card-opt { flex: 0 0 auto; width: auto; scroll-snap-align: start; white-space: nowrap; padding: 0.5rem 0.6rem; gap: 0.55rem; align-items: center; }
    .cards-row .co-ico { width: 30px; height: 30px; border-radius: 6px; font-size: 0.9rem; }
    .cards-row .co-txt b { font-size: var(--text-secondary); line-height: 1.25; }
    .cards-row .co-txt > span { font-size: 0.72rem; line-height: 1.3; }
    .cards-row .co-tick { width: 18px; height: 18px; font-size: 0.68rem; }
    .sev-critical { --tone: var(--alert); --tone-tint: var(--alert-tint); }
    .sev-critical .co-ico { color: var(--alert); }
    .sev-urgent { --tone: #c47a12; --tone-tint: #fdf3e1; }
    .sev-urgent .co-ico { color: #c47a12; }
    .sev-standard .co-ico { color: var(--blue); }
    .spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--blue); animation: sos-spin .8s linear infinite; }
    @keyframes sos-spin { to { transform: rotate(360deg); } }
    .more { margin-top: 0.4rem; border: 0; background: none; padding: 0.2rem 0; color: var(--blue); font: inherit; font-size: var(--text-meta); font-weight: 500; }
    .more:hover { text-decoration: underline; }
    .none { display: flex; gap: 0.5rem; align-items: center; padding: 0.75rem 0.85rem; border-radius: 8px; background: var(--alert-tint); color: var(--alert-hover); font-size: var(--text-secondary); }

    /* Full-width action, like a mobile flow */
    .btn-go {
      width: 100%; min-height: 50px; border-radius: 8px; font-size: 1rem; font-weight: 500;
      --bs-btn-color: #fff; --bs-btn-bg: var(--navy); --bs-btn-border-color: var(--navy);
      --bs-btn-hover-color: #fff; --bs-btn-hover-bg: var(--navy-2); --bs-btn-hover-border-color: var(--navy-2);
      --bs-btn-active-color: #fff; --bs-btn-active-bg: var(--navy-2); --bs-btn-active-border-color: var(--navy-2);
    }
    .btn-go i { margin-left: 0.35rem; }
    .btn-send {
      --bs-btn-bg: var(--alert); --bs-btn-border-color: var(--alert);
      --bs-btn-hover-bg: var(--alert-hover); --bs-btn-hover-border-color: var(--alert-hover);
      --bs-btn-active-bg: var(--alert-hover); --bs-btn-active-border-color: var(--alert-hover);
      --bs-btn-disabled-color: #fff; --bs-btn-disabled-bg: var(--alert); --bs-btn-disabled-border-color: var(--alert);
    }
    .btn-send i { margin: 0 0.35rem 0 0; }

    .sos-error { display: flex; gap: 0.4rem; align-items: flex-start; color: var(--alert); font-size: var(--text-secondary); margin: 0 0 0.75rem; }

    .sos-foot { display: flex; justify-content: flex-end; align-items: center; gap: 0.5rem; padding: 0.8rem 1.25rem 0.95rem; border-top: 1px solid var(--line); background: var(--paper); }
    .sos-foot .btn { min-width: 120px; min-height: 44px; }
    .sos-foot .btn-go { min-height: 50px; }

    /* Sent */
    .sos-done { text-align: center; padding: 1.5rem 1.5rem 1rem; }
    .done-ico { width: 52px; height: 52px; border-radius: 9px; display: inline-grid; place-items: center; background: var(--ok-tint); color: var(--ok); font-size: 1.5rem; }
    .sos-done h3 { font-size: 1.15rem; font-weight: 500; letter-spacing: -0.02em; margin: 0.75rem 0 0.25rem; }
    .done-ref { margin: 0 0 0.5rem; color: var(--ink-2); }
    .done-ref b { display: inline-block; margin-left: 0.25rem; padding: 0.1rem 0.5rem; border-radius: 5px; background: var(--blue-tint); color: var(--blue); font-size: 1rem; font-weight: 500; }
    .done-note { color: var(--ink-2); font-size: var(--text-secondary); margin: 0 auto 1rem; max-width: 46ch; }
    .done-qr {
      display: flex; align-items: center; gap: 0.9rem; max-width: 360px; margin: 0 auto 0.75rem; padding: 0.6rem;
      text-align: left; border: 1px solid var(--line); border-radius: 7px; background: var(--paper);
    }
    .qr-box { flex: none; width: 104px; height: 104px; border-radius: 5px; background: var(--wash); }
    .qr-box img { display: block; width: 104px; height: 104px; }
    .qr-txt { display: grid; gap: 0.2rem; min-width: 0; }
    .qr-txt b { font-weight: 500; font-size: var(--text-secondary); color: var(--ink); }
    .qr-txt span { font-size: var(--text-meta); color: var(--ink-2); line-height: 1.4; }
    .done-steps {
      list-style: none; margin: 0 auto; padding: 0.75rem 0.9rem; text-align: left; max-width: 360px; display: grid; gap: 0.45rem;
      font-size: var(--text-secondary); border: 1px solid var(--line); border-radius: 7px; background: var(--wash);
    }
    .done-steps li { display: flex; align-items: center; gap: 0.55rem; color: var(--ink-2); }
    .done-steps .ok i { color: var(--ok); }
    .done-steps .now { color: var(--blue); font-weight: 500; }
    .now-dot { width: 10px; height: 10px; margin: 0 3px; border-radius: 50%; background: var(--blue); box-shadow: 0 0 0 4px var(--blue-tint); }

    @media (prefers-reduced-motion: reduce) { .sos-ico::after, .spin { animation: none; } .card-opt, .co-tick, .co-ico, .prog-bar span { transition: none; } }

    @media (max-width: 575.98px) {
      .sos-scrim { padding: 0; align-items: end; }
      .sos { max-width: none; max-height: 94dvh; border-radius: 10px 10px 0 0; }
      .cards-2 { grid-template-columns: minmax(0, 1fr); }
      .cards-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .sos-grid { grid-template-columns: minmax(0, 1fr); }
      .sos-112 { align-items: flex-start; flex-wrap: wrap; }
      .t112-txt { flex: 1 1 calc(100% - 40px); }
      /* The hospital number is long: give the call button its own full-width row. */
      .t112-call { flex: 1 1 100%; justify-content: center; min-height: 40px; }
      .sos-foot .btn { flex: 1; min-width: 0; }
    }
  `,
})
export class SosDialogComponent {
  protected readonly sos = inject(SosService);
  protected readonly loc = inject(LocationService);
  private readonly emergencies = inject(EmergencyService);
  private readonly hs = inject(HospitalService);
  private readonly db = inject(DbService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly categories = TRIAGE_CATEGORIES;
  protected readonly catIcon: Record<string, string> = {
    cardiac: 'bi-heart-pulse',
    breathing: 'bi-lungs',
    trauma: 'bi-bandaid',
    stroke: 'bi-person-exclamation',
    obstetric: 'bi-gender-female',
    paediatric: 'bi-emoji-frown',
    poisoning: 'bi-capsule',
    other: 'bi-three-dots',
  };
  protected readonly severities: { id: Severity; label: string; hint: string; icon: string }[] = [
    { id: 'critical', label: 'Critical', hint: 'Unconscious or heavy bleeding', icon: 'bi-exclamation-octagon' },
    { id: 'urgent', label: 'Urgent', hint: 'Severe pain or getting worse fast', icon: 'bi-exclamation-triangle' },
    { id: 'standard', label: 'Stable', hint: 'Needs care today, but stable', icon: 'bi-shield-check' },
  ];

  protected readonly onBehalf = signal(false);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly landmark = signal('');
  /** The caller's local government area, or '' if they haven't said. */
  protected readonly lga = signal('');
  protected readonly category = signal<string | null>(null);
  protected readonly severity = signal<Severity | null>(null);
  protected readonly symptoms = signal('');
  protected readonly hospitalId = signal<string | null>(null);
  /** Hospital chooser open under the destination card. */
  protected readonly picking = signal(false);

  protected readonly geo = signal<Geo>('idle');
  protected readonly coords = signal({ lat: this.loc.meta().lat, lng: this.loc.meta().lng });
  protected readonly accuracy = signal<number | null>(null);

  protected readonly tried = signal(false);
  /** Fields the person has left or tried to submit; errors show only for these. */
  private readonly touched = signal<ReadonlySet<string>>(new Set());

  protected readonly steps = [
    { n: 1, title: 'What’s happening?' },
    { n: 2, title: 'Where are you?' },
    { n: 3, title: 'Who should they call?' },
  ] as const;
  protected readonly step = signal<1 | 2 | 3>(1);
  /** Furthest step opened; steps after it stay hidden until reached. */
  protected readonly maxStep = signal<1 | 2 | 3>(1);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sent = signal<EmergencyRequest | null>(null);
  /** QR (PNG data URL) linking to the alert's tracking page, made on the device. */
  protected readonly qr = signal<string | null>(null);

  protected readonly phoneOk = computed(() => {
    const p = this.phone().trim();
    return /^\+?[0-9\s-]{10,16}$/.test(p) && p.replace(/\D/g, '').length >= 10;
  });
  protected readonly descOk = computed(() => this.symptoms().trim().length >= 10);

  /** The city the caller is in, or null when GPS gave a position but no city. */
  private readonly city = computed(() => cityOfLga(this.lga()) ?? (this.geo() === 'approx' ? this.loc.city() : null));
  protected readonly lgaOptions = computed(() => lgaGroups(this.geo() === 'approx' ? this.loc.city() : null));
  protected readonly lgaHasHospital = computed(() => this.choices().some((o) => o.hospital.lga === this.lga()));

  /** Hospitals that can take an emergency now: only the caller's local government, unless it has none. */
  protected readonly choices = computed(() => {
    this.db.hospitals();
    const { lat, lng } = this.coords();
    const open = this.hs.byLga(lat, lng, { lga: this.lga(), city: this.city() }).filter((n) => takesEmergencies(n.hospital));
    return onlyLga(open, this.lga()).slice(0, 5);
  });
  protected readonly target = computed(() => {
    const list = this.choices();
    return list.find((o) => o.hospital.id === this.hospitalId()) ?? list[0] ?? null;
  });

  constructor() {
    effect(() => {
      const r = this.sent();
      this.qr.set(null);
      if (!r || !this.browser) return;
      const url = `${location.origin}/sos/${r.id}`;
      import('qrcode')
        .then((m) => (m.default ?? m).toDataURL(url, { margin: 0, width: 208, errorCorrectionLevel: 'M', color: { dark: '#0e1a3a', light: '#ffffff' } }))
        .then((d) => { if (this.sent() === r) this.qr.set(d); })
        .catch(() => this.qr.set(null));
    });
    // Fresh form each time it opens: locate, lock page scroll, focus the first field.
    effect(() => {
      const open = this.sos.isOpen();
      if (!this.browser) return;
      document.body.style.overflow = open ? 'hidden' : '';
      if (!open) return;
      untracked(() => {
        this.reset();
        this.locate();
      });
      setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.card-opt')?.focus());
    });
  }

  protected val(ev: Event): string {
    return (ev.target as HTMLInputElement).value;
  }

  protected show(field: string): boolean {
    return this.touched().has(field);
  }

  protected touch(...fields: string[]): void {
    this.touched.update((t) => new Set([...t, ...fields]));
  }

  protected stepValid(n: 1 | 2 | 3): boolean {
    if (n === 1) return !!this.category() && !!this.severity() && this.descOk();
    if (n === 2) return !!this.target();
    return this.phoneOk();
  }

  private readonly stepFields: Record<1 | 2 | 3, string[]> = { 1: ['category', 'severity', 'symptoms'], 2: [], 3: ['phone'] };

  protected next(): void {
    const n = this.step();
    this.error.set(null);
    this.touch(...this.stepFields[n]);
    if (!this.stepValid(n)) {
      this.error.set(n === 2 ? 'No hospital near you is taking emergencies right now. Call 112.' : 'Fill in the highlighted details to continue.');
      return;
    }
    if (n < 3) this.goTo((n + 1) as 2 | 3);
  }

  protected back(): void {
    if (this.step() > 1) this.goTo((this.step() - 1) as 1 | 2);
  }

  protected goTo(n: 1 | 2 | 3): void {
    if (n > this.maxStep() && !(n === this.step() + 1)) return;
    this.error.set(null);
    this.picking.set(false);
    this.step.set(n);
    if (n > this.maxStep()) this.maxStep.set(n);
    // New step starts at the top, with focus on its first question for screen readers.
    setTimeout(() => {
      const body = this.host.nativeElement.querySelector<HTMLElement>('.sos-body');
      if (body) body.scrollTop = 0;
      body?.querySelector<HTMLElement>('legend.lbl')?.focus({ preventScroll: true });
    });
  }

  /** Enter in a field: continue, or send on the last step. */
  protected primary(): void {
    if (this.step() < 3) this.next();
    else this.send();
  }

  protected isTarget(id: string): boolean {
    return this.target()?.hospital.id === id;
  }

  protected hospitalName(id: string): string {
    return this.hs.hospital(id)?.name ?? 'the hospital';
  }

  protected locate(): void {
    if (!this.browser || !('geolocation' in navigator)) {
      this.geo.set('failed');
      return;
    }
    this.geo.set('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.coords.set({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        this.accuracy.set(Math.round(pos.coords.accuracy));
        this.hospitalId.set(null);
        this.geo.set('found');
      },
      () => this.useCity(cityOfLga(this.lga()) ?? this.loc.city()),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  protected useCity(city: string): void {
    if (!city) return;
    this.loc.setCity(city);
    const { lat, lng } = this.loc.meta();
    this.coords.set({ lat, lng });
    this.accuracy.set(null);
    this.hospitalId.set(null);
    if (cityOfLga(this.lga()) !== this.loc.city()) this.lga.set('');
    this.geo.set('approx');
  }

  protected pickLga(lga: string): void {
    this.lga.set(lga);
    this.hospitalId.set(null);
  }

  protected async send(): Promise<void> {
    this.tried.set(true);
    this.error.set(null);
    if (this.sending()) return;
    this.touch('category', 'severity', 'symptoms', 'phone');
    const bad = ([1, 2, 3] as const).find((n) => !this.stepValid(n));
    if (bad) {
      if (bad !== this.step()) this.goTo(bad);
      this.error.set(bad === 2 ? 'No hospital near you is taking emergencies right now. Call 112.' : 'Fill in the highlighted details so the team can reach you.');
      return;
    }
    const t = this.target();
    if (!t) {
      this.error.set('No hospital near you is taking emergencies right now. Call 112.');
      return;
    }
    this.sending.set(true);
    try {
      const { lat, lng } = this.coords();
      const r = await this.emergencies.submitSos({
        name: this.name(), phone: this.phone(), on_behalf: this.onBehalf(), landmark: [this.lga() && `${this.lga()} LGA`, this.landmark().trim()].filter(Boolean).join(', '),
        hospital_id: t.hospital.id, triage_category: this.category()!, severity: this.severity()!,
        symptoms: this.symptoms(), patient_lat: lat, patient_lng: lng,
      });
      this.sos.remember(r.id);
      this.sent.set(r);
    } catch (e) {
      if (e instanceof DuplicateSosError && e.requestId) {
        this.sos.remember(e.requestId);
        this.sos.close();
        this.router.navigate(['/sos', e.requestId]);
        return;
      }
      this.error.set((e as Error).message);
    } finally {
      this.sending.set(false);
    }
  }

  protected track(r: EmergencyRequest): void {
    this.sos.close();
    this.router.navigate(['/sos', r.id]);
  }

  /** Keep Tab inside the dialog; Escape closes it. */
  protected trap(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      this.sos.close();
      return;
    }
    if (ev.key !== 'Tab') return;
    const items = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('.sos button:not([disabled]), .sos a[href], .sos input, .sos select, .sos textarea'),
    ).filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  private reset(): void {
    this.onBehalf.set(false);
    this.category.set(null);
    this.severity.set(null);
    this.symptoms.set('');
    this.lga.set('');
    this.hospitalId.set(null);
    this.picking.set(false);
    this.tried.set(false);
    this.touched.set(new Set());
    this.step.set(1);
    this.maxStep.set(1);
    this.error.set(null);
    this.sent.set(null);
    this.sending.set(false);
    // Name, phone and landmark are kept: someone sending a second alert shouldn't retype them.
  }
}
