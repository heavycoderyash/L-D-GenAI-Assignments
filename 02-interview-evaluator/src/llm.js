import { ChatGoogle } from '@langchain/google';
import { config, assertConfig } from './config.js';

let llm;

/** Reusable LangChain chat model — created once, not per request. */
export function getLLM() {
  if (!llm) {
    assertConfig();
    llm = new ChatGoogle({
      model: config.geminiModel,
      apiKey: config.geminiApiKey,
      temperature: config.temperature,
    });
  }
  return llm;
}
