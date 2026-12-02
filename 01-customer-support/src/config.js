import 'dotenv/config';

/**
 * Central configuration loaded from environment variables.
 * Never log the API key itself — only whether it is present.
 */
export const config = {
  port: Number(process.env.PORT) || 3000,
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || '',
  temperature: Number.isFinite(Number(process.env.GEMINI_TEMPERATURE))
    ? Number(process.env.GEMINI_TEMPERATURE)
    : 0.3,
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
