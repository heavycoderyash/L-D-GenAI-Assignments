const REQUIRED_FIELDS = Object.freeze({
  topic: 100,
  difficulty: 50,
  question: 1000,
  candidateAnswer: 5000,
});

const OPTIONAL_FIELDS = Object.freeze({
  referenceAnswer: 5000,
});

/**
 * Validates the request body before any paid model call.
 * Whitespace-only strings are treated as empty.
 * Returns { ok: true, value } with trimmed fields, or { ok: false, errors }.
 */
export function validateEvaluateRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const value = {};

  for (const [field, max] of Object.entries(REQUIRED_FIELDS)) {
    const v = body[field];
    if (typeof v !== 'string') {
      errors.push(`${field} is required and must be a string.`);
    } else if (v.trim() === '') {
      errors.push(`${field} must not be empty.`);
    } else if (v.trim().length > max) {
      errors.push(`${field} must be at most ${max} characters.`);
    } else {
      value[field] = v.trim();
    }
  }

  for (const [field, max] of Object.entries(OPTIONAL_FIELDS)) {
    const v = body[field];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string' || v.trim() === '') {
      errors.push(`${field}, if provided, must be a non-empty string.`);
    } else if (v.trim().length > max) {
      errors.push(`${field} must be at most ${max} characters.`);
    } else {
      value[field] = v.trim();
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true, value };
}
