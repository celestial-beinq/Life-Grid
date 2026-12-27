// Domain models — mirror the Chapter 3 data dictionary (3.6.2) so the
// in-browser store can be swapped for Supabase tables without UI changes.

export type UserRole = 'patient' | 'doctor' | 'hospital_admin' | 'system_admin';

export interface Profile {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string;
  role: UserRole;
  /** Patients only: booking for themselves or for someone they care for. */
  account_type?: 'self' | 'caregiver';
  /** Staff only: the facility this account belongs to. */
  hospital_id?: string;
  /** Doctors only. */
  department_id?: string;
  title?: string;
  /**
   * Created by the public SOS button for someone without an account: holds
   * the caller's name and phone so staff can call back. Has no password, so
   * it can't sign in, and it never blocks a real account using the same phone.
   */
  is_guest?: boolean;
  /** Set when an admin created the account: the person must choose their own password. */
  must_change_password?: boolean;
  /** False once an admin switches the account off: it can't read or change anything. */
  is_active?: boolean;
  created_at: string;
}

export interface Hospital {
  id: string;
  name: string;
  address: string;
  city: string;
  /** Local government area (see core/lga.ts). Missing on hospitals listed before LGAs existed. */
  lga?: string;
  latitude: number;
  longitude: number;
  emergency_phone: string;
  is_intake_active: boolean;
  beds_total: number;
  beds_available: number;
  icu_available: number;
  /** When staff last set or confirmed the bed count. Missing if they haven't since this was tracked. */
  beds_updated_at?: string;
  created_at: string;
}

export interface Department {
  id: string;
  hospital_id: string;
  name: string;
  code: string;
  created_at: string;
}

export interface DoctorSchedule {
  id: string;
  doctor_id: string;
  /** 0 = Sunday … 6 = Saturday */
  day_of_week: number;
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  slot_duration_minutes: number;
}

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';

export interface Appointment {
  id: string;
  patient_id: string;
  hospital_id: string;
  department_id: string;
  doctor_id: string;
  appointment_date: string; // YYYY-MM-DD
  appointment_time: string; // HH:mm
  status: AppointmentStatus;
  booking_reference: string;
  reason: string;
  created_at: string;
}

export type EmergencyStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';
export type Severity = 'critical' | 'urgent' | 'standard';

export interface EmergencyRequest {
  id: string;
  reference: string;
  patient_id: string;
  hospital_id: string;
  triage_category: string;
  severity: Severity;
  symptoms: string;
  patient_lat: number;
  patient_lng: number;
  status: EmergencyStatus;
  refusal_reason?: string;
  token_code?: string;
  /** Set when this request was re-routed after another facility declined. */
  referred_from_id?: string;
  /** Sent from the public SOS button, without signing in. */
  via_sos?: boolean;
  /** SOS only: raised by someone on the patient's behalf. */
  on_behalf?: boolean;
  /** SOS only: landmark or address the caller typed, to find them. */
  caller_landmark?: string;
  created_at: string;
  decided_at?: string;
}

export type QueueStatus = 'waiting' | 'called' | 'in_consultation' | 'completed' | 'no_show';
export type QueueType = 'regular' | 'emergency';

export interface QueueEntry {
  id: string;
  hospital_id: string;
  department_id?: string;
  doctor_id?: string;
  appointment_id?: string;
  emergency_id?: string;
  patient_id: string;
  token_code: string;
  queue_type: QueueType;
  token_number: number;
  /** Line order; defaults to token_number, bumped when a patient is moved to the back. */
  sort_key?: number;
  queue_date: string;
  status: QueueStatus;
  call_count: number;
  checked_in_at: string;
  called_at?: string;
  started_at?: string;
  completed_at?: string;
  notes?: string;
}

export type Channel = 'in_app' | 'sms' | 'email';

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  channels: Channel[];
  read: boolean;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  actor_id: string;
  action: string;
  entity: 'appointment' | 'emergency' | 'queue' | 'hospital' | 'profile' | 'system';
  entity_id: string;
  detail: string;
  created_at: string;
}

export interface DbState {
  profiles: Profile[];
  hospitals: Hospital[];
  departments: Department[];
  schedules: DoctorSchedule[];
  appointments: Appointment[];
  emergencies: EmergencyRequest[];
  queues: QueueEntry[];
  notifications: AppNotification[];
  audit: AuditEntry[];
}

export const ROLE_LABEL: Record<UserRole, string> = {
  patient: 'Patient',
  doctor: 'Doctor',
  hospital_admin: 'Hospital staff',
  system_admin: 'Admin',
};

export const ROLE_HOME: Record<UserRole, string> = {
  patient: '/patient',
  doctor: '/doctor',
  hospital_admin: '/hospital',
  system_admin: '/admin',
};

export const TRIAGE_CATEGORIES = [
  { id: 'cardiac', label: 'Chest pain or heart', hint: 'Chest pressure, palpitations, fainting' },
  { id: 'breathing', label: 'Breathing difficulty', hint: 'Shortness of breath, choking, asthma attack' },
  { id: 'trauma', label: 'Injury or accident', hint: 'Road accident, fall, deep cut, burns' },
  { id: 'stroke', label: 'Stroke signs', hint: 'Face drooping, arm weakness, slurred speech' },
  { id: 'obstetric', label: 'Pregnancy emergency', hint: 'Bleeding, labour complications' },
  { id: 'paediatric', label: 'Sick child', hint: 'High fever, seizure, dehydration' },
  { id: 'poisoning', label: 'Poisoning or overdose', hint: 'Swallowed chemicals, drug reaction' },
  { id: 'other', label: 'Something else', hint: 'Describe it below' },
] as const;

export const DECLINE_REASONS = [
  'No ICU beds available',
  'No emergency beds available',
  'Required specialist not on duty',
  'Theatre unavailable',
  'Diagnostic equipment out of service',
];
