import { Channel, DbState } from '../models';
import { uid } from '../utils';

/**
 * Simulates the Supabase Edge Function that fans a message out to
 * SMS (Twilio/Termii) and email (Resend). Here it lands in the in-app inbox
 * tagged with the channels it would have been sent on.
 */
export function pushNotification(
  draft: DbState,
  userId: string,
  title: string,
  body: string,
  channels: Channel[] = ['in_app', 'sms'],
): void {
  draft.notifications.unshift({
    id: uid(),
    user_id: userId,
    title,
    body,
    channels,
    read: false,
    created_at: new Date().toISOString(),
  });
  draft.notifications = draft.notifications.slice(0, 200);
}
