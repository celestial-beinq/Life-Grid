import {
  Appointment,
  AuditEntry,
  DbState,
  Department,
  DoctorSchedule,
  EmergencyRequest,
  Hospital,
  Profile,
  QueueEntry,
} from './models';
import { addDays, pad, todayISO } from './utils';
import { hashPassword } from './crypto';

export const DB_VERSION = 8;
export const DEMO_PASSWORD = 'demo1234';

/** Deterministic PRNG so demo history looks the same on every reset. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const DEPT_CATALOG: Record<string, string> = {
  GEN: 'General Medicine',
  PED: 'Paediatrics',
  CAR: 'Cardiology',
  OBG: 'Obstetrics & Gynaecology',
  RAD: 'Radiology',
  LAB: 'Laboratory Services',
};

export function buildSeed(): DbState {
  const now = new Date();
  const today = todayISO(now);
  const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60000).toISOString();
  const created = iso(60 * 24 * 90);
  const rand = rng(42);

  const hospitals: Hospital[] = [
    // Lagos
    {
      id: 'h-lagos-island', name: 'Lagos Island General Hospital', address: '1–3 Broad Street, Lagos Island',
      city: 'Lagos', latitude: 6.4531, longitude: 3.3958, emergency_phone: '+234 803 510 4100',
      is_intake_active: true, beds_total: 54, beds_available: 8, icu_available: 2, created_at: created,
    },
    {
      id: 'h-ikeja-metro', name: 'Ikeja Metropolitan Medical Centre', address: '42 Obafemi Awolowo Way, Ikeja',
      city: 'Lagos', latitude: 6.6018, longitude: 3.3515, emergency_phone: '+234 806 720 8812',
      is_intake_active: true, beds_total: 40, beds_available: 10, icu_available: 3, created_at: created,
    },
    {
      id: 'h-victoria-crest', name: 'Victoria Island Specialist Hospital', address: '18 Adeola Odeku Street, Victoria Island',
      city: 'Lagos', latitude: 6.4281, longitude: 3.4219, emergency_phone: '+234 809 340 5510',
      is_intake_active: true, beds_total: 32, beds_available: 4, icu_available: 1, created_at: created,
    },
    {
      id: 'h-surulere-care', name: 'Surulere Community Hospital', address: '25 Bode Thomas Street, Surulere',
      city: 'Lagos', latitude: 6.4969, longitude: 3.3563, emergency_phone: '+234 802 618 3904',
      is_intake_active: true, beds_total: 28, beds_available: 6, icu_available: 1, created_at: created,
    },
    {
      id: 'h-lekki-coast', name: 'Lekki Coastal Hospital & Trauma', address: '12 Admiralty Way, Lekki Phase 1',
      city: 'Lagos', latitude: 6.4474, longitude: 3.4723, emergency_phone: '+234 805 442 7730',
      is_intake_active: true, beds_total: 24, beds_available: 3, icu_available: 1, created_at: created,
    },
    {
      id: 'h-yaba-central', name: 'Yaba Central Hospital', address: '104 Herbert Macaulay Way, Yaba',
      city: 'Lagos', latitude: 6.5095, longitude: 3.3711, emergency_phone: '+234 807 812 1905',
      is_intake_active: false, beds_total: 20, beds_available: 0, icu_available: 0, created_at: created,
    },

    // Abuja
    {
      id: 'h-wuse-teaching', name: 'Wuse Central Teaching Hospital', address: '88 Aminu Kano Crescent, Wuse II',
      city: 'Abuja', latitude: 9.0778, longitude: 7.4792, emergency_phone: '+234 803 612 9400',
      is_intake_active: true, beds_total: 50, beds_available: 9, icu_available: 3, created_at: created,
    },
    {
      id: 'h-garki-specialist', name: 'Garki Specialist Medical Centre', address: 'Tafawa Balewa Way, Area 3, Garki',
      city: 'Abuja', latitude: 9.0338, longitude: 7.4882, emergency_phone: '+234 806 490 2180',
      is_intake_active: true, beds_total: 34, beds_available: 7, icu_available: 2, created_at: created,
    },
    {
      id: 'h-maitama-valley', name: 'Maitama Valley Hospital', address: '19 Ibrahim Babangida Way, Maitama',
      city: 'Abuja', latitude: 9.0865, longitude: 7.4951, emergency_phone: '+234 809 531 6074',
      is_intake_active: true, beds_total: 28, beds_available: 4, icu_available: 1, created_at: created,
    },
    {
      id: 'h-gwarinpa-general', name: 'Gwarinpa General Hospital', address: '3rd Avenue, Gwarinpa Estate',
      city: 'Abuja', latitude: 9.1086, longitude: 7.4045, emergency_phone: '+234 802 745 3319',
      is_intake_active: false, beds_total: 26, beds_available: 0, icu_available: 0, created_at: created,
    },
    {
      id: 'h-asokoro-hilltop', name: 'Asokoro Hilltop Hospital', address: '11 Yakubu Gowon Crescent, Asokoro',
      city: 'Abuja', latitude: 9.0434, longitude: 7.5245, emergency_phone: '+234 805 219 8840',
      is_intake_active: true, beds_total: 22, beds_available: 5, icu_available: 1, created_at: created,
    },

    // Port Harcourt
    {
      id: 'h-rivers-crest', name: 'Rivers Crest Teaching Hospital', address: 'East-West Road, Alakahia',
      city: 'Port Harcourt', latitude: 4.896, longitude: 6.923, emergency_phone: '+234 803 410 2200',
      is_intake_active: true, beds_total: 48, beds_available: 6, icu_available: 1, created_at: created,
    },
    {
      id: 'h-garden-city', name: 'Garden City Specialist Hospital', address: '14 Aba Road, Old GRA',
      city: 'Port Harcourt', latitude: 4.784, longitude: 7.009, emergency_phone: '+234 806 551 9031',
      is_intake_active: true, beds_total: 30, beds_available: 9, icu_available: 3, created_at: created,
    },
    {
      id: 'h-trans-amadi', name: 'Trans-Amadi Medical Centre', address: 'Plot 7 Trans-Amadi Industrial Layout',
      city: 'Port Harcourt', latitude: 4.815, longitude: 7.045, emergency_phone: '+234 809 220 7714',
      is_intake_active: true, beds_total: 22, beds_available: 4, icu_available: 0, created_at: created,
    },
    {
      id: 'h-rumuokoro', name: 'Rumuokoro General Hospital', address: 'Ikwerre Road, Rumuokoro',
      city: 'Port Harcourt', latitude: 4.865, longitude: 6.999, emergency_phone: '+234 802 117 4408',
      is_intake_active: true, beds_total: 36, beds_available: 11, icu_available: 2, created_at: created,
    },
    {
      id: 'h-eleme', name: 'Eleme Community Hospital', address: 'Refinery Road, Eleme',
      city: 'Port Harcourt', latitude: 4.793, longitude: 7.118, emergency_phone: '+234 805 990 3321',
      is_intake_active: false, beds_total: 14, beds_available: 0, icu_available: 0, created_at: created,
    },
    {
      id: 'h-borokiri', name: 'Borokiri Mission Hospital', address: '3 Harbour Road, Borokiri',
      city: 'Port Harcourt', latitude: 4.756, longitude: 7.04, emergency_phone: '+234 807 330 6650',
      is_intake_active: true, beds_total: 18, beds_available: 3, icu_available: 1, created_at: created,
    },
  ];

  const deptPlan: Record<string, string[]> = {
    'h-lagos-island': ['GEN', 'PED', 'CAR', 'OBG', 'RAD', 'LAB'],
    'h-ikeja-metro': ['GEN', 'PED', 'CAR', 'OBG', 'RAD'],
    'h-victoria-crest': ['GEN', 'CAR', 'OBG', 'LAB'],
    'h-surulere-care': ['GEN', 'PED', 'OBG'],
    'h-lekki-coast': ['GEN', 'PED', 'RAD', 'LAB'],
    'h-yaba-central': ['GEN', 'LAB'],
    'h-wuse-teaching': ['GEN', 'PED', 'CAR', 'OBG', 'RAD', 'LAB'],
    'h-garki-specialist': ['GEN', 'CAR', 'OBG', 'RAD'],
    'h-maitama-valley': ['GEN', 'PED', 'CAR'],
    'h-gwarinpa-general': ['GEN', 'PED', 'LAB'],
    'h-asokoro-hilltop': ['GEN', 'OBG', 'RAD', 'LAB'],
    'h-rivers-crest': ['GEN', 'PED', 'CAR', 'OBG', 'RAD', 'LAB'],
    'h-garden-city': ['GEN', 'CAR', 'OBG'],
    'h-trans-amadi': ['GEN', 'PED', 'LAB'],
    'h-rumuokoro': ['GEN', 'PED', 'OBG', 'RAD'],
    'h-eleme': ['GEN'],
    'h-borokiri': ['GEN', 'PED'],
  };

  const departments: Department[] = [];
  for (const h of hospitals) {
    for (const code of deptPlan[h.id]) {
      departments.push({
        id: `d-${h.id.slice(2)}-${code.toLowerCase()}`,
        hospital_id: h.id,
        name: DEPT_CATALOG[code],
        code,
        created_at: created,
      });
    }
  }

  // ---- People -----------------------------------------------------------
  const profiles: Profile[] = [
    {
      id: 'u-ada', first_name: 'Ada', last_name: 'Okafor', email: 'patient@lifegrid.ng',
      phone_number: '+234 803 000 1101', role: 'patient', created_at: created,
    },
    {
      id: 'u-dr-bakare', first_name: 'Tunde', last_name: 'Bakare', email: 'doctor@lifegrid.ng',
      phone_number: '+234 803 000 2201', role: 'doctor', title: 'Dr.',
      hospital_id: 'h-rivers-crest', department_id: 'd-rivers-crest-gen', created_at: created,
    },
    {
      id: 'u-ngozi', first_name: 'Ngozi', last_name: 'Eze', email: 'triage@lifegrid.ng',
      phone_number: '+234 803 000 3301', role: 'hospital_admin', hospital_id: 'h-rivers-crest', created_at: created,
    },
    {
      id: 'u-sysadmin', first_name: 'Ibrahim', last_name: 'Musa', email: 'admin@lifegrid.ng',
      phone_number: '+234 803 000 4401', role: 'system_admin', created_at: created,
    },
  ];

  const doctorNames = [
    ['Chioma', 'Nwachukwu'], ['Babajide', 'Ogunleye'], ['Tamunosiki', 'Briggs'], ['Halima', 'Abubakar'],
    ['Ifeanyi', 'Okeke'], ['Ebiere', 'Dappa'], ['Olumide', 'Fashola'], ['Amaka', 'Obi'], ['Sotonye', 'Harry'],
    ['Yusuf', 'Garba'], ['Ijeoma', 'Uzor'], ['Kunle', 'Adebayo'], ['Ibiere', 'Wokoma'], ['Nkechi', 'Ani'],
    ['Femi', 'Ojo'], ['Data', 'Amachree'], ['Uche', 'Madu'], ['Grace', 'Etim'], ['Bisola', 'Akande'],
    ['Precious', 'Ogbonna'],
  ];
  let nameIdx = 0;
  for (const d of departments) {
    const count = d.id === 'd-rivers-crest-gen' ? 1 : d.hospital_id === 'h-rivers-crest' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      // Pair first and last names on a rotating offset so no two doctors share a full name.
      const n = doctorNames.length;
      const first = doctorNames[nameIdx % n][0];
      const last = doctorNames[(nameIdx + Math.floor(nameIdx / n) * 7) % n][1];
      nameIdx++;
      const suffix = nameIdx > n * n ? String(nameIdx) : '';
      profiles.push({
        id: `u-doc-${nameIdx}`, first_name: first, last_name: last,
        email: `${first.toLowerCase()}.${last.toLowerCase()}${suffix}@lifegrid.ng`,
        phone_number: `+234 80${nameIdx % 10} 555 ${pad(nameIdx, 4)}`, role: 'doctor', title: 'Dr.',
        hospital_id: d.hospital_id, department_id: d.id, created_at: created,
      });
    }
  }

  const patientNames = [
    ['Chinedu', 'Nwosu'], ['Ibiye', 'George'], ['Emeka', 'Obi'], ['Blessing', 'Amadi'], ['Kelechi', 'Uche'],
    ['Boma', 'Jack'], ['Fatima', 'Bello'], ['Segun', 'Adeyemi'], ['Tari', 'Ekiyor'], ['Ese', 'Okoro'],
    ['Obinna', 'Eze'], ['Rukayat', 'Lawal'],
  ];
  const patients = patientNames.map(([f, l], i): Profile => ({
    id: `u-pt-${i + 1}`, first_name: f, last_name: l, email: `${f.toLowerCase()}@example.ng`,
    phone_number: `+234 81${i % 10} 220 ${pad(i + 1, 4)}`, role: 'patient', created_at: created,
  }));
  profiles.push(...patients);

  const doctors = profiles.filter((p) => p.role === 'doctor');
  /**
   * `days` from today, moved onto a Monday–Friday (every doctor's working days),
   * stepping in the same direction, so seeded bookings never land on a day off
   * whatever weekday the demo is seeded on.
   */
  const workday = (days: number): string => {
    const step = days < 0 ? -1 : 1;
    let d = addDays(today, days);
    while ([0, 6].includes(new Date(d + 'T00:00:00').getDay())) d = addDays(d, step);
    return d;
  };
  const schedules: DoctorSchedule[] = [];
  for (const doc of doctors) {
    for (const day of [1, 2, 3, 4, 5]) {
      schedules.push({
        id: `s-${doc.id}-${day}`, doctor_id: doc.id, day_of_week: day,
        start_time: '08:00', end_time: day === 5 ? '13:00' : '15:00', slot_duration_minutes: 20,
      });
    }
    if (doc.id === 'u-dr-bakare') {
      schedules.push({
        id: `s-${doc.id}-6`, doctor_id: doc.id, day_of_week: 6,
        start_time: '09:00', end_time: '12:00', slot_duration_minutes: 20,
      });
    }
  }

  // ---- Appointments + today's live queue at Rivers Crest ------------------
  const appointments: Appointment[] = [];
  const queues: QueueEntry[] = [];
  const emergencies: EmergencyRequest[] = [];
  let aptSeq = 8600; // starts above the fixed APT-8492 used for Ada's booking today
  const ref = () => `APT-${++aptSeq}`;

  const H1 = 'h-rivers-crest';
  const GEN = 'd-rivers-crest-gen';
  const BAKARE = 'u-dr-bakare';

  // Today: Bakare's hospital in progress.
  const todayPlan: { p: string; time: string; status: QueueEntry['status']; checkedMinsAgo: number; reason: string }[] = [
    { p: 'u-pt-3', time: '08:00', status: 'completed', checkedMinsAgo: 150, reason: 'Persistent cough for two weeks' },
    { p: 'u-pt-4', time: '08:20', status: 'completed', checkedMinsAgo: 140, reason: 'Blood pressure review' },
    { p: 'u-pt-5', time: '08:40', status: 'completed', checkedMinsAgo: 120, reason: 'Malaria symptoms, fever at night' },
    { p: 'u-pt-6', time: '09:00', status: 'in_consultation', checkedMinsAgo: 95, reason: 'Follow-up on lab results' },
    { p: 'u-pt-7', time: '09:20', status: 'waiting', checkedMinsAgo: 70, reason: 'Recurring headaches' },
    { p: 'u-pt-8', time: '09:40', status: 'waiting', checkedMinsAgo: 52, reason: 'Diabetes medication review' },
    { p: 'u-pt-9', time: '10:00', status: 'waiting', checkedMinsAgo: 30, reason: 'Stomach pain after meals' },
  ];
  todayPlan.forEach((row, i) => {
    const aptId = `a-today-${i}`;
    appointments.push({
      id: aptId, patient_id: row.p, hospital_id: H1, department_id: GEN, doctor_id: BAKARE,
      appointment_date: today, appointment_time: row.time,
      status: row.status === 'completed' ? 'completed' : 'confirmed',
      booking_reference: ref(), reason: row.reason, created_at: iso(60 * 24 * 3),
    });
    const n = i + 1;
    queues.push({
      id: `q-today-${i}`, hospital_id: H1, department_id: GEN, doctor_id: BAKARE, appointment_id: aptId,
      patient_id: row.p, token_code: `REG-${pad(n)}`, queue_type: 'regular', token_number: n, queue_date: today,
      status: row.status, call_count: row.status === 'waiting' ? 0 : 1, checked_in_at: iso(row.checkedMinsAgo),
      called_at: row.status === 'in_consultation' ? iso(8) : row.status !== 'waiting' ? iso(row.checkedMinsAgo - 15) : undefined,
      started_at: row.status === 'in_consultation' ? iso(6) : row.status !== 'waiting' ? iso(row.checkedMinsAgo - 17) : undefined,
      completed_at: row.status === 'completed' ? iso(row.checkedMinsAgo - 31) : undefined,
      notes: row.status === 'completed' ? 'Reviewed. Prescription issued; return in 2 weeks if no improvement.' : undefined,
    });
  });

  // Ada: booked today with Bakare, not yet checked in.
  appointments.push({
    id: 'a-ada-today', patient_id: 'u-ada', hospital_id: H1, department_id: GEN, doctor_id: BAKARE,
    appointment_date: today, appointment_time: '10:40', status: 'confirmed', booking_reference: 'APT-8492',
    reason: 'Dizziness and tiredness for about a week', created_at: iso(60 * 24 * 2),
  });
  // Ada: upcoming and past.
  const pedDoc = doctors.find((d) => d.department_id === 'd-rivers-crest-ped')!;
  appointments.push({
    id: 'a-ada-next', patient_id: 'u-ada', hospital_id: H1, department_id: 'd-rivers-crest-ped', doctor_id: pedDoc.id,
    appointment_date: workday(6), appointment_time: '11:20', status: 'scheduled', booking_reference: ref(),
    reason: 'Routine check for my daughter (age 4)', created_at: iso(60 * 5),
  });
  const gcDoc = doctors.find((d) => d.department_id === 'd-garden-city-car')!;
  appointments.push(
    {
      id: 'a-ada-past1', patient_id: 'u-ada', hospital_id: 'h-garden-city', department_id: 'd-garden-city-car',
      doctor_id: gcDoc.id, appointment_date: workday(-21), appointment_time: '09:40', status: 'completed',
      booking_reference: ref(), reason: 'Palpitations', created_at: iso(60 * 24 * 25),
    },
    {
      id: 'a-ada-past2', patient_id: 'u-ada', hospital_id: H1, department_id: GEN, doctor_id: BAKARE,
      appointment_date: workday(-48), appointment_time: '13:00', status: 'cancelled',
      booking_reference: ref(), reason: 'Annual check-up', created_at: iso(60 * 24 * 55),
    },
  );

  // An emergency already accepted this morning, now waiting as EMG-001.
  emergencies.push({
    id: 'e-am-1', reference: 'ER-20417', patient_id: 'u-pt-10', hospital_id: H1, triage_category: 'trauma',
    severity: 'urgent', symptoms: 'Motorbike accident on East-West Road. Deep cut on left leg, bleeding controlled with cloth.',
    patient_lat: 4.889, patient_lng: 6.94, status: 'accepted', token_code: 'EMG-001',
    created_at: iso(48), decided_at: iso(46),
  });
  queues.push({
    id: 'q-emg-1', hospital_id: H1, emergency_id: 'e-am-1', patient_id: 'u-pt-10', token_code: 'EMG-001',
    queue_type: 'emergency', token_number: 1, queue_date: today, status: 'waiting', call_count: 0,
    checked_in_at: iso(25),
  });

  // Live, pending emergency for the triage desk.
  emergencies.push({
    id: 'e-live-1', reference: 'ER-20431', patient_id: 'u-pt-1', hospital_id: H1, triage_category: 'breathing',
    severity: 'critical', symptoms: 'Father (62) struggling to breathe, lips look bluish. Known asthmatic, inhaler not helping.',
    patient_lat: 4.871, patient_lng: 6.958, status: 'pending', created_at: iso(2),
  });

  // ---- Today's live queues at the other hospitals (one GP hospital each) ----
  // Gives every city a realistic morning: some seen, one in the room, one being
  // called, people waiting, the odd emergency token. Deterministic per reset.
  const reasons = [
    'Fever and body aches', 'Blood pressure check', 'Cough for a week', 'Follow-up on test results', 'Headache and dizziness',
    'Stomach pain', 'Diabetes review', 'Skin rash', 'Back pain', 'Antenatal check', 'Sore throat', 'Joint pain',
  ];
  const others = hospitals.filter((h) => h.id !== H1 && h.is_intake_active);
  others.forEach((h, hi) => {
    const gen = departments.find((d) => d.hospital_id === h.id && d.code === 'GEN');
    const doc = gen && doctors.find((d) => d.department_id === gen.id);
    if (!gen || !doc) return;
    const seen = 2 + Math.floor(rand() * 4);
    const waiting = 2 + Math.floor(rand() * 5);
    const calledNow = rand() < 0.45;
    const plan: QueueEntry['status'][] = [
      ...Array<QueueEntry['status']>(seen).fill('completed'),
      'in_consultation',
      ...(calledNow ? (['called'] as QueueEntry['status'][]) : []),
      ...Array<QueueEntry['status']>(waiting).fill('waiting'),
    ];
    let minsAgo = 40 + plan.length * 14;
    plan.forEach((status, i) => {
      const pt = patients[(hi * 3 + i) % patients.length];
      const n = i + 1;
      const aptId = `a-live-${h.id}-${n}`;
      minsAgo -= 8 + Math.floor(rand() * 8);
      const checkIn = Math.max(4, minsAgo);
      appointments.push({
        id: aptId, patient_id: pt.id, hospital_id: h.id, department_id: gen.id, doctor_id: doc.id,
        appointment_date: today, appointment_time: `${String(8 + Math.floor(i / 3)).padStart(2, '0')}:${String((i % 3) * 20).padStart(2, '0')}`,
        status: status === 'completed' ? 'completed' : 'confirmed', booking_reference: ref(),
        reason: reasons[(hi + i) % reasons.length], created_at: iso(60 * 24 * 2),
      });
      queues.push({
        id: `q-live-${h.id}-${n}`, hospital_id: h.id, department_id: gen.id, doctor_id: doc.id, appointment_id: aptId,
        patient_id: pt.id, token_code: `REG-${pad(n)}`, queue_type: 'regular', token_number: n, queue_date: today,
        status, call_count: status === 'waiting' ? 0 : 1, checked_in_at: iso(checkIn),
        called_at: status === 'called' ? iso(2) : status === 'in_consultation' ? iso(9) : status === 'completed' ? iso(checkIn - 12) : undefined,
        started_at: status === 'in_consultation' ? iso(7) : status === 'completed' ? iso(checkIn - 13) : undefined,
        completed_at: status === 'completed' ? iso(checkIn - 26) : undefined,
      });
    });
    // Roughly one in three hospitals also has an emergency token waiting.
    if (hi % 3 === 0) {
      queues.push({
        id: `q-live-emg-${h.id}`, hospital_id: h.id, patient_id: patients[(hi + 5) % patients.length].id, token_code: 'EMG-001',
        queue_type: 'emergency', token_number: 1, queue_date: today, status: 'waiting', call_count: 0, checked_in_at: iso(11),
      });
    }
  });

  // ---- 14 days of history for analytics -------------------------------
  for (let day = 1; day <= 14; day++) {
    const date = addDays(today, -day);
    const dow = new Date(date + 'T00:00:00').getDay();
    if (dow === 0) continue;
    const volume = dow === 6 ? 8 : 16 + Math.floor(rand() * 14);
    for (let i = 0; i < volume; i++) {
      const dept = departments.filter((d) => d.hospital_id === H1)[Math.floor(rand() * 6)];
      const doc = doctors.find((d) => d.department_id === dept.id)!;
      const startHour = 8 + Math.floor(rand() * 6.5);
      const checkIn = new Date(`${date}T${String(startHour).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`);
      const wait = 15 + Math.floor(rand() * (startHour < 11 ? 70 : 45));
      const consult = 8 + Math.floor(rand() * 18);
      const noShow = rand() < 0.07;
      const pt = patients[Math.floor(rand() * patients.length)];
      queues.push({
        id: `q-h-${day}-${i}`, hospital_id: H1, department_id: dept.id, doctor_id: doc.id, patient_id: pt.id,
        token_code: `REG-${pad(i + 1)}`, queue_type: 'regular', token_number: i + 1, queue_date: date,
        status: noShow ? 'no_show' : 'completed', call_count: noShow ? 2 : 1,
        checked_in_at: checkIn.toISOString(),
        called_at: new Date(checkIn.getTime() + wait * 60000).toISOString(),
        started_at: new Date(checkIn.getTime() + (wait + 2) * 60000).toISOString(),
        completed_at: noShow ? undefined : new Date(checkIn.getTime() + (wait + 2 + consult) * 60000).toISOString(),
      });
    }
    const emCount = Math.floor(rand() * 4);
    for (let e = 0; e < emCount; e++) {
      const accepted = rand() < 0.68;
      const cats = ['trauma', 'cardiac', 'breathing', 'obstetric', 'paediatric', 'stroke'];
      const t = new Date(`${date}T${String(7 + Math.floor(rand() * 14)).padStart(2, '0')}:15:00`);
      emergencies.push({
        id: `e-h-${day}-${e}`, reference: `ER-${19000 + day * 10 + e}`, patient_id: patients[(day + e) % patients.length].id,
        hospital_id: H1, triage_category: cats[Math.floor(rand() * cats.length)],
        severity: rand() < 0.3 ? 'critical' : 'urgent', symptoms: 'Recorded in history.',
        patient_lat: 4.88, patient_lng: 6.95, status: accepted ? 'accepted' : 'declined',
        refusal_reason: accepted ? undefined : 'No ICU beds available',
        token_code: accepted ? `EMG-${pad(e + 1)}` : undefined,
        created_at: t.toISOString(), decided_at: new Date(t.getTime() + (1 + Math.floor(rand() * 6)) * 60000).toISOString(),
      });
    }
  }

  const audit: AuditEntry[] = [
    { id: 'au-1', actor_id: 'u-ngozi', action: 'Accepted emergency', entity: 'emergency', entity_id: 'e-am-1', detail: 'ER-20417 assigned EMG-001', created_at: iso(46) },
    { id: 'au-2', actor_id: 'u-dr-bakare', action: 'Completed consultation', entity: 'queue', entity_id: 'q-today-2', detail: 'REG-003', created_at: iso(89) },
    { id: 'au-3', actor_id: 'u-sysadmin', action: 'Paused emergency intake', entity: 'hospital', entity_id: 'h-eleme', detail: 'Eleme Community Hospital', created_at: iso(60 * 20) },
    { id: 'au-4', actor_id: 'u-ada', action: 'Booked appointment', entity: 'appointment', entity_id: 'a-ada-next', detail: 'Paediatrics, Rivers Crest', created_at: iso(60 * 5) },
  ];

  // Demo accounts all use DEMO_PASSWORD; one shared salt keeps a reset fast.
  // Accounts people register get their own random salt (see AuthService).
  const demoCredential = { salt: 'lifegrid-demo-v1', hash: hashPassword(DEMO_PASSWORD, 'lifegrid-demo-v1') };
  const credentials: Record<string, { salt: string; hash: string }> = {};
  for (const p of profiles) credentials[p.id] = demoCredential;

  return {
    version: DB_VERSION,
    seeded_on: today,
    profiles,
    hospitals,
    departments,
    schedules,
    appointments,
    emergencies,
    queues,
    notifications: [
      {
        id: 'n-1', user_id: 'u-ada', title: 'Appointment confirmed',
        body: 'APT-8492 with Dr. Tunde Bakare today at 10:40 am. Check in when you arrive to get your queue token.',
        channels: ['in_app', 'sms', 'email'], read: false, created_at: iso(60 * 24 * 2),
      },
    ],
    audit,
    credentials,
  };
}
