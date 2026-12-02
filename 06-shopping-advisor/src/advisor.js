import { HumanMessage } from 'langchain';
import { config } from './config.js';
import { getShoppingAgent } from './components.js';
import { analyzeTrace, extractFinalText, stripUnretrievedUrls } from './trace.js';

export class UpstreamAIError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'UpstreamAIError';
    this.cause = cause;
  }
}

const log = (...a) => console.log('[advisor]', ...a);

/**
 * Runs the shopping agent and returns only the final text.
 * Store tools log their own executions; web searches are logged from the trace.
 * `agent` is injectable for offline tests.
 */
export async function askAdvisor(prompt, agent = getShoppingAgent()) {
  log(`prompt: "${prompt}"`);

  let result;
  try {
    result = await agent.invoke({ messages: [new HumanMessage(prompt)] }, { recursionLimit: config.agentRecursionLimit });
  } catch (err) {
    throw new UpstreamAIError('Agent invocation failed.', err);
  }

  const messages = result?.messages ?? [];
  const trace = analyzeTrace(messages);

  trace.searches.forEach((s) =>
    console.log(
      `[tool] tavily_search query="${s.query}" → ${s.ok ? `${s.urls.length} results` : `FAILED (${s.error})`}`
    )
  );
  log(
    `  messages=${messages.length} toolCalls=${trace.toolCallCount}` +
      (trace.toolCallCount ? ` [${trace.toolNames.join(', ')}]` : ' (answered directly, no tools)') +
      ` webSearches=${trace.searches.length}`
  );

  const finalText = extractFinalText(messages);
  if (!finalText) throw new UpstreamAIError('Agent returned an empty final answer.');

  // Any URL not returned by an actual web search is removed (no fabricated links).
  const { text, removed } = stripUnretrievedUrls(finalText, trace.retrievedUrls);
  if (removed.length) log(`  removed ${removed.length} URL(s) not present in search results`);
  return text;
}
