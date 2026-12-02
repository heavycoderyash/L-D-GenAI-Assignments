import { config, assertConfig } from './config.js';
import { createApp } from './app.js';
import { getCareerAgent } from './components.js';
import { analyzeCareer } from './careerAgent.js';

try {
  assertConfig();
  getCareerAgent(); // initialise model, search tool and agent once at startup
} catch (err) {
  console.error(`Startup error: ${err.message}`);
  process.exit(1);
}

const app = createApp({ analyze: (profile) => analyzeCareer(profile) });

app.listen(config.port, () => {
  console.log(`Career Research Assistant listening on http://localhost:${config.port}`);
  console.log(
    `Model: ${config.geminiModel} | Gemini key: yes | Tavily key: yes | maxResults=${config.tavilyMaxResults} depth=${config.tavilySearchDepth}`
  );
});
