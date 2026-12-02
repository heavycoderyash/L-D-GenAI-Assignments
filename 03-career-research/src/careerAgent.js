import { HumanMessage } from 'langchain';
import { config } from './config.js';
import { getCareerAgent } from './components.js';
import { buildUserMessage } from './prompt.js';
import { analyzeTrace, extractFinalText, stripUnretrievedUrls } from './trace.js';

/** Upstream failure (model or search). Mapped to HTTP 502 with a client-safe message. */
export class UpstreamError extends Error {
  constructor(message, { publicMessage, cause } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.publicMessage = publicMessage ?? 'The AI service is currently unavailable. Please try again later.';
    this.cause = cause;
  }
}

const log = (...args) => console.log('[career-agent]', ...args);

/**
 * Runs the search-enabled agent for one profile and returns only the final text.
 * `agent` is injectable for offline tests.
 */
export async function analyzeCareer(profile, agent = getCareerAgent()) {
  const started = Date.now();
  log(`request: role="${profile.targetRole}" location="${profile.location}" skills=${profile.currentSkills.length}`);

  let result;
  try {
    result = await agent.invoke(
      { messages: [new HumanMessage(buildUserMessage(profile))] },
      { recursionLimit: config.agentRecursionLimit }
    );
  } catch (err) {
    throw new UpstreamError(`Agent invocation failed: ${err.message}`, { cause: err });
  }

  const messages = result?.messages ?? [];
  const trace = analyzeTrace(messages);

  // Terminal evidence of real tool execution
  trace.searches.forEach((s, i) => {
    const status = s.ok ? `${s.urls.length} results` : `FAILED (${s.error})`;
    log(`  tool #${i + 1} ${s.tool} query="${s.query}" → ${status}`);
  });
  log(`  messages=${messages.length} toolCalls=${trace.toolCallCount} successfulSearches=${trace.successfulSearches}`);

  if (trace.toolCallCount === 0) {
    throw new UpstreamError('Agent answered without performing any search.', {
      publicMessage:
        'The assistant could not perform market research for this request, so no grounded analysis was produced. Please try again.',
    });
  }
  if (trace.successfulSearches === 0) {
    throw new UpstreamError('All searches failed or returned no results.', {
      publicMessage:
        'Market research is currently unavailable because the web search failed or returned no results. No analysis was generated to avoid unsupported claims. Please try again later.',
    });
  }

  const finalText = extractFinalText(messages);
  if (!finalText) throw new UpstreamError('Agent returned an empty final answer.');

  const { text, removed } = stripUnretrievedUrls(finalText, trace.retrievedUrls);
  if (removed.length) log(`  removed ${removed.length} URL(s) not present in search results`);

  log(`  done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return text;
}
