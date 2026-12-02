// Step 2 connectivity check: one harmless prompt, prints only the reply.
import { config } from '../src/config.js';
import { getGeminiClient } from '../src/geminiClient.js';

try {
  const result = await getGeminiClient().models.generateContent({
    model: config.geminiModel,
    contents: 'Reply with exactly: Gemini connection OK',
  });
  console.log(`Model ${config.geminiModel} replied:`, result.text?.trim());
} catch (err) {
  console.error('Gemini connectivity check failed:', err.message);
  process.exit(1);
}
