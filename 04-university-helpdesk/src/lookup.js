import { universityInformation } from './data/universityInformation.js';

/**
 * Plain JavaScript lookup — no AI involved.
 *
 * Matching strategy (in order):
 *   1. normalise: lowercase, trim, collapse whitespace
 *   2. exact topic match            ("Library" → library)
 *   3. singular/plural match        ("exam fees" no; "assignment" → assignments)
 *   4. small alias table            ("exam", "exams", "tuition" → examination / fees)
 * Anything else returns a not-found result listing available topics.
 */

const ALIASES = Object.freeze({
  exam: 'examination',
  exams: 'examination',
  examinations: 'examination',
  'end-term exams': 'examination',
  fee: 'fees',
  'fee payment': 'fees',
  tuition: 'fees',
  scholarships: 'scholarship',
  'merit scholarship': 'scholarship',
  assignment: 'assignments',
  'late submission': 'assignments',
  'late submissions': 'assignments',
  'library hours': 'library',
});

export const normaliseTopic = (topic) => String(topic).toLowerCase().trim().replace(/\s+/g, ' ');

export const availableTopics = () => universityInformation.map((e) => e.topic);

export function getUniversityInformation(topic) {
  const requested = normaliseTopic(topic);
  const byTopic = new Map(universityInformation.map((e) => [e.topic, e]));

  const candidates = [
    requested,
    requested.endsWith('s') ? requested.slice(0, -1) : `${requested}s`,
    ALIASES[requested],
  ].filter(Boolean);

  for (const c of candidates) {
    const entry = byTopic.get(c);
    if (entry) return { found: true, topic: entry.topic, information: entry.information };
  }

  return {
    found: false,
    requestedTopic: requested,
    message: `No university information is available for "${requested}".`,
    availableTopics: availableTopics(),
  };
}
