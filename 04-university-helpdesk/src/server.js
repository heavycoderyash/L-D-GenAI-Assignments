import { config, assertConfig } from './config.js';
import { createApp } from './app.js';
import { getHelpdeskAgent, askHelpdesk } from './agent.js';

try {
  assertConfig();
  getHelpdeskAgent(); // initialise model + agent once at startup
} catch (err) {
  console.error(`Startup error: ${err.message}`);
  process.exit(1);
}

const app = createApp({ ask: (prompt) => askHelpdesk(prompt) });

app.listen(config.port, () => {
  console.log(`University Helpdesk Agent listening on http://localhost:${config.port}`);
  console.log(`Model: ${config.geminiModel} | API key loaded: yes | Tool: get_university_information`);
});
