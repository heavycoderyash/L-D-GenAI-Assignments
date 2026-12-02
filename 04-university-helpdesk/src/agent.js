import { ChatGoogle } from '@langchain/google';
import { createAgent, HumanMessage } from 'langchain';
import { config, assertConfig } from './config.js';
import { getUniversityInformationTool } from './tools.js';
import { SYSTEM_PROMPT } from './prompt.js';

let agent;

/** Model + agent created once. The agent selects tools automatically. */
export function getHelpdeskAgent() {
  if (!agent) {
    assertConfig();
    const llm = new ChatGoogle({
      model: config.geminiModel,
      apiKey: config.geminiApiKey,
      temperature: config.temperature,
    });
    agent = createAgent({
      model: llm,
      tools: [getUniversityInformationTool],
      systemPrompt: SYSTEM_PROMPT,
    });
  }
  return agent;
}

export class UpstreamAIError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'UpstreamAIError';
    this.cause = cause;
  }
}

const msgType = (m) => (typeof m?._getType === 'function' ? m._getType() : m?.type);
const textOf = (m) => (typeof m?.text === 'string' ? m.text : typeof m?.content === 'string' ? m.content : '');

/** Final answer = last AI message that is not requesting tools. */
export function extractFinalText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (msgType(m) === 'ai' && !m.tool_calls?.length) return textOf(m).trim();
  }
  return '';
}

/** Topics the model requested, in order (for logging/inspection). */
export function requestedTopics(messages = []) {
  return messages
    .filter((m) => msgType(m) === 'ai')
    .flatMap((m) => m.tool_calls ?? [])
    .map((tc) => tc.args?.topic);
}

/**
 * Runs the helpdesk agent and returns only the final answer text.
 * `agent` is injectable for offline tests.
 */
export async function askHelpdesk(prompt, agent = getHelpdeskAgent()) {
  console.log(`[helpdesk] prompt: "${prompt}"`);

  let result;
  try {
    result = await agent.invoke(
      { messages: [new HumanMessage(prompt)] },
      { recursionLimit: config.agentRecursionLimit }
    );
  } catch (err) {
    throw new UpstreamAIError('Agent invocation failed.', err);
  }

  const messages = result?.messages ?? [];
  const topics = requestedTopics(messages);
  console.log(
    `[helpdesk]   messages=${messages.length} toolCalls=${topics.length}` +
      (topics.length ? ` topics=[${topics.join(', ')}]` : ' (answered without tool)')
  );

  const text = extractFinalText(messages);
  if (!text) throw new UpstreamAIError('Agent returned an empty final answer.');
  return text;
}
