import 'dotenv/config';

const num = (v, fallback) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);

/** Env configuration. Never log the API key — only whether it is present. */
export const config = {
  port: num(process.env.PORT, 3000),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || '',
  temperature: num(process.env.GEMINI_TEMPERATURE, 0.1),
  agentRecursionLimit: 12,
};

export function assertConfig() {
  const missing = [];
  if (!config.geminiApiKey) missing.push('GEMINI_API_KEY');
  if (!config.geminiModel) missing.push('GEMINI_MODEL');
  if (missing.length) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill in the values.'
    );
  }
}
