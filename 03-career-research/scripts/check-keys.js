// Verifies Gemini and Tavily credentials with one cheap call each (never prints keys).
import { config } from '../src/config.js';
import { getLLM, getSearchTool } from '../src/components.js';

let failed = false;

try {
  const ai = await getLLM().invoke('Reply with exactly: Gemini OK');
  console.log(`Gemini (${config.geminiModel}):`, ai.text.trim());
} catch (err) {
  failed = true;
  console.error('Gemini check failed:', err.message);
}

try {
  const out = await getSearchTool().invoke({ query: 'backend developer job requirements' });
  const parsed = typeof out === 'string' ? JSON.parse(out) : out;
  if (parsed?.error) throw new Error(parsed.error);
  console.log(`Tavily: OK (${parsed.results?.length ?? 0} results), e.g. ${parsed.results?.[0]?.url ?? 'n/a'}`);
} catch (err) {
  failed = true;
  console.error('Tavily check failed:', err.message);
}

process.exit(failed ? 1 : 0);
