import 'dotenv/config';

const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : fallback);

/**
 * Central configuration loaded from environment variables.
 * Never log API keys — only whether they are present.
 */
export const config = {
  port: num(process.env.PORT, 3000),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || '',
  temperature: num(process.env.GEMINI_TEMPERATURE, 0.2),
  tavilyApiKey: process.env.TAVILY_API_KEY?.trim() || '',
  tavilyMaxResults: num(process.env.TAVILY_MAX_RESULTS, 5),
  tavilySearchDepth: process.env.TAVILY_SEARCH_DEPTH === 'advanced' ? 'advanced' : 'basic',
  agentRecursionLimit: 15,
};

export function assertConfig() {
  const missing = [];
  if (!config.geminiApiKey) missing.push('GEMINI_API_KEY');
  if (!config.geminiModel) missing.push('GEMINI_MODEL');
  if (!config.tavilyApiKey) missing.push('TAVILY_API_KEY');
  if (missing.length) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill in the values.'
    );
  }
}
