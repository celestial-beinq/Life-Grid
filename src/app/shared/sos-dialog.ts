import { Component, ElementRef, PLATFORM_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { DuplicateSosError, EmergencyService } from '../core/services/emergency.service';
import { HospitalService } from '../core/services/hospital.service';
import { DbService } from '../core/services/db.service';
import { LocationService } from '../core/services/location.service';
import { EmergencyRequest, Severity, TRIAGE_CATEGORIES } from '../core/models';
import { SosService } from './sos';

type Geo = 'idle' | 'locating' | 'found' | 'failed' | 'approx';

/**
 * Public Emergency SOS form (no account). Follows the SOS flow:
 * 1 raise the alert, 2 basic details (name optional, phone, location, type,
 * a short description), 3 submit → a reference number, 4 the nearest
 * emergency team with free beds is alerted on its triage desk, 5 they call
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
              <p id="sos-sub">No account needed. Your alert goes straight to the nearest emergency team with free beds.</p>
            </div>
            <button type="button" class="sos-x" aria-label="Close" (click)="sos.close()"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
          </header>

          @if (sent(); as r) {
            <div class="sos-body sos-done" aria-live="polite">
              <span class="done-ico" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
              <h3>Alert sent to {{ hospitalName(r.hospital_id) }}</h3>
              <p class="done-ref">Reference <b class="mono">{{ r.reference }}</b></p>
              <p class="done-note">Their emergency team has it on the triage desk now and will call you on <b class="tabular">{{ phone().trim() }}</b>. Keep your phone close.</p>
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
            <form class="sos-body" novalidate (submit)="$event.preventDefault(); primary()">
              <ol class="flow">
                @for (st of steps; track st.n) {
                  @if (st.n <= maxStep()) {
                    <li class="stp" [class.open]="step() === st.n" [class.done]="step() !== st.n && stepValid(st.n)" [attr.id]="'sos-step-' + st.n">
                      <div class="stp-head">
                        <span class="stp-n mono" aria-hidden="true">
                          @if (step() !== st.n && stepValid(st.n)) { <i class="bi bi-check-lg"></i> } @else { {{ st.n }} }
                        </span>
                        <div class="stp-titles">
                          <h3 class="stp-h" tabindex="-1">{{ st.title }}</h3>
                          @if (step() !== st.n) {
                            <p class="stp-sum">
                              @switch (st.n) {
                                @case (1) {
                                  <span>{{ categoryLabel() || 'Not filled in' }}</span>
                                  @if (severity()) { <span [class]="'sev-tag sev-' + severity()">{{ severityLabel() }}</span> }
                                  <span class="who">{{ onBehalf() ? 'for someone else' : 'for me' }}</span>
                                }
                                @case (2) { <span>{{ placeText() }}</span><span class="who">to {{ target() ? target()!.hospital.name : 'no hospital' }}</span> }
                                @case (3) { <span class="mono">{{ phone().trim() || 'No phone yet' }}</span> @if (name().trim()) { <span class="who">{{ name().trim() }}</span> } }
                              }
                            </p>
                          }
                        </div>
                        @if (step() !== st.n) {
                          <button type="button" class="edit" (click)="goTo(st.n)" [attr.aria-label]="'Edit ' + st.title">Edit</button>
                        }
                      </div>
                      @if (step() === st.n) {
                        <div class="stp-body">
                          @switch (st.n) {
                            @case (1) {

                            <div class="sos-112">
                              <span class="t112-ico" aria-hidden="true"><i class="bi bi-telephone-fill"></i></span>
                              <span class="t112-txt"><b>Not breathing, unconscious or bleeding heavily?</b> Call 112 first, then send this.</span>
                              <a href="tel:112" class="t112-call">Call <span class="mono">112</span></a>
                            </div>

                            <div class="field">
                              <span class="lbl" id="sos-who">Who needs help</span>
                              <div class="seg sos-seg" role="group" aria-labelledby="sos-who">
                                <button type="button" [attr.aria-pressed]="!onBehalf()" (click)="onBehalf.set(false)">Me</button>
                                <button type="button" [attr.aria-pressed]="onBehalf()" (click)="onBehalf.set(true)">Someone else</button>
                              </div>
                            </div>

                            <div class="field">
                              <span class="lbl" id="sos-cat">Type of emergency</span>
                              <div class="cats" role="group" aria-labelledby="sos-cat">
                                @for (c of categories; track c.id) {
                                  <button type="button" class="cat" [attr.aria-pressed]="category() === c.id" (click)="category.set(c.id)">{{ c.label }}</button>
                                }
                              </div>
                              @if (show('category') && !category()) { <p class="err">Choose the closest match.</p> }
                            </div>

                            <div class="field">
                              <span class="lbl" id="sos-sev">How serious is it</span>
                              <div class="sev" role="group" aria-labelledby="sos-sev">
                                @for (s of severities; track s.id) {
                                  <button type="button" [class]="'sev-opt sev-' + s.id" [attr.aria-pressed]="severity() === s.id" (click)="severity.set(s.id)">
                                    <b>{{ s.label }}</b><span>{{ s.hint }}</span>
                                  </button>
                                }
                              </div>
                              @if (show('severity') && !severity()) { <p class="err">Choose how serious it is.</p> }
                            </div>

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

                            <div class="field">
                              <div class="geo" [class.ok]="geo() === 'found'" aria-live="polite">
                                @switch (geo()) {
                                  @case ('locating') { <span class="spin" aria-hidden="true"></span> Finding your location… }
                                  @case ('found') { <i class="bi bi-geo-alt-fill" aria-hidden="true"></i> Location found @if (accuracy()) { <span class="geo-acc mono">within {{ accuracy() }} m</span> } }
                                  @case ('approx') { <i class="bi bi-geo-alt" aria-hidden="true"></i> Using central {{ loc.city() }} }
                                  @default { <i class="bi bi-geo-alt" aria-hidden="true"></i> Location is off }
                                }
                                @if (geo() !== 'found' && geo() !== 'locating') {
                                  <button type="button" class="geo-btn" (click)="locate()"><i class="bi bi-crosshair" aria-hidden="true"></i> Use my location</button>
                                }
                              </div>
                              <div class="cities" role="group" aria-label="Or choose your city">
                                <span class="cities-label">Or pick a city</span>
                                @for (o of loc.options; track o.city) {
                                  <button type="button" class="city" [attr.aria-pressed]="geo() === 'approx' && loc.city() === o.city" (click)="useCity(o.city)">{{ o.city }}</button>
                                }
                              </div>
                            </div>

                            <div class="field">
                              <label for="sos-landmark" class="lbl">Nearest landmark or street <span class="opt">optional</span></label>
                              <input id="sos-landmark" class="form-control" maxlength="160" placeholder="e.g. opposite Shoprite, Lekki Phase 1"
                                     [value]="landmark()" (input)="landmark.set(val($event))" />
                            </div>

                            <div class="field">
                              <span class="lbl">Your alert goes to</span>
                              <div class="dest">
                                @if (target(); as t) {
                                  <div class="dest-row">
                                    <span class="dest-ico" aria-hidden="true"><i class="bi bi-hospital"></i></span>
                                    <span class="dest-txt"><b>{{ t.hospital.name }}</b><span class="dest-sub">Nearest emergency team with free beds</span></span>
                                    <span class="dest-nums mono"><span>{{ t.km.toFixed(1) }} km</span><span class="beds">{{ t.hospital.beds_available }} beds free</span></span>
                                    @if (choices().length > 1) {
                                      <button type="button" class="dest-change" [attr.aria-expanded]="picking()" aria-controls="sos-dest-list" (click)="picking.set(!picking())">
                                        {{ picking() ? 'Done' : 'Change' }}
                                      </button>
                                    }
                                  </div>
                                  @if (picking()) {
                                    <ul class="dest-list" id="sos-dest-list" role="listbox" aria-label="Send to a different hospital">
                                      @for (o of choices(); track o.hospital.id) {
                                        <li>
                                          <button type="button" role="option" class="dest-opt" [attr.aria-selected]="o.hospital.id === t.hospital.id"
                                                  (click)="hospitalId.set(o.hospital.id); picking.set(false)">
                                            <span class="dest-opt-name">{{ o.hospital.name }}</span>
                                            <span class="dest-nums mono"><span>{{ o.km.toFixed(1) }} km</span><span class="beds">{{ o.hospital.beds_available }} beds</span></span>
                                            <i class="bi bi-check-lg tick" aria-hidden="true"></i>
                                          </button>
                                        </li>
                                      }
                                    </ul>
                                  }
                                } @else {
                                  <div class="dest-row dest-none">
                                    <span class="dest-ico" aria-hidden="true"><i class="bi bi-exclamation-circle"></i></span>
                                    <span class="dest-txt">No hospital near you is taking emergencies right now. Call 112.</span>
                                  </div>
                                }
                              </div>
                            </div>
                
                            }
                            @case (3) {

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
                        </div>
                      }
                    </li>
                  }
                }
              </ol>

              @if (error(); as e) { <p class="sos-error" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i> {{ e }}</p> }
            </form>
            <footer class="sos-foot">
              <button type="button" class="btn btn-quiet" (click)="sos.close()">Cancel</button>
              @if (step() < 3) {
                <button type="button" class="btn btn-primary" (click)="next()">Continue <i class="bi bi-arrow-down" aria-hidden="true"></i></button>
              } @else {
                <button type="button" class="btn btn-alarm-solid" [disabled]="sending()" (click)="send()">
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
    .sos .form-control { border-radius: 7px; }
    .sos .btn { border-radius: 7px; }
    .sos .seg { border-radius: 8px; }
    .sos .seg button { border-radius: 6px; }

    .field { margin-bottom: 1.05rem; }
    .lbl { display: block; font-size: var(--text-meta); color: var(--ink-2); margin-bottom: 0.4rem; }

    /* Vertical flow: one step per row; finished steps fold into a summary. */
    .flow { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; }
    .stp { border: 1px solid var(--line); border-radius: 8px; background: var(--paper); animation: stp-in 180ms var(--ease); }
    @keyframes stp-in { from { opacity: 0; transform: translateY(4px); } }
    .stp.open { border-color: var(--blue-soft); box-shadow: 0 0 0 3px var(--blue-tint); }
    .stp-head { display: flex; align-items: center; gap: 0.7rem; padding: 0.7rem 0.75rem 0.7rem 0.8rem; }
    .stp.open .stp-head { padding-bottom: 0.3rem; }
    .stp-n {
      flex: none; width: 24px; height: 24px; border-radius: 6px; display: grid; place-items: center;
      background: var(--blue); color: #fff; font-size: 0.72rem;
    }
    .stp.done .stp-n { background: var(--ok-tint); color: var(--ok); }
    .stp-titles { flex: 1; min-width: 0; }
    .stp-h { margin: 0; font-size: var(--text-secondary); font-weight: 500; color: var(--ink); outline: none; }
    .stp:not(.open) .stp-h { font-size: var(--text-meta); color: var(--ink-3); font-weight: 400; }
    .stp-sum { margin: 0.1rem 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.5rem; font-size: var(--text-secondary); color: var(--ink); }
    .stp-sum > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
    .stp-sum .who { color: var(--ink-3); font-size: var(--text-meta); }
    .stp-body { padding: 0.5rem 0.8rem 0.2rem 2.85rem; }
    .sev-tag { padding: 0.05rem 0.45rem; border-radius: 5px; font-size: 0.72rem; background: var(--sev-tint); color: var(--sev-ink, var(--sev)); }
    .sev-tag.sev-urgent { --sev-ink: var(--amber); }
    .edit { flex: none; border: 1px solid var(--line); background: var(--paper); min-height: 28px; padding: 0 0.6rem; border-radius: 6px; color: var(--blue); font: inherit; font-size: var(--text-meta); }
    .edit:hover { background: var(--blue-tint); }
    .opt { color: var(--ink-3); font-weight: 400; font-size: var(--text-meta); }
    .sos-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
    .sos-seg { display: flex; width: max-content; }
    .err { color: var(--alert); font-size: var(--text-meta); margin: 0.3rem 0 0; }

    /* Location */
    .geo {
      display: flex; align-items: center; flex-wrap: wrap; gap: 0.45rem 0.6rem; min-height: 46px; padding: 0.4rem 0.45rem 0.4rem 0.8rem;
      border: 1px solid var(--line); border-radius: 7px; font-size: var(--text-secondary); color: var(--ink-2); background: var(--paper);
    }
    .geo > i { color: var(--blue); }
    .geo.ok { border-color: #bfe5cf; background: var(--ok-tint); color: #14653a; }
    .geo.ok > i { color: var(--ok); }
    .geo-acc { font-size: 0.72rem; color: inherit; opacity: 0.75; }
    .geo-btn {
      margin-left: auto; display: inline-flex; align-items: center; gap: 0.35rem; min-height: 34px; padding: 0 0.75rem;
      border: 0; border-radius: 6px; background: var(--blue-tint); color: var(--blue); font: inherit; font-size: var(--text-meta); font-weight: 500;
    }
    .geo-btn:hover { background: var(--blue); color: #fff; }
    .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--line-strong); border-top-color: var(--blue); animation: sos-spin .8s linear infinite; }
    @keyframes sos-spin { to { transform: rotate(360deg); } }
    .cities { display: flex; align-items: center; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.5rem; }
    .cities-label { font-size: var(--text-meta); color: var(--ink-3); margin-right: 0.2rem; }
    .city {
      min-height: 30px; padding: 0 0.7rem; border: 1px solid var(--line); border-radius: 6px; background: var(--paper);
      color: var(--ink-2); font: inherit; font-size: var(--text-meta);
    }
    .city:hover { color: var(--ink); background: var(--wash); }
    .city[aria-pressed='true'] { background: var(--blue); border-color: var(--blue); color: #fff; }

    /* What's happening */
    .cats { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .cat {
      min-height: 34px; padding: 0 0.75rem; border: 1px solid var(--line); border-radius: 6px; background: var(--paper);
      color: var(--ink-2); font-size: var(--text-secondary);
      transition: background-color 150ms ease-out, border-color 150ms ease-out, color 150ms ease-out;
    }
    .cat:hover { background: var(--wash); color: var(--ink); }
    .cat[aria-pressed='true'] { background: var(--blue); border-color: var(--blue); color: #fff; }

    .sev { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
    .sev-opt {
      position: relative; text-align: left; border: 1px solid var(--line); background: var(--paper); border-radius: 7px;
      padding: 0.6rem 0.75rem 0.6rem 0.95rem; display: flex; flex-direction: column; gap: 0.15rem; overflow: hidden;
      transition: border-color 150ms ease-out, background-color 150ms ease-out;
    }
    .sev-opt::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--sev); }
    .sev-opt b { font-weight: 500; font-size: var(--text-secondary); color: var(--ink); }
    .sev-opt span { font-size: 0.72rem; color: var(--ink-3); line-height: 1.35; }
    .sev-opt:hover { background: var(--wash); }
    .sev-critical { --sev: var(--alert); --sev-tint: var(--alert-tint); }
    .sev-urgent { --sev: var(--amber-mark); --sev-tint: #fdf3e1; }
    .sev-standard { --sev: var(--blue); --sev-tint: var(--blue-tint); }
    .sev-opt[aria-pressed='true'] { border-color: var(--sev); background: var(--sev-tint); }

    /* Destination */
    .dest { border: 1px solid var(--line); border-radius: 7px; background: var(--blue-tint) var(--dots); overflow: hidden; }
    .dest-row { display: flex; align-items: center; gap: 0.7rem; padding: 0.65rem 0.65rem 0.65rem 0.75rem; }
    .dest-ico { flex: none; width: 32px; height: 32px; border-radius: 6px; display: grid; place-items: center; background: var(--paper); color: var(--blue); }
    .dest-txt { flex: 1; min-width: 0; display: grid; font-size: var(--text-secondary); color: var(--ink); }
    .dest-txt b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dest-sub { font-size: 0.72rem; color: var(--ink-3); }
    .dest-nums { display: grid; justify-items: end; font-size: 0.7rem; color: var(--ink-2); line-height: 1.45; white-space: nowrap; }
    .dest-nums .beds { color: var(--ok); }
    .dest-change {
      flex: none; min-height: 32px; padding: 0 0.75rem; border: 1px solid var(--line); border-radius: 6px;
      background: var(--paper); color: var(--ink); font: inherit; font-size: var(--text-meta); font-weight: 500;
    }
    .dest-change:hover { border-color: var(--blue); color: var(--blue); }
    .dest-none { background: var(--paper); }
    .dest-none .dest-ico { background: var(--alert-tint); color: var(--alert); }
    .dest-list { list-style: none; margin: 0; padding: 0.3rem; display: grid; gap: 2px; background: var(--paper); border-top: 1px solid var(--line); }
    .dest-opt {
      width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto 16px; align-items: center; gap: 0.6rem;
      padding: 0.45rem 0.55rem; border: 0; border-radius: 6px; background: transparent; text-align: left; font: inherit;
    }
    .dest-opt:hover { background: var(--wash); }
    .dest-opt[aria-selected='true'] { background: var(--blue-tint); }
    .dest-opt-name { font-size: var(--text-secondary); color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tick { color: var(--blue); visibility: hidden; }
    .dest-opt[aria-selected='true'] .tick { visibility: visible; }

    .sos-error { display: flex; gap: 0.4rem; align-items: flex-start; color: var(--alert); font-size: var(--text-secondary); margin: 0 0 0.75rem; }

    .sos-foot { display: flex; justify-content: flex-end; align-items: center; gap: 0.5rem; padding: 0.8rem 1.25rem 0.95rem; border-top: 1px solid var(--line); background: var(--paper); }
    .sos-foot .btn { min-width: 120px; min-height: 44px; }
    .btn-alarm-solid {
      --bs-btn-color: #fff; --bs-btn-bg: var(--alert); --bs-btn-border-color: var(--alert);
      --bs-btn-hover-color: #fff; --bs-btn-hover-bg: var(--alert-hover); --bs-btn-hover-border-color: var(--alert-hover);
      --bs-btn-active-color: #fff; --bs-btn-active-bg: var(--alert-hover); --bs-btn-active-border-color: var(--alert-hover);
      --bs-btn-disabled-color: #fff; --bs-btn-disabled-bg: var(--alert); --bs-btn-disabled-border-color: var(--alert);
      box-shadow: 0 8px 20px -8px rgba(217, 58, 48, 0.55);
    }

    /* Sent */
    .sos-done { text-align: center; padding: 1.5rem 1.5rem 1rem; }
    .done-ico { width: 52px; height: 52px; border-radius: 9px; display: inline-grid; place-items: center; background: var(--ok-tint); color: var(--ok); font-size: 1.5rem; }
    .sos-done h3 { font-size: 1.15rem; font-weight: 500; letter-spacing: -0.02em; margin: 0.75rem 0 0.25rem; }
    .done-ref { margin: 0 0 0.5rem; color: var(--ink-2); }
    .done-ref b { display: inline-block; margin-left: 0.25rem; padding: 0.1rem 0.5rem; border-radius: 5px; background: var(--blue-tint); color: var(--blue); font-size: 1rem; font-weight: 500; }
    .done-note { color: var(--ink-2); font-size: var(--text-secondary); margin: 0 auto 1rem; max-width: 46ch; }
    .done-steps {
      list-style: none; margin: 0 auto; padding: 0.75rem 0.9rem; text-align: left; max-width: 360px; display: grid; gap: 0.45rem;
      font-size: var(--text-secondary); border: 1px solid var(--line); border-radius: 7px; background: var(--wash);
    }
    .done-steps li { display: flex; align-items: center; gap: 0.55rem; color: var(--ink-2); }
    .done-steps .ok i { color: var(--ok); }
    .done-steps .now { color: var(--blue); font-weight: 500; }
    .now-dot { width: 10px; height: 10px; margin: 0 3px; border-radius: 50%; background: var(--blue); box-shadow: 0 0 0 4px var(--blue-tint); }

    @media (prefers-reduced-motion: reduce) { .sos-ico::after, .spin, .stp { animation: none; } }

    @media (max-width: 575.98px) {
      .sos-scrim { padding: 0; align-items: end; }
      .sos { max-width: none; max-height: 94dvh; border-radius: 10px 10px 0 0; }
      .stp-body { padding-left: 0.8rem; }
      .sos-grid, .sev { grid-template-columns: minmax(0, 1fr); }
      .sev-opt { flex-direction: row; align-items: baseline; gap: 0.5rem; }
      .sos-112 { align-items: flex-start; }
      .t112-call { min-height: 28px; padding: 0 0.6rem; }
      .dest-nums { display: none; }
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
  protected readonly severities: { id: Severity; label: string; hint: string }[] = [
    { id: 'critical', label: 'Critical', hint: 'Unconscious, not breathing well, heavy bleeding' },
    { id: 'urgent', label: 'Urgent', hint: 'Severe pain or getting worse fast' },
    { id: 'standard', label: 'Stable', hint: 'Needs care today, but stable' },
  ];

  protected readonly onBehalf = signal(false);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly landmark = signal('');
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
    { n: 3, title: 'How can the team reach you?' },
  ] as const;
  protected readonly step = signal<1 | 2 | 3>(1);
  /** Furthest step opened; steps after it stay hidden until reached. */
  protected readonly maxStep = signal<1 | 2 | 3>(1);
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly sent = signal<EmergencyRequest | null>(null);

  protected readonly phoneOk = computed(() => {
    const p = this.phone().trim();
    return /^\+?[0-9\s-]{10,16}$/.test(p) && p.replace(/\D/g, '').length >= 10;
  });
  protected readonly descOk = computed(() => this.symptoms().trim().length >= 10);

  /** Hospitals that can take an emergency now, nearest first. */
  protected readonly choices = computed(() => {
    this.db.hospitals();
    const { lat, lng } = this.coords();
    return this.hs.nearby(lat, lng, { activeOnly: true }).filter((n) => n.hospital.beds_available > 0).slice(0, 5);
  });
  protected readonly target = computed(() => {
    const list = this.choices();
    return list.find((o) => o.hospital.id === this.hospitalId()) ?? list[0] ?? null;
  });

  constructor() {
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
      setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.sos-seg button')?.focus());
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

  protected readonly categoryLabel = computed(() => this.categories.find((c) => c.id === this.category())?.label ?? '');
  protected readonly severityLabel = computed(() => this.severities.find((s) => s.id === this.severity())?.label ?? '');
  protected readonly placeText = computed(() => {
    const where =
      this.geo() === 'found' ? 'Your current location' : this.geo() === 'approx' ? 'Central ' + this.loc.city() : 'Location off';
    const lm = this.landmark().trim();
    return lm ? where + ', ' + lm : where;
  });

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
    // Next open step: the first later one still to fill in, or where the person had got to.
    for (let k = n + 1; k <= 3; k++) {
      if (!this.stepValid(k as 2 | 3) || k >= this.maxStep()) return this.goTo(k as 2 | 3);
    }
    this.goTo(this.maxStep());
  }

  protected goTo(n: 1 | 2 | 3): void {
    if (n > this.maxStep() && !(n === this.step() + 1)) return;
    this.error.set(null);
    this.picking.set(false);
    this.step.set(n);
    if (n > this.maxStep()) this.maxStep.set(n);
    setTimeout(() => {
      const sec = this.host.nativeElement.querySelector<HTMLElement>('#sos-step-' + n);
      sec?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      sec?.querySelector<HTMLElement>('.stp-h')?.focus({ preventScroll: true });
    });
  }

  /** Enter in a field: continue, or send on the last step. */
  protected primary(): void {
    if (this.step() < 3) this.next();
    else this.send();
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
      () => this.useCity(this.loc.city()),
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
    this.geo.set('approx');
  }

  protected send(): void {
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
      const r = this.emergencies.submitSos({
        name: this.name(), phone: this.phone(), on_behalf: this.onBehalf(), landmark: this.landmark(),
        hospital_id: t.hospital.id, triage_category: this.category()!, severity: this.severity()!,
        symptoms: this.symptoms(), patient_lat: lat, patient_lng: lng,
      });
      this.sos.remember(r.id);
      this.sent.set(r);
    } catch (e) {
      if (e instanceof DuplicateSosError) {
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
