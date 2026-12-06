import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards';
import { Home } from './Pages/home/home';

export const routes: Routes = [
  { path: '', component: Home, title: 'Life-Grid — Modern Healthcare, Records, Appointments & Live Queues' },
  { path: 'hospitals', loadComponent: () => import('./Pages/carely/hospitals').then((m) => m.CarelyHospitalsPage), title: 'Find a Hospital | Life-Grid' },
  { path: 'doctors', loadComponent: () => import('./Pages/carely/doctors').then((m) => m.CarelyDoctorsPage), title: 'Our Doctors | Life-Grid' },
  { path: 'records', loadComponent: () => import('./Pages/carely/records').then((m) => m.CarelyRecordsPage), title: 'Medical Records | Life-Grid' },
  { path: 'vaccinations', loadComponent: () => import('./Pages/carely/vaccinations').then((m) => m.CarelyVaccinationsPage), title: 'Vaccination Tracker | Life-Grid' },
  { path: 'medications', loadComponent: () => import('./Pages/carely/medications').then((m) => m.CarelyMedicationsPage), title: 'Medication Tracker | Life-Grid' },
  { path: 'blog', loadComponent: () => import('./Pages/carely/blog').then((m) => m.CarelyBlogPage), title: 'Health Blog | Life-Grid' },
  { path: 'consult', loadComponent: () => import('./Pages/carely/consult').then((m) => m.CarelyConsultPage), title: 'Video Consultation | Life-Grid' },

  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./Pages/auth/login').then((m) => m.LoginPage), title: 'Sign in | Life-Grid' },
  { path: 'register', canActivate: [guestGuard], loadComponent: () => import('./Pages/auth/register').then((m) => m.RegisterPage), title: 'Create account | Life-Grid' },
  { path: 'display/:hospitalId', loadComponent: () => import('./Pages/display/display').then((m) => m.DisplayPage), title: 'Waiting room | Life-Grid' },

  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.ShellComponent),
    children: [
      {
        path: 'patient',
        canActivate: [roleGuard('patient')],
        children: [
          { path: '', loadComponent: () => import('./Pages/patient/dashboard').then((m) => m.PatientDashboard), title: 'Overview | Life-Grid' },
          { path: 'book', loadComponent: () => import('./Pages/patient/book').then((m) => m.BookPage), title: 'Book appointment | Life-Grid' },
          { path: 'appointments', loadComponent: () => import('./Pages/patient/appointments').then((m) => m.AppointmentsPage), title: 'My appointments | Life-Grid' },
          { path: 'appointments/:id', loadComponent: () => import('./Pages/patient/appointment-detail').then((m) => m.AppointmentDetailPage), title: 'Appointment | Life-Grid' },
          { path: 'emergency', loadComponent: () => import('./Pages/patient/emergency').then((m) => m.EmergencyPage), title: 'Emergency help | Life-Grid' },
          { path: 'emergency/:id', loadComponent: () => import('./Pages/patient/emergency-status').then((m) => m.EmergencyStatusPage), title: 'Emergency request | Life-Grid' },
          { path: 'profile', loadComponent: () => import('./Pages/patient/profile').then((m) => m.ProfilePage), title: 'Profile | Life-Grid' },
        ],
      },
      {
        path: 'doctor',
        canActivate: [roleGuard('doctor')],
        children: [
          { path: '', loadComponent: () => import('./Pages/doctor/consult-desk').then((m) => m.ConsultDeskPage), title: 'Consult desk | Life-Grid' },
          { path: 'schedule', loadComponent: () => import('./Pages/doctor/schedule').then((m) => m.SchedulePage), title: 'My schedule | Life-Grid' },
        ],
      },
      {
        path: 'hospital',
        canActivate: [roleGuard('hospital_admin')],
        children: [
          { path: '', loadComponent: () => import('./Pages/hospital/overview').then((m) => m.HospitalOverviewPage), title: 'Overview | Life-Grid' },
          { path: 'triage', loadComponent: () => import('./Pages/hospital/triage').then((m) => m.TriagePage), title: 'Emergency triage | Life-Grid' },
          { path: 'queue', loadComponent: () => import('./Pages/hospital/queue').then((m) => m.LiveQueuePage), title: 'Live queue | Life-Grid' },
          { path: 'departments', loadComponent: () => import('./Pages/hospital/departments').then((m) => m.DepartmentsPage), title: 'Departments | Life-Grid' },
          { path: 'analytics', loadComponent: () => import('./Pages/hospital/analytics').then((m) => m.AnalyticsPage), title: 'Analytics | Life-Grid' },
          { path: 'settings', loadComponent: () => import('./Pages/hospital/settings').then((m) => m.FacilitySettingsPage), title: 'Facility settings | Life-Grid' },
        ],
      },
      {
        path: 'admin',
        canActivate: [roleGuard('system_admin')],
        children: [
          { path: '', loadComponent: () => import('./Pages/admin/overview').then((m) => m.AdminOverviewPage), title: 'Platform overview | Life-Grid' },
          { path: 'hospitals', loadComponent: () => import('./Pages/admin/hospitals').then((m) => m.AdminHospitalsPage), title: 'Hospitals | Life-Grid' },
          { path: 'users', loadComponent: () => import('./Pages/admin/users').then((m) => m.AdminUsersPage), title: 'Users | Life-Grid' },
          { path: 'audit', loadComponent: () => import('./Pages/admin/audit').then((m) => m.AuditLogPage), title: 'Audit log | Life-Grid' },
        ],
      },
    ],
  },

  { path: '**', loadComponent: () => import('./Pages/not-found').then((m) => m.NotFoundPage), title: 'Page not found | Life-Grid' },
];
