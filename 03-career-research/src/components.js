import { ChatGoogle } from '@langchain/google';
import { TavilySearch } from '@langchain/tavily';
import { createAgent } from 'langchain';
import { config, assertConfig } from './config.js';
import { SYSTEM_PROMPT } from './prompt.js';

let llm;
let searchTool;
let agent;

/** Reusable chat model — created once. */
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

/**
 * Reusable Tavily search tool — created once.
 * maxResults / topic / searchDepth control search behaviour, not the truth of results.
 */
export function getSearchTool() {
  if (!searchTool) {
    assertConfig();
    searchTool = new TavilySearch({
      tavilyApiKey: config.tavilyApiKey,
      maxResults: config.tavilyMaxResults,
      topic: 'general',
      searchDepth: config.tavilySearchDepth,
    });
  }
  return searchTool;
}

/** Search-enabled agent — created once. The runtime executes the tool calls the model selects. */
export function getCareerAgent() {
  if (!agent) {
    agent = createAgent({
      model: getLLM(),
      tools: [getSearchTool()],
      systemPrompt: SYSTEM_PROMPT,
    });
  }
  return agent;
}
