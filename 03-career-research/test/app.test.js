// Offline tests: validation, HTTP status paths, trace analysis, final-text
// extraction and URL grounding. No Gemini/Tavily calls are made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMessage, HumanMessage, ToolMessage } from 'langchain';
import { createApp } from '../src/app.js';
import { analyzeCareer } from '../src/careerAgent.js';
import { analyzeTrace, extractFinalText, stripUnretrievedUrls } from '../src/trace.js';
import { buildUserMessage } from '../src/prompt.js';

const valid = {
  targetRole: 'Backend Developer',
  currentSkills: ['JavaScript', 'Node.js', 'Express', 'MongoDB'],
  experienceLevel: 'Fresher',
  location: 'India',
};

async function withServer(analyze, fn) {
  const calls = [];
  const app = createApp({ analyze: async (p) => { calls.push(p); return analyze(p); } });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`, calls);
  } finally {
    server.close();
  }
}

const post = (base, body, raw = false) =>
  fetch(`${base}/career/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });

// --- fake agent traces ------------------------------------------------------
const toolCall = (id, query) => new AIMessage({ content: '', tool_calls: [{ id, name: 'tavily_search', args: { query } }] });
const toolResult = (id, payload) =>
  new ToolMessage({ tool_call_id: id, name: 'tavily_search', content: JSON.stringify(payload) });
const fakeAgent = (messages) => ({ invoke: async () => ({ messages }) });

const okTrace = (finalText) => [
  new HumanMessage('profile'),
  toolCall('c1', 'backend developer requirements India'),
  toolResult('c1', { results: [{ url: 'https://example.com/jobs/backend', content: 'Node.js, SQL' }] }),
  new AIMessage(finalText),
];

// --- HTTP layer -------------------------------------------------------------
test('200 with only the response string on success', async () => {
  await withServer(async () => 'analysis', async (base, calls) => {
    const res = await post(base, valid);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: 'analysis' });
    assert.equal(calls.length, 1);
  });
});

test('empty currentSkills is allowed; skills trimmed and de-duplicated', async () => {
  await withServer(async () => 'ok', async (base, calls) => {
    assert.equal((await post(base, { ...valid, currentSkills: [] })).status, 200);
    await post(base, { ...valid, currentSkills: [' React ', 'react', 'CSS'] });
    assert.deepEqual(calls[1].currentSkills, ['React', 'CSS']);
  });
});

for (const [label, body] of [
  ['missing targetRole', { ...valid, targetRole: undefined }],
  ['blank targetRole', { ...valid, targetRole: '  ' }],
  ['missing location', { ...valid, location: undefined }],
  ['non-string experienceLevel', { ...valid, experienceLevel: 2 }],
  ['currentSkills not an array', { ...valid, currentSkills: 'Node.js' }],
  ['currentSkills missing', { ...valid, currentSkills: undefined }],
  ['currentSkills with non-string', { ...valid, currentSkills: ['Node.js', 5] }],
  ['currentSkills with blank string', { ...valid, currentSkills: ['Node.js', ' '] }],
  ['weeksAvailable not integer', { ...valid, weeksAvailable: 2.5 }],
  ['weeksAvailable out of range', { ...valid, weeksAvailable: 0 }],
  ['weeksAvailable as string', { ...valid, weeksAvailable: '6' }],
  ['array body', [valid]],
]) {
  test(`400 and no agent call: ${label}`, async () => {
    await withServer(async () => 'x', async (base, calls) => {
      const res = await post(base, body);
      assert.equal(res.status, 400);
      assert.ok((await res.json()).details.length > 0);
      assert.equal(calls.length, 0);
    });
  });
}

test('400 on malformed JSON', async () => {
  await withServer(async () => 'x', async (base, calls) => {
    assert.equal((await post(base, '{"targetRole": ', true)).status, 400);
    assert.equal(calls.length, 0);
  });
});

test('502 with public message when analyzer throws', async () => {
  const err = Object.assign(new Error('internal detail'), { publicMessage: 'Search failed.' });
  await withServer(async () => { throw err; }, async (base) => {
    const res = await post(base, valid);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'Search failed.' });
  });
});

// --- agent result handling ----------------------------------------------------
test('analyzeCareer returns only the final AI text (no tool messages)', async () => {
  const text = await analyzeCareer(valid, fakeAgent(okTrace('Final roadmap [1] https://example.com/jobs/backend')));
  assert.equal(text, 'Final roadmap [1] https://example.com/jobs/backend');
});

test('analyzeCareer strips URLs that were not retrieved by search', async () => {
  const text = await analyzeCareer(valid, fakeAgent(okTrace('See https://fake.example.org/made-up and https://example.com/jobs/backend.')));
  assert.doesNotMatch(text, /fake\.example\.org/);
  assert.match(text, /link removed/);
  assert.match(text, /https:\/\/example\.com\/jobs\/backend\./);
});

test('analyzeCareer fails clearly when no search was performed', async () => {
  await assert.rejects(
    analyzeCareer(valid, fakeAgent([new HumanMessage('p'), new AIMessage('Ungrounded answer')])),
    (e) => e.name === 'UpstreamError' && /could not perform market research/.test(e.publicMessage)
  );
});

test('analyzeCareer fails clearly when every search errored', async () => {
  const trace = [
    new HumanMessage('p'),
    toolCall('c1', 'q'),
    toolResult('c1', { error: 'Unauthorized: invalid API key' }),
    new AIMessage('Search failed, so evidence is insufficient.'),
  ];
  await assert.rejects(
    analyzeCareer(valid, fakeAgent(trace)),
    (e) => /web search failed/.test(e.publicMessage)
  );
});

test('analyzeCareer: 502 path on agent exception and empty final text', async () => {
  await assert.rejects(analyzeCareer(valid, { invoke: async () => { throw new Error('quota'); } }), /Agent invocation failed/);
  await assert.rejects(analyzeCareer(valid, fakeAgent(okTrace('   '))), /empty final answer/);
});

test('analyzeTrace counts partial failures and collects URLs', () => {
  const t = analyzeTrace([
    toolCall('a', 'q1'),
    toolResult('a', { results: [{ url: 'https://a.com' }, { url: 'https://b.com' }] }),
    toolCall('b', 'q2'),
    toolResult('b', { error: 'timeout' }),
  ]);
  assert.equal(t.toolCallCount, 2);
  assert.equal(t.successfulSearches, 1);
  assert.deepEqual(t.retrievedUrls, ['https://a.com', 'https://b.com']);
  assert.equal(t.searches[1].error, 'timeout');
});

test('extractFinalText skips AI messages that request tools', () => {
  assert.equal(extractFinalText([toolCall('x', 'q')]), '');
  assert.equal(extractFinalText(okTrace('done')), 'done');
});

test('stripUnretrievedUrls tolerates trailing slash/punctuation differences', () => {
  const { text, removed } = stripUnretrievedUrls('Src: https://a.com/x/, https://b.com', ['https://a.com/x']);
  assert.match(text, /https:\/\/a\.com\/x\//);
  assert.deepEqual(removed, ['https://b.com']);
});

test('user message includes profile, beginner marker and requested weeks', () => {
  const msg = buildUserMessage({ ...valid, currentSkills: [], weeksAvailable: 6 }, new Date('2026-12-02'));
  assert.match(msg, /Today's date: 2026-12-02/);
  assert.match(msg, /complete beginner/);
  assert.match(msg, /6-week roadmap/);
  assert.match(buildUserMessage(valid), /4-week roadmap/);
});
