import { getLLM } from './llm.js';
import { buildMessages } from './prompt.js';

/** Raised when the model fails or returns unusable text. Mapped to HTTP 502. */
export class UpstreamAIError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'UpstreamAIError';
    this.cause = cause;
  }
}

const SCORE_LINE = /^Score:\s*(\d{1,2})\s*\/\s*10\b/m;

/**
 * Extracts plain text from an AIMessage. `.text` joins text content blocks
 * and skips non-text blocks (e.g. reasoning), so only the answer is returned.
 */
export function extractText(aiMessage) {
  if (!aiMessage) return '';
  if (typeof aiMessage.text === 'string') return aiMessage.text.trim();
  if (typeof aiMessage.content === 'string') return aiMessage.content.trim();
  return '';
}

/** Checks the model followed the format and produced a 0–10 score. */
export function isValidEvaluation(text) {
  const m = text.match(SCORE_LINE);
  if (!m) return false;
  const score = Number(m[1]);
  return score >= 0 && score <= 10;
}

/**
 * Evaluates a candidate answer with llm.invoke(). Returns only the feedback text.
 * `llm` is injectable for offline tests.
 */
export async function evaluateAnswer(input, llm = getLLM()) {
  let aiMessage;
  try {
    aiMessage = await llm.invoke(buildMessages(input));
  } catch (err) {
    throw new UpstreamAIError('LLM request failed.', err);
  }

  const text = extractText(aiMessage);
  if (!text) throw new UpstreamAIError('LLM returned an empty response.');
  if (!isValidEvaluation(text)) {
    throw new UpstreamAIError('LLM response did not contain a valid 0–10 score.');
  }
  return text;
}
