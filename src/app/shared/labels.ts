import { AppointmentStatus, EmergencyStatus, QueueStatus, Severity, TRIAGE_CATEGORIES } from '../core/models';

export const STATUS_LABEL: Record<AppointmentStatus | EmergencyStatus | QueueStatus, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No-show',
  pending: 'Awaiting decision',
  accepted: 'Accepted',
  declined: 'Declined',
  waiting: 'Waiting',
  called: 'Called',
  in_consultation: 'In consultation',
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: 'Critical',
  urgent: 'Urgent',
  standard: 'Stable',
};

export function categoryLabel(id: string): string {
  return TRIAGE_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}
