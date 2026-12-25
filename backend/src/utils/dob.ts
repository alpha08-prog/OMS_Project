import { nowCatalystIST, toCatalystDate } from '../lib/catalyst-client';

const EARLIEST_DOB = '1900-01-01';

/**
 * Check a date of birth supplied on a create request.
 *
 * Returns an error message, or null when the value is acceptable. A missing
 * value is acceptable here: the web EQ form requires a DOB, but the mobile app
 * posts to the same endpoint without one, so presence is enforced by the form.
 *
 * Without this check a malformed date is silently stored as NULL (see
 * toCatalystDate) and the passenger never reaches the birthday feed.
 */
export function dobError(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;

  const day = typeof value === 'string' ? toCatalystDate(value)?.slice(0, 10) : undefined;
  // Round-trip through Date so impossible days such as 2001-02-31 are caught.
  const parsed = day ? new Date(`${day}T00:00:00Z`) : null;
  if (!parsed || isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    return 'Date of birth must be a valid date';
  }
  if (day > nowCatalystIST().slice(0, 10)) return 'Date of birth cannot be in the future';
  if (day < EARLIEST_DOB) return 'Date of birth must be 1900 or later';
  return null;
}
