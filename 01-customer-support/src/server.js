import { config, assertConfig } from './config.js';
import { createApp } from './app.js';
import { generateSupportReply, getGeminiClient } from './geminiClient.js';

try {
  assertConfig();
  getGeminiClient(); // initialise the reusable client once at startup
} catch (err) {
  console.error(`Startup error: ${err.message}`);
  process.exit(1);
}

const app = createApp({ generateReply: generateSupportReply });

app.listen(config.port, () => {
  console.log(`Customer Support Assistant listening on http://localhost:${config.port}`);
  console.log(`Model: ${config.geminiModel} | API key loaded: yes`);
});
