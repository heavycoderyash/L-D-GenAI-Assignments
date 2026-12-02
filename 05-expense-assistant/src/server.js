import { config, assertConfig } from './config.js';
import { createApp } from './app.js';
import { getExpenseAgent, askExpenses } from './agent.js';
import { ALL_TOOLS } from './tools.js';

try {
  assertConfig();
  getExpenseAgent(); // initialise model + agent once at startup
} catch (err) {
  console.error(`Startup error: ${err.message}`);
  process.exit(1);
}

const app = createApp({ ask: (prompt, opts) => askExpenses(prompt, opts) });

app.listen(config.port, () => {
  console.log(`Smart Expense Assistant listening on http://localhost:${config.port}`);
  console.log(`Model: ${config.geminiModel} | API key loaded: yes | Tools: ${ALL_TOOLS.map((t) => t.name).join(', ')}`);
  console.log('Note: expenses added via add_expense are kept in memory and reset on restart.');
});
