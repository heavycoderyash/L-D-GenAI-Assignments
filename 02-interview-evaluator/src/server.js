import { config, assertConfig } from './config.js';
import { createApp } from './app.js';
import { getLLM } from './llm.js';
import { evaluateAnswer } from './evaluator.js';

try {
  assertConfig();
  getLLM(); // initialise the reusable chat model once at startup
} catch (err) {
  console.error(`Startup error: ${err.message}`);
  process.exit(1);
}

const app = createApp({ evaluate: (input) => evaluateAnswer(input) });

app.listen(config.port, () => {
  console.log(`Interview Feedback System listening on http://localhost:${config.port}`);
  console.log(`Model: ${config.geminiModel} | API key loaded: yes`);
});
