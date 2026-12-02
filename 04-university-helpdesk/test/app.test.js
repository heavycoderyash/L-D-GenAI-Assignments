// Offline tests: lookup, tool + Zod schema, HTTP layer, final-text extraction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMessage, HumanMessage, ToolMessage } from 'langchain';
import { getUniversityInformation, normaliseTopic } from '../src/lookup.js';
import { getUniversityInformationTool } from '../src/tools.js';
import { createApp } from '../src/app.js';
import { askHelpdesk, extractFinalText, requestedTopics } from '../src/agent.js';
import { SYSTEM_PROMPT } from '../src/prompt.js';
import { universityInformation } from '../src/data/universityInformation.js';

// --- lookup -----------------------------------------------------------------
test('lookup: exact, case/space-insensitive, plural and alias matches', () => {
  assert.equal(getUniversityInformation('library').information, 'The library is open from 8 AM to 10 PM.');
  assert.equal(getUniversityInformation('  LIBRARY  ').topic, 'library');
  assert.equal(getUniversityInformation('assignment').topic, 'assignments');
  assert.equal(getUniversityInformation('exams').topic, 'examination');
  assert.equal(getUniversityInformation('Fee').topic, 'fees');
  assert.equal(normaliseTopic('  Late   Submission '), 'late submission');
});

test('lookup: unknown topic returns not-found with available topics', () => {
  const r = getUniversityInformation('hostel wifi');
  assert.equal(r.found, false);
  assert.match(r.message, /No university information/);
  assert.deepEqual(r.availableTopics, universityInformation.map((e) => e.topic));
});

// --- tool -------------------------------------------------------------------
test('tool: metadata and valid invocation', async () => {
  assert.equal(getUniversityInformationTool.name, 'get_university_information');
  assert.match(getUniversityInformationTool.description, /attendance, examination, fees/);
  const out = JSON.parse(await getUniversityInformationTool.invoke({ topic: 'fees' }));
  assert.deepEqual(out, { found: true, topic: 'fees', information: 'The semester fee payment deadline is December 5.' });
});

test('tool: Zod rejects invalid argument types and empty topic', async () => {
  await assert.rejects(getUniversityInformationTool.invoke({ topic: 42 }));
  await assert.rejects(getUniversityInformationTool.invoke({}));
  await assert.rejects(getUniversityInformationTool.invoke({ topic: '   ' }));
});

test('tool: unknown topic yields not-found (not a validation error)', async () => {
  const out = JSON.parse(await getUniversityInformationTool.invoke({ topic: 'hostel' }));
  assert.equal(out.found, false);
});

test('system prompt lists topic names but not policy text', () => {
  assert.match(SYSTEM_PROMPT, /attendance, examination, fees, library, assignments, scholarship/);
  for (const { information } of universityInformation) {
    assert.ok(!SYSTEM_PROMPT.includes(information), `policy leaked into prompt: ${information}`);
  }
});

// --- HTTP layer ----------------------------------------------------------------
async function withServer(ask, fn) {
  const calls = [];
  const app = createApp({ ask: async (p) => { calls.push(p); return ask(p); } });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`, calls);
  } finally {
    server.close();
  }
}
const post = (base, body, raw = false) =>
  fetch(`${base}/helpdesk/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });

test('200 with trimmed prompt and only the response field', async () => {
  await withServer(async () => 'Yes.', async (base, calls) => {
    const res = await post(base, { prompt: '  Can I enter the library at 9 PM? ' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: 'Yes.' });
    assert.deepEqual(calls, ['Can I enter the library at 9 PM?']);
  });
});

for (const [label, body] of [
  ['missing prompt', {}],
  ['empty prompt', { prompt: '' }],
  ['whitespace prompt', { prompt: '   ' }],
  ['non-string prompt', { prompt: 123 }],
  ['overlong prompt', { prompt: 'a'.repeat(1001) }],
  ['array body', ['hi']],
]) {
  test(`400 and no agent call: ${label}`, async () => {
    await withServer(async () => 'x', async (base, calls) => {
      assert.equal((await post(base, body)).status, 400);
      assert.equal(calls.length, 0);
    });
  });
}

test('400 on malformed JSON', async () => {
  await withServer(async () => 'x', async (base) => {
    assert.equal((await post(base, '{"prompt":', true)).status, 400);
  });
});

test('502 on agent failure', async () => {
  await withServer(async () => { throw new Error('boom'); }, async (base) => {
    assert.equal((await post(base, { prompt: 'hi' })).status, 502);
  });
});

// --- agent result handling -----------------------------------------------------
const trace = [
  new HumanMessage('When are exams and fees due?'),
  new AIMessage({
    content: '',
    tool_calls: [
      { id: 'a', name: 'get_university_information', args: { topic: 'examination' } },
      { id: 'b', name: 'get_university_information', args: { topic: 'fees' } },
    ],
  }),
  new ToolMessage({ tool_call_id: 'a', content: '{"found":true}' }),
  new ToolMessage({ tool_call_id: 'b', content: '{"found":true}' }),
  new AIMessage('Exams begin December 15; fees are due December 5.'),
];

test('askHelpdesk returns only final text; topics are traced', async () => {
  const text = await askHelpdesk('q', { invoke: async () => ({ messages: trace }) });
  assert.equal(text, 'Exams begin December 15; fees are due December 5.');
  assert.deepEqual(requestedTopics(trace), ['examination', 'fees']);
  assert.equal(extractFinalText(trace.slice(0, 2)), '');
});

test('askHelpdesk throws on empty answer and on invoke failure', async () => {
  await assert.rejects(askHelpdesk('q', { invoke: async () => ({ messages: [new AIMessage('  ')] }) }), /empty/);
  await assert.rejects(askHelpdesk('q', { invoke: async () => { throw new Error('x'); } }), /Agent invocation failed/);
});
