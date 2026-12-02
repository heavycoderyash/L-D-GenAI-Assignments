import { config, assertConfig } from './config.js';
import { createApp } from './app.js';
import { askAdvisor } from './advisor.js';
import { getShoppingAgent } from './components.js';

try {
  assertConfig();
  getShoppingAgent(); // initialise model, tools and agent once at startup
} catch (err) {
  console.error(`Startup error: ${err.message}`);
  process.exit(1);
}

const app = createApp({ ask: (prompt) => askAdvisor(prompt) });

app.listen(config.port, () => {
  console.log(`Shopping Advisor listening on http://localhost:${config.port}`);
  console.log(
    `Model: ${config.geminiModel} | Gemini key: yes | Tavily key: yes | ` +
      'Tools: search_product, filter_products, check_stock, calculate_bundle_price, tavily_search'
  );
});
