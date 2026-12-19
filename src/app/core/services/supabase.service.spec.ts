import { describe, expect, it } from 'vitest';
import { NOT_SET_UP, toAppError } from './supabase.service';
import { NotAllowedError, RateLimitedError } from '../errors';

describe('toAppError', () => {
  it('explains a project whose SQL has not been run', () => {
    expect(toAppError({ code: 'PGRST205', message: 'Could not find the table public.hospitals in the schema cache' } as never).message).toBe(NOT_SET_UP);
    expect(toAppError({ code: 'PGRST202', message: 'Could not find the function' } as never).message).toBe(NOT_SET_UP);
  });

  it('keeps server hints', () => {
    expect(toAppError({ hint: 'not_allowed', message: '' } as never)).toBeInstanceOf(NotAllowedError);
    expect(toAppError({ hint: 'rate_limited', message: 'Slow down' } as never)).toBeInstanceOf(RateLimitedError);
  });
});
