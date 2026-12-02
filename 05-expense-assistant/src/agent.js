import { ChatGoogle } from '@langchain/google';
import { createAgent, HumanMessage } from 'langchain';
import { config, assertConfig } from './config.js';
import { ALL_TOOLS } from './tools.js';
import { SYSTEM_PROMPT } from './prompt.js';

let agent;

/** Model + agent with all tools, created once. The model chooses tools itself. */
export function getExpenseAgent() {
  if (!agent) {
    assertConfig();
    const llm = new ChatGoogle({
      model: config.geminiModel,
      apiKey: config.geminiApiKey,
      temperature: config.temperature,
    });
    agent = createAgent({ model: llm, tools: ALL_TOOLS, systemPrompt: SYSTEM_PROMPT });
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

/** Tool names requested by the model, in order. */
export const toolCallNames = (messages = []) =>
  messages.filter((m) => msgType(m) === 'ai').flatMap((m) => m.tool_calls ?? []).map((tc) => tc.name);

/**
 * Runs the agent; returns only the final text.
 * `allowWrites` is set by the server from the request's explicit authorizeChanges flag
 * and reaches the add_expense tool via config.configurable — not via the prompt.
 */
export async function askExpenses(prompt, { allowWrites = false } = {}, agent = getExpenseAgent()) {
  console.log(`[expenses] prompt: "${prompt}" allowWrites=${allowWrites}`);

  let result;
  try {
    result = await agent.invoke(
      { messages: [new HumanMessage(prompt)] },
      { recursionLimit: config.agentRecursionLimit, configurable: { allowWrites } }
    );
  } catch (err) {
    throw new UpstreamAIError('Agent invocation failed.', err);
  }

  const messages = result?.messages ?? [];
  const tools = toolCallNames(messages);
  console.log(
    `[expenses]   messages=${messages.length} toolCalls=${tools.length}` +
      (tools.length ? ` [${tools.join(', ')}]` : ' (answered without tools)')
  );

  const text = extractFinalText(messages);
  if (!text) throw new UpstreamAIError('Agent returned an empty final answer.');
  return text;
}
