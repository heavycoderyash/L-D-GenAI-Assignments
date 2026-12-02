/**
 * Helpers for inspecting the agent's message sequence:
 * user → AI (tool_calls) → ToolMessage(s) → … → final AI answer.
 */

export const SEARCH_TOOL_NAME = 'tavily_search';

const msgType =(m) => (typeof m?._getType === 'function' ? m._getType() : m?.type);

function textOf(message) {
  if (!message) return '';
  if (typeof message.text === 'string') return message.text;
  if (typeof message.content === 'string') return message.content;
  return '';
}

function parseToolContent(content) {
  if (typeof content !== 'string') return content;
  try {
    return JSON.parse(content);
  } catch {
    return content;
  }
}

/**
 * Summarises tool execution: each search's query, success, and retrieved URLs.
 */
export function analyzeTrace(messages = []) {
  const callsById = new Map();
  for (const m of messages) {
    if (msgType(m) === 'ai') {
      for (const tc of m.tool_calls ?? []) callsById.set(tc.id, tc);
    }
  }

  const searches = [];
  for (const m of messages) {
    if (msgType(m) !== 'tool') continue;
    const call = callsById.get(m.tool_call_id);
    // Only external web searches produce citable URLs; store tools are internal evidence.
    if ((m.name ?? call?.name) !== SEARCH_TOOL_NAME) continue;
    const parsed = parseToolContent(m.content);
    const results = Array.isArray(parsed?.results) ? parsed.results : [];
    const error =
      m.status === 'error'
        ? textOf(m) || 'tool error'
        : parsed && typeof parsed === 'object' && parsed.error
          ? String(parsed.error)
          : null;

    searches.push({
      tool: m.name ?? call?.name ?? 'unknown',
      query: call?.args?.query ?? '',
      ok: !error && results.length > 0,
      error: error ?? (results.length === 0 ? 'no results' : null),
      urls: results.map((r) => r?.url).filter((u) => typeof u === 'string'),
    });
  }

  return {
    toolCallCount: callsById.size,
    toolNames: [...callsById.values()].map((tc) => tc.name),
    searches,
    successfulSearches: searches.filter((s) => s.ok).length,
    retrievedUrls: [...new Set(searches.flatMap((s) => s.urls))],
  };
}

/** Final answer = the last AI message that is not requesting tools. */
export function extractFinalText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (msgType(m) === 'ai' && !(m.tool_calls?.length)) {
      return textOf(m).trim();
    }
  }
  return '';
}

const URL_RE = /https?:\/\/[^\s<>()\[\]"'`]+/g;
const normalise = (u) => u.replace(/[.,;:!?]+$/, '').replace(/\/+$/, '').toLowerCase();

/**
 * Removes any URL in the answer that was not actually retrieved by search,
 * so the client never receives a fabricated link.
 */
export function stripUnretrievedUrls(text, retrievedUrls) {
  const allowed = new Set(retrievedUrls.map(normalise));
  const removed = [];
  const cleaned = text.replace(URL_RE, (url) => {
    const trailing = url.match(/[.,;:!?]+$/)?.[0] ?? '';
    if (allowed.has(normalise(url))) return url;
    removed.push(url);
    return `(link removed: not found in search results)${trailing}`;
  });
  return { text: cleaned, removed };
}
