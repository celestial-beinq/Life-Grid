/**
 * Errors the pages handle specially. Thrown by the in-browser demo store and
 * mapped from Supabase error hints (see toAppError in supabase.service.ts).
 */
export class NotAllowedError extends Error {
  constructor(message = 'You don’t have access to do that. Sign in with the right account and try again.') {
    super(message);
  }
}

export class SlotTakenError extends Error {
  constructor(message = 'Someone booked this time a moment ago. Pick another slot.') {
    super(message);
  }
}

/**
 * The same phone already has an alert waiting. `requestId` is known in demo
 * mode only: the server returns just the reference, so a stranger who knows
 * someone's number can't open their alert.
 */
export class DuplicateSosError extends Error {
  constructor(readonly requestId: string | null, readonly reference: string, message?: string) {
    super(message ?? `An alert from this number is already waiting for a reply (${reference}). Opening it now.`);
  }
}

/** Too many attempts in a short time (server-side rate limit). */
export class RateLimitedError extends Error {}
