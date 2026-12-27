import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService, tempPassword } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { todayISO } from '../../core/utils';
import { Profile, ROLE_LABEL, UserRole } from '../../core/models';
import { Paged, PagerComponent } from '../../shared/pager';

type RoleFilter = UserRole | 'all';
type Field = 'role' | 'first_name' | 'last_name' | 'email' | 'phone_number' | 'hospital_id' | 'department_id' | 'password';

/** Pattern 1 — List / Index of accounts, with doctor and staff sign-up in a slide-over. Patients register themselves. */
@Component({
  selector: 'app-admin-users',
  imports: [DatePipe, PagerComponent, ReactiveFormsModule],
  styleUrl: '../hospital/queue.css',
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Users</h1>
          <p>Every account and what it can access. Patients create their own accounts; you add doctors and hospital staff, reset their passwords and switch off access when they leave.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" (click)="open.set(true)"><i class="bi bi-person-plus" aria-hidden="true"></i> Add doctor or staff</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head flex-wrap">
          <div class="seg" role="group" aria-label="Role">
            @for (r of filters; track r.id) {
              <button type="button" [attr.aria-pressed]="role() === r.id" (click)="role.set(r.id)">{{ r.label }}</button>
            }
          </div>
          <div class="search">
            <i class="bi bi-search" aria-hidden="true"></i>
            <label class="visually-hidden" for="uq">Search users</label>
            <input id="uq" type="search" class="form-control" placeholder="Name, email or phone" [value]="query()"
                   (input)="query.set($any($event.target).value)" />
          </div>
        </div>
        <div class="table-frame">
          <table class="table table-lg">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col" class="d-none d-md-table-cell">Facility</th>
                <th scope="col" class="d-none d-lg-table-cell">Phone</th>
                <th scope="col" class="d-none d-lg-table-cell">Joined</th>
                <th scope="col"><span class="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (u of pg.rows(); track u.id) {
                <tr>
                  <td>
                    <div class="d-flex align-items-center gap-2">
                      <span class="avatar">{{ initials(u) }}</span>
                      <span><span class="d-block fw-medium">{{ fullName(u) }}</span><span class="text-meta">{{ u.email }}</span></span>
                    </div>
                  </td>
                  <td>
                    {{ label[u.role] }}
                    @if (u.is_active === false) { <span class="tag tag-alert ms-1">Switched off</span> }
                    @else if (u.must_change_password) { <span class="tag tag-quiet ms-1" title="Still using the temporary password">Temporary password</span> }
                  </td>
                  <td class="d-none d-md-table-cell">{{ hs.hospital(u.hospital_id)?.name ?? '' }}</td>
                  <td class="d-none d-lg-table-cell tabular">{{ u.phone_number }}</td>
                  <td class="d-none d-lg-table-cell">{{ u.created_at | date: 'd MMM y' }}</td>
                  <td class="text-end">
                    @if (u.role === 'doctor' || u.role === 'hospital_admin') {
                      <div class="d-inline-flex gap-1">
                        <button type="button" class="btn btn-icon btn-ghost" (click)="openEdit(u)" [title]="'Edit ' + fullName(u)" [attr.aria-label]="'Edit ' + fullName(u)">
                          <i class="bi bi-pencil" aria-hidden="true"></i>
                        </button>
                        @if (u.is_active !== false) {
                          <button type="button" class="btn btn-quiet btn-sm text-nowrap" (click)="openReset(u)" [attr.aria-label]="'Reset password for ' + fullName(u)">
                            <i class="bi bi-key" aria-hidden="true"></i> Reset password
                          </button>
                          <button type="button" class="btn btn-quiet btn-sm text-nowrap" (click)="accessFor.set(u)" [attr.aria-label]="'Switch off access for ' + fullName(u)">
                            <i class="bi bi-person-slash" aria-hidden="true"></i> Switch off
                          </button>
                        } @else {
                          <button type="button" class="btn btn-quiet btn-sm text-nowrap" (click)="accessFor.set(u)" [attr.aria-label]="'Restore access for ' + fullName(u)">
                            <i class="bi bi-person-check" aria-hidden="true"></i> Restore access
                          </button>
                        }
                      </div>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6"><div class="empty"><h3>No users match</h3><p>Try another name, or switch the role filter to All.</p></div></td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [pager]="pg" noun="users" />
      </div>
    </div>

    @if (resetFor(); as r) {
      <div class="sheet-scrim" (click)="closeReset()"></div>
      <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="rp-h" (keydown.escape)="closeReset()">
        <div class="sheet-head">
          <h2 id="rp-h">Reset password</h2>
          <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="closeReset()"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <form class="sheet-body" (ngSubmit)="saveReset()" novalidate>
          <p class="mb-3">
            <span class="fw-medium">{{ fullName(r) }}</span> · {{ label[r.role] }}<br />
            <span class="text-meta">{{ r.email }}</span>
          </p>
          <p class="text-small mb-3">Their current password stops working straight away. Nobody can see a password, so give them this new one yourself. They must choose their own the next time they sign in.</p>
          <div class="mb-4">
            <label class="form-label" for="rp-pw">New temporary password</label>
            <div class="d-flex gap-2">
              <input id="rp-pw" name="rp-pw" type="text" class="form-control" maxlength="72" autocomplete="new-password" spellcheck="false"
                     [value]="resetPw()" (input)="resetPw.set($any($event.target).value); resetErr.set(null)" [class.is-invalid]="!!resetErr()" />
              <button type="button" class="btn btn-quiet text-nowrap" (click)="resetPw.set(newTempPassword()); resetErr.set(null)">Generate</button>
            </div>
            @if (resetErr(); as msg) { <div class="invalid-feedback d-block">{{ msg }}</div> }
            @else { <div class="form-text">At least 8 characters, or use Generate for a strong one. Don’t reuse a password you’ve given anyone else.</div> }
          </div>
          <div class="d-flex gap-2 justify-content-end">
            <button type="button" class="btn btn-quiet" (click)="closeReset()">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Resetting…' : 'Reset password' }}</button>
          </div>
        </form>
      </aside>
    }

    @if (editFor(); as ed) {
      <div class="sheet-scrim" (click)="editFor.set(null)"></div>
      <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="ed-h" (keydown.escape)="editFor.set(null)">
        <div class="sheet-head">
          <h2 id="ed-h">Edit {{ label[ed.role].toLowerCase() }}</h2>
          <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="editFor.set(null)"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <form class="sheet-body" [formGroup]="editForm" (ngSubmit)="saveEdit(ed)" novalidate>
          <p class="text-small mb-3"><span class="text-meta">Sign-in email:</span> {{ ed.email }}<br /><span class="text-meta">The email can’t be changed: it’s how they sign in.</span></p>
          <div class="row g-3 mb-3">
            <div class="col-sm-6">
              <label class="form-label" for="ed-first">First name</label>
              <input id="ed-first" class="form-control" formControlName="first_name" maxlength="60" [class.is-invalid]="editBad('first_name')" />
              @if (editBad('first_name')) { <div class="invalid-feedback d-block">{{ messages.first_name }}</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="ed-last">Last name</label>
              <input id="ed-last" class="form-control" formControlName="last_name" maxlength="60" [class.is-invalid]="editBad('last_name')" />
              @if (editBad('last_name')) { <div class="invalid-feedback d-block">{{ messages.last_name }}</div> }
            </div>
          </div>
          @if (ed.role === 'doctor') {
            <div class="mb-3">
              <label class="form-label" for="ed-title">Title <span class="text-meta">(optional)</span></label>
              <input id="ed-title" class="form-control" formControlName="title" maxlength="20" placeholder="Dr." />
            </div>
          }
          <div class="mb-3">
            <label class="form-label" for="ed-phone">Phone</label>
            <input id="ed-phone" type="tel" class="form-control" formControlName="phone_number" maxlength="20" [class.is-invalid]="editBad('phone_number')" />
            @if (editBad('phone_number')) { <div class="invalid-feedback d-block">{{ messages.phone_number }}</div> }
          </div>
          <div class="mb-3">
            <label class="form-label" for="ed-hosp">Hospital</label>
            <select id="ed-hosp" class="form-select" formControlName="hospital_id" [class.is-invalid]="editBad('hospital_id')" (change)="editForm.controls.department_id.setValue('')">
              @for (h of hospitals(); track h.id) { <option [value]="h.id">{{ h.name }}, {{ h.city }}</option> }
            </select>
          </div>
          @if (ed.role === 'doctor') {
            <div class="mb-3">
              <label class="form-label" for="ed-dept">Department</label>
              <select id="ed-dept" class="form-select" formControlName="department_id" [class.is-invalid]="editBad('department_id')">
                <option value="" disabled>Choose a department</option>
                @for (d of editDepartments(); track d.id) { <option [value]="d.id">{{ d.name }}</option> }
              </select>
              @if (editBad('department_id')) { <div class="invalid-feedback d-block">{{ messages.department_id }}</div> }
              @else { <div class="form-text">A doctor with upcoming bookings or patients in today’s queue can’t be moved until those are finished.</div> }
            </div>
          }
          <div class="d-flex gap-2 justify-content-end mt-4">
            <button type="button" class="btn btn-quiet" (click)="editFor.set(null)">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save changes' }}</button>
          </div>
        </form>
      </aside>
    }

    @if (accessFor(); as a) {
      <div class="sheet-scrim" (click)="accessFor.set(null)"></div>
      <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="ac-h" (keydown.escape)="accessFor.set(null)">
        <div class="sheet-head">
          <h2 id="ac-h">{{ a.is_active === false ? 'Restore access for ' : 'Switch off ' }}{{ fullName(a) }}</h2>
          <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="accessFor.set(null)"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <div class="sheet-body">
          <p class="mb-3">
            <span class="fw-medium">{{ fullName(a) }}</span> · {{ label[a.role] }}<br />
            <span class="text-meta">{{ a.email }} · {{ hs.hospital(a.hospital_id)?.name ?? '' }}</span>
          </p>
          @if (a.is_active === false) {
            <p class="text-small mb-4">They can sign in again with their current password and get back the same access as before.{{ a.role === 'doctor' ? ' Patients can book with them again.' : '' }}</p>
          } @else {
            <p class="text-small mb-3">They’re signed out on every device and can’t sign in again until you restore access. Their records and the audit log stay as they are.</p>
            @if (a.role === 'doctor') {
              <p class="text-small mb-4">
                Patients can no longer book with them.
                @if (upcoming(a.id); as n) { <strong>{{ n }} upcoming {{ n === 1 ? 'booking stays' : 'bookings stay' }} in the hospital’s list</strong>: ask the hospital to contact {{ n === 1 ? 'that patient' : 'those patients' }}. }
              </p>
            }
          }
          <div class="d-flex gap-2 justify-content-end">
            <button type="button" class="btn btn-quiet" (click)="accessFor.set(null)">Cancel</button>
            <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="saveAccess(a)">
              {{ busy() ? 'Saving…' : a.is_active === false ? 'Restore access' : 'Switch off ' + fullName(a) }}
            </button>
          </div>
        </div>
      </aside>
    }

    @if (open()) {
      <div class="sheet-scrim" (click)="close()"></div>
      <aside class="sheet" role="dialog" aria-modal="true" aria-labelledby="au-h" (keydown.escape)="close()">
        <div class="sheet-head">
          <h2 id="au-h">Add doctor or staff</h2>
          <button type="button" class="btn btn-icon btn-ghost" aria-label="Close" (click)="close()"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <form class="sheet-body" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="mb-3">
            <div class="form-label" id="au-type">Account type</div>
            <div class="seg" role="group" aria-labelledby="au-type">
              <button type="button" [attr.aria-pressed]="isDoctor()" (click)="form.controls.role.setValue('doctor')">Doctor</button>
              <button type="button" [attr.aria-pressed]="!isDoctor()" (click)="form.controls.role.setValue('hospital_admin')">Hospital staff</button>
            </div>
            <div class="form-text">{{ isDoctor() ? 'Sees their own queue and sets their weekly hours.' : 'Runs the hospital’s triage, live queue, departments and settings.' }}</div>
          </div>
          <div class="row g-3 mb-3">
            <div class="col-sm-6">
              <label class="form-label" for="au-first">First name</label>
              <input id="au-first" class="form-control" formControlName="first_name" maxlength="60" autocomplete="off" [class.is-invalid]="bad('first_name')" />
              @if (bad('first_name')) { <div class="invalid-feedback d-block">{{ messages.first_name }}</div> }
            </div>
            <div class="col-sm-6">
              <label class="form-label" for="au-last">Last name</label>
              <input id="au-last" class="form-control" formControlName="last_name" maxlength="60" autocomplete="off" [class.is-invalid]="bad('last_name')" />
              @if (bad('last_name')) { <div class="invalid-feedback d-block">{{ messages.last_name }}</div> }
            </div>
          </div>
          @if (isDoctor()) {
            <div class="mb-3">
              <label class="form-label" for="au-title">Title <span class="text-meta">(optional)</span></label>
              <input id="au-title" class="form-control" formControlName="title" maxlength="20" placeholder="Dr." />
            </div>
          }
          <div class="mb-3">
            <label class="form-label" for="au-email">Work email</label>
            <input id="au-email" type="email" class="form-control" formControlName="email" maxlength="254" autocomplete="off" [class.is-invalid]="bad('email')" />
            @if (bad('email')) { <div class="invalid-feedback d-block">{{ messages.email }}</div> }
          </div>
          <div class="mb-3">
            <label class="form-label" for="au-phone">Phone</label>
            <input id="au-phone" type="tel" class="form-control" formControlName="phone_number" maxlength="20" autocomplete="off" [class.is-invalid]="bad('phone_number')" />
            @if (bad('phone_number')) { <div class="invalid-feedback d-block">{{ messages.phone_number }}</div> }
          </div>
          <div class="mb-3">
            <label class="form-label" for="au-hosp">Hospital</label>
            <select id="au-hosp" class="form-select" formControlName="hospital_id" [class.is-invalid]="bad('hospital_id')" (change)="form.controls.department_id.setValue('')">
              <option value="" disabled>Choose a hospital</option>
              @for (h of hospitals(); track h.id) { <option [value]="h.id">{{ h.name }}, {{ h.city }}</option> }
            </select>
            @if (bad('hospital_id')) { <div class="invalid-feedback d-block">{{ messages.hospital_id }}</div> }
          </div>
          @if (isDoctor()) {
            <div class="mb-3">
              <label class="form-label" for="au-dept">Department</label>
              <select id="au-dept" class="form-select" formControlName="department_id" [class.is-invalid]="bad('department_id')">
                <option value="" disabled>{{ departments().length ? 'Choose a department' : 'Choose a hospital first' }}</option>
                @for (d of departments(); track d.id) { <option [value]="d.id">{{ d.name }}</option> }
              </select>
              @if (bad('department_id')) { <div class="invalid-feedback d-block">{{ messages.department_id }}</div> }
            </div>
          }
          <div class="mb-4">
            <label class="form-label" for="au-pw">Temporary password</label>
            <div class="d-flex gap-2">
              <input id="au-pw" type="text" class="form-control" formControlName="password" maxlength="72" autocomplete="new-password" spellcheck="false" [class.is-invalid]="bad('password')" />
              <button type="button" class="btn btn-quiet text-nowrap" (click)="form.controls.password.setValue(newTempPassword())">Generate</button>
            </div>
            @if (bad('password')) {
              <div class="invalid-feedback d-block">{{ messages.password }}</div>
            } @else {
              <div class="form-text">Give it to them in person. They must choose their own password the first time they sign in.</div>
            }
          </div>
          <div class="d-flex gap-2 justify-content-end">
            <button type="button" class="btn btn-quiet" (click)="close()">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Creating…' : (isDoctor() ? 'Create doctor account' : 'Create staff account') }}</button>
          </div>
        </form>
      </aside>
    }
  `,
})
export class AdminUsersPage {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly hs = inject(HospitalService);
  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly label = ROLE_LABEL;

  protected readonly role = signal<RoleFilter>('all');
  protected readonly query = signal('');

  protected readonly filters: { id: RoleFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'patient', label: 'Patients' },
    { id: 'doctor', label: 'Doctors' },
    { id: 'hospital_admin', label: 'Hospital staff' },
    { id: 'system_admin', label: 'Admins' },
  ];

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.db
      .profiles()
      // SOS callers without an account aren't users: they can't sign in.
      .filter((p) => !p.is_guest)
      .filter((p) => this.role() === 'all' || p.role === this.role())
      .filter((p) => !q || [fullName(p), p.email, p.phone_number].join(' ').toLowerCase().includes(q))
      .sort((a, b) => a.last_name.localeCompare(b.last_name));
  });
  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    role: ['doctor' as 'doctor' | 'hospital_admin'],
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    title: ['Dr.'],
    email: ['', [Validators.required, Validators.email]],
    phone_number: ['', [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
    hospital_id: ['', Validators.required],
    department_id: [''],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly isDoctor = computed(() => this.value().role !== 'hospital_admin');

  protected readonly messages: Record<Field, string> = {
    role: 'Choose Doctor or Hospital staff.',
    first_name: 'Enter their first name.',
    last_name: 'Enter their last name.',
    email: 'Enter a valid email address, like name@hospital.ng.',
    phone_number: 'Enter a phone number like 0803 123 4567.',
    hospital_id: 'Choose the hospital they work at.',
    department_id: 'Choose the doctor’s department.',
    password: 'Use at least 8 characters.',
  };

  protected readonly hospitals = computed(() => [...this.db.hospitals()].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly departments = computed(() => {
    const h = this.value().hospital_id;
    return this.db.departments().filter((d) => d.hospital_id === h).sort((a, b) => a.name.localeCompare(b.name));
  });

  protected bad(f: Field): boolean {
    const c = this.form.controls[f];
    const missingDept = f === 'department_id' && this.isDoctor() && !c.value;
    return (c.invalid || missingDept) && (c.touched || this.submitted());
  }

  protected readonly newTempPassword = tempPassword;

  protected readonly editFor = signal<Profile | null>(null);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly editForm = this.fb.group({
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    title: [''],
    phone_number: ['', [Validators.required, Validators.pattern(/^\+?[0-9\s-]{10,16}$/)]],
    hospital_id: ['', Validators.required],
    department_id: [''],
  });
  private readonly editValue = toSignal(this.editForm.valueChanges, { initialValue: this.editForm.getRawValue() });
  protected readonly editDepartments = computed(() => {
    const h = this.editValue().hospital_id;
    return this.db.departments().filter((d) => d.hospital_id === h).sort((a, b) => a.name.localeCompare(b.name));
  });
  private readonly editSubmitted = signal(false);

  protected openEdit(u: Profile): void {
    this.editForm.reset({
      first_name: u.first_name, last_name: u.last_name, title: u.title ?? '', phone_number: u.phone_number,
      hospital_id: u.hospital_id ?? '', department_id: u.department_id ?? '',
    });
    this.editSubmitted.set(false);
    this.editFor.set(u);
  }

  protected editBad(f: 'first_name' | 'last_name' | 'phone_number' | 'hospital_id' | 'department_id'): boolean {
    const c = this.editForm.controls[f];
    const missingDept = f === 'department_id' && this.editFor()?.role === 'doctor' && !c.value;
    return (c.invalid || missingDept) && (c.touched || this.editSubmitted());
  }

  protected async saveEdit(u: Profile): Promise<void> {
    this.editSubmitted.set(true);
    const v = this.editForm.getRawValue();
    if (this.editForm.invalid || (u.role === 'doctor' && !v.department_id) || this.busy()) return;
    this.busy.set(true);
    try {
      await this.auth.updateStaff(u.id, {
        ...v,
        title: u.role === 'doctor' ? v.title : undefined,
        department_id: u.role === 'doctor' ? v.department_id : undefined,
      });
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    } finally {
      this.busy.set(false);
    }
    this.toast.show(`Saved changes to ${v.first_name.trim()} ${v.last_name.trim()}.`, 'success');
    this.editFor.set(null);
  }

  protected readonly accessFor = signal<Profile | null>(null);

  /** Upcoming, live bookings with this doctor. */
  protected upcoming(doctorId: string): number {
    const today = todayISO();
    return this.db.appointments().filter((x) => x.doctor_id === doctorId && x.appointment_date >= today && (x.status === 'scheduled' || x.status === 'confirmed')).length;
  }

  protected async saveAccess(u: Profile): Promise<void> {
    if (this.busy()) return;
    const restore = u.is_active === false;
    this.busy.set(true);
    try {
      await this.auth.setAccountActive(u.id, restore);
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    } finally {
      this.busy.set(false);
    }
    this.toast.show(restore ? `Access restored for ${fullName(u)}.` : `${fullName(u)} is switched off and signed out everywhere.`, 'success');
    this.accessFor.set(null);
  }

  protected readonly resetFor = signal<Profile | null>(null);
  protected readonly resetPw = signal('');
  protected readonly resetErr = signal<string | null>(null);

  protected openReset(u: Profile): void {
    this.resetPw.set('');
    this.resetErr.set(null);
    this.resetFor.set(u);
  }

  protected closeReset(): void {
    this.resetFor.set(null);
  }

  protected async saveReset(): Promise<void> {
    const u = this.resetFor();
    if (!u || this.busy()) return;
    this.busy.set(true);
    try {
      await this.auth.resetStaffPassword(u.id, u.email, this.resetPw());
    } catch (e) {
      this.resetErr.set((e as Error).message);
      return;
    } finally {
      this.busy.set(false);
    }
    this.toast.show(`Password reset for ${fullName(u)}. Give them the new temporary password; they’ll choose their own at next sign-in.`, 'success');
    this.closeReset();
  }

  protected close(): void {
    this.open.set(false);
    this.submitted.set(false);
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    const v = this.form.getRawValue();
    if (this.form.invalid || (v.role === 'doctor' && !v.department_id) || this.busy()) return;
    this.busy.set(true);
    try {
      await this.auth.createStaffAccount({
        ...v,
        department_id: v.role === 'doctor' ? v.department_id : undefined,
        title: v.role === 'doctor' ? v.title : undefined,
      });
    } catch (e) {
      this.toast.show((e as Error).message, 'danger');
      return;
    } finally {
      this.busy.set(false);
    }
    const who = v.role === 'doctor' ? 'Doctor' : 'Staff';
    this.toast.show(`${who} account created for ${v.email}. Give them the temporary password; they’ll choose their own at first sign-in.`, 'success');
    this.form.reset({ role: v.role, first_name: '', last_name: '', title: 'Dr.', email: '', phone_number: '', hospital_id: v.hospital_id, department_id: '', password: '' });
    this.close();
  }

  /** Ten rows per page; back to page 1 when the role or search changes. */
  protected readonly pg = new Paged(() => this.rows(), 10, () => [this.role(), this.query()]);
}
