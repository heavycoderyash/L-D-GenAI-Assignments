// Step 2 check: a simple llm.invoke() to inspect the returned AIMessage.
import { config } from '../src/config.js';
import { getLLM } from '../src/llm.js';

try {
  const aiMessage = await getLLM().invoke('Reply with exactly: LangChain connection OK');
  console.log('Message type :', aiMessage.constructor.name);
  console.log('Text         :', aiMessage.text.trim());
  console.log('Content type :', Array.isArray(aiMessage.content) ? 'array of blocks' : typeof aiMessage.content);
  console.log('Usage        :', JSON.stringify(aiMessage.usage_metadata ?? {}));
  console.log('Model        :', config.geminiModel);
} catch (err) {
  console.error('LLM connectivity check failed:', err.message);
  process.exit(1);
}
