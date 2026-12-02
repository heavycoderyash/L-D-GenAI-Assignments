const STRING_FIELDS = Object.freeze({
  targetRole: 100,
  experienceLevel: 50,
  location: 100,
});

const MAX_SKILLS = 50;
const MAX_SKILL_LENGTH = 50;
const WEEKS_RANGE = Object.freeze({ min: 1, max: 24 });

/**
 * Validates the career profile before any paid model/search call.
 * Returns { ok: true, value } with trimmed fields, or { ok: false, errors }.
 */
export function validateCareerRequest(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const value = {};

  for (const [field, max] of Object.entries(STRING_FIELDS)) {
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

  const skills = body.currentSkills;
  if (!Array.isArray(skills)) {
    errors.push('currentSkills is required and must be an array of strings (an empty array is allowed).');
  } else if (skills.length > MAX_SKILLS) {
    errors.push(`currentSkills must contain at most ${MAX_SKILLS} items.`);
  } else if (!skills.every((s) => typeof s === 'string' && s.trim() !== '')) {
    errors.push('currentSkills must contain only non-empty strings.');
  } else if (skills.some((s) => s.trim().length > MAX_SKILL_LENGTH)) {
    errors.push(`each skill must be at most ${MAX_SKILL_LENGTH} characters.`);
  } else {
    // trim and de-duplicate (case-insensitive), preserving order
    const seen = new Set();
    value.currentSkills = skills
      .map((s) => s.trim())
      .filter((s) => (seen.has(s.toLowerCase()) ? false : seen.add(s.toLowerCase())));
  }

  // Bonus: optional weeksAvailable
  const weeks = body.weeksAvailable;
  if (weeks !== undefined && weeks !== null) {
    if (!Number.isInteger(weeks) || weeks < WEEKS_RANGE.min || weeks > WEEKS_RANGE.max) {
      errors.push(`weeksAvailable, if provided, must be an integer from ${WEEKS_RANGE.min} to ${WEEKS_RANGE.max}.`);
    } else {
      value.weeksAvailable = weeks;
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true, value };
}
