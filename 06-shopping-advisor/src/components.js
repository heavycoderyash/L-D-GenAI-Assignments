import { ChatGoogle } from '@langchain/google';
import { TavilySearch } from '@langchain/tavily';
import { createAgent } from 'langchain';
import { config, assertConfig } from './config.js';
import { CUSTOM_TOOLS } from './tools.js';
import { SYSTEM_PROMPT } from './prompt.js';

let agent;
let searchTool;

/** External search tool, initialised separately from the internal store tools. */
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

/** One agent with all store tools + Tavily, created once. The model selects tools itself. */
export function getShoppingAgent() {
  if (!agent) {
    assertConfig();
    const llm = new ChatGoogle({
      model: config.geminiModel,
      apiKey: config.geminiApiKey,
      temperature: config.temperature,
    });
    agent = createAgent({
      model: llm,
      tools: [...CUSTOM_TOOLS, getSearchTool()],
      systemPrompt: SYSTEM_PROMPT,
    });
  }
  return agent;
}
