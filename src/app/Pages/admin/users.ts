import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DbService } from '../../core/services/db.service';
import { HospitalService, fullName, initials } from '../../core/services/hospital.service';
import { ROLE_LABEL, UserRole } from '../../core/models';

type RoleFilter = UserRole | 'all';

/** Pattern 1 — List / Index of accounts. */
@Component({
  selector: 'app-admin-users',
  imports: [DatePipe],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Users</h1>
          <p>Every account and what it can access. Roles are enforced by row level security in the database.</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head flex-wrap">
          <div class="seg" role="group" aria-label="Role">
            @for (r of filters; track r.id) {
              <button type="button" [attr.aria-pressed]="role() === r.id" (click)="role.set(r.id); page.set(0)">{{ r.label }}</button>
            }
          </div>
          <div class="search">
            <i class="bi bi-search" aria-hidden="true"></i>
            <label class="visually-hidden" for="uq">Search users</label>
            <input id="uq" type="search" class="form-control" placeholder="Name, email or phone" [value]="query()"
                   (input)="query.set($any($event.target).value); page.set(0)" />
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
              </tr>
            </thead>
            <tbody>
              @for (u of pageRows(); track u.id) {
                <tr>
                  <td>
                    <div class="d-flex align-items-center gap-2">
                      <span class="avatar">{{ initials(u) }}</span>
                      <span><span class="d-block fw-medium">{{ fullName(u) }}</span><span class="text-meta">{{ u.email }}</span></span>
                    </div>
                  </td>
                  <td>{{ label[u.role] }}</td>
                  <td class="d-none d-md-table-cell">{{ hs.hospital(u.hospital_id)?.name ?? '' }}</td>
                  <td class="d-none d-lg-table-cell tabular">{{ u.phone_number }}</td>
                  <td class="d-none d-lg-table-cell">{{ u.created_at | date: 'd MMM y' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5"><div class="empty"><h3>No users match</h3><p>Try another name, or switch the role filter to All.</p></div></td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="panel-foot d-flex justify-content-between align-items-center gap-2 flex-wrap">
          <span class="text-meta">{{ rows().length }} users, page {{ page() + 1 }} of {{ pages() }}</span>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sm btn-quiet" [disabled]="page() === 0" (click)="page.set(page() - 1)">Previous</button>
            <button type="button" class="btn btn-sm btn-quiet" [disabled]="page() >= pages() - 1" (click)="page.set(page() + 1)">Next</button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class AdminUsersPage {
  private readonly db = inject(DbService);
  protected readonly hs = inject(HospitalService);
  protected readonly fullName = fullName;
  protected readonly initials = initials;
  protected readonly label = ROLE_LABEL;

  protected readonly role = signal<RoleFilter>('all');
  protected readonly query = signal('');
  protected readonly page = signal(0);
  private readonly size = 12;

  protected readonly filters: { id: RoleFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'patient', label: 'Patients' },
    { id: 'doctor', label: 'Doctors' },
    { id: 'hospital_admin', label: 'Hospital admins' },
    { id: 'system_admin', label: 'System admins' },
  ];

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.db
      .profiles()
      .filter((p) => this.role() === 'all' || p.role === this.role())
      .filter((p) => !q || [fullName(p), p.email, p.phone_number].join(' ').toLowerCase().includes(q))
      .sort((a, b) => a.last_name.localeCompare(b.last_name));
  });
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.rows().length / this.size)));
  protected readonly pageRows = computed(() => this.rows().slice(this.page() * this.size, (this.page() + 1) * this.size));
}
