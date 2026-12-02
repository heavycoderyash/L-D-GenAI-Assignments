import { GoogleGenAI } from '@google/genai';
import { config, assertConfig } from './config.js';
import { buildSystemInstruction, buildUserPrompt } from './prompt.js';

let client;

/** Reusable singleton client — created once, not per request. */
export function getGeminiClient() {
  if (!client) {
    assertConfig();
    client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return client;
}

/** Raised when Gemini fails or returns no usable text. Mapped to HTTP 502. */
export class UpstreamAIError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'UpstreamAIError';
    this.cause = cause;
  }
}

const SYSTEM_INSTRUCTION = buildSystemInstruction();

/**
 * Generates a policy-grounded support reply. Returns only the text.
 */
export async function generateSupportReply(input) {
  let result;
  try {
    result = await getGeminiClient().models.generateContent({
      model: config.geminiModel,
      contents: buildUserPrompt(input),
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: config.temperature,
      },
    });
  } catch (err) {
    throw new UpstreamAIError('Gemini request failed.', err);
  }

  const text = result?.text?.trim();
  if (!text) {
    throw new UpstreamAIError('Gemini returned an empty response.');
  }
  return text;
}
