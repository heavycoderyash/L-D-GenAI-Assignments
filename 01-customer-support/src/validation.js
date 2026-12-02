import { ALLOWED_TONES } from './prompt.js';

const LIMITS = Object.freeze({
  customerName: 100,
  complaint: 2000,
});

/**
 * Validates the request body before any paid model call.
 * Returns { ok: true, value } with trimmed fields, or { ok: false, errors }.
 */
export function validateSupportRequest(body) {
  const errors = [];

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, errors: ['Request body must be a JSON object.'] };
  }

  const { customerName, complaint, tone } = body;

  for (const [field, value] of [
    ['customerName', customerName],
    ['complaint', complaint],
  ]) {
    if (typeof value !== 'string') {
      errors.push(`${field} is required and must be a string.`);
    } else if (value.trim() === '') {
      errors.push(`${field} must not be blank.`);
    } else if (value.trim().length > LIMITS[field]) {
      errors.push(`${field} must be at most ${LIMITS[field]} characters.`);
    }
  }

  if (typeof tone !== 'string' || tone.trim() === '') {
    errors.push(`tone is required and must be one of: ${ALLOWED_TONES.join(', ')}.`);
  } else if (!ALLOWED_TONES.includes(tone.trim().toLowerCase())) {
    errors.push(`tone must be one of: ${ALLOWED_TONES.join(', ')}.`);
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      customerName: customerName.trim(),
      complaint: complaint.trim(),
      tone: tone.trim().toLowerCase(),
    },
  };
}
