import { afterEach, describe, expect, it, vi } from 'vitest';
import { dobError } from './dob';

describe('dobError', () => {
  afterEach(() => vi.useRealTimers());

  it('accepts a missing DOB, because the mobile app does not send one', () => {
    for (const v of [undefined, null, '']) expect(dobError(v)).toBeNull();
  });

  it('accepts the web form and mobile date formats', () => {
    expect(dobError('1990-05-01')).toBeNull();
    expect(dobError('1990-05-01T00:00:00.000')).toBeNull();
    expect(dobError('2000-02-29')).toBeNull();
  });

  it('rejects malformed and impossible dates', () => {
    for (const v of ['not-a-date', '2001-02-31', '1990-13-01', 19900501, {}]) {
      expect(dobError(v)).toBe('Date of birth must be a valid date');
    }
  });

  it('rejects a mistyped year', () => {
    expect(dobError('0090-05-01')).toBe('Date of birth must be 1900 or later');
  });

  it('decides "future" by the IST calendar day, not UTC', () => {
    // 20:00 UTC on 10 March is already 01:30 on 11 March in India.
    vi.useFakeTimers({ now: new Date('2026-03-10T20:00:00Z') });
    expect(dobError('2026-03-11')).toBeNull();
    expect(dobError('2026-03-12')).toBe('Date of birth cannot be in the future');
  });
});
