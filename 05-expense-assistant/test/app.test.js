// Offline tests: deterministic calculations, tools/Zod, authorization, HTTP layer.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { AIMessage, HumanMessage } from 'langchain';
import { STARTER_EXPENSES, MONTHLY_BUDGET } from '../src/data/expenses.js';
import {
  getTotalExpenses, getCategoryExpenses, getExpenseBreakdown, getBudgetStatus, formatINR,
} from '../src/expenseService.js';
import { getExpenses, resetStore } from '../src/expenseStore.js';
import {
  getTotalExpensesTool, getCategoryExpensesTool, getExpenseBreakdownTool, getBudgetStatusTool, addExpenseTool, ALL_TOOLS,
} from '../src/tools.js';
import { createApp, validateChatRequest } from '../src/app.js';
import { askExpenses, extractFinalText } from '../src/agent.js';
import { SYSTEM_PROMPT } from '../src/prompt.js';

const data = [...STARTER_EXPENSES];
const parse = async (p) => JSON.parse(await p);
beforeEach(() => resetStore());

// --- business functions vs reference table ---------------------------------------
test('reference values', () => {
  assert.equal(getTotalExpenses(data).total, 13500);
  const totals = Object.fromEntries(getExpenseBreakdown(data).categories.map((c) => [c.category, c.total]));
  assert.deepEqual(totals, { food: 2200, travel: 1800, shopping: 5500, entertainment: 2200, utilities: 1800 });
  const b = getBudgetStatus(data, MONTHLY_BUDGET);
  assert.equal(b.remaining, 6500);
  assert.equal(b.formatted.remaining, 'INR 6,500');
});

test('category lookup: case/space/plural tolerant; unknown → not found', () => {
  assert.equal(getCategoryExpenses(data, '  FOOD ').total, 2200);
  assert.equal(getCategoryExpenses(data, 'foods').total, 2200);
  const rent = getCategoryExpenses(data, 'rent');
  assert.equal(rent.found, false);
  assert.ok(rent.availableCategories.includes('shopping'));
});

test('breakdown: grouped by amount (not count), sorted, highest + ties', () => {
  const r = getExpenseBreakdown(data);
  assert.deepEqual(r.highest, ['shopping']);
  assert.deepEqual(r.lowest, ['travel', 'utilities']);
  assert.equal(r.categories[0].sharePercent, 40.7);
});

test('budget: proposed purchase exceeding and fitting; over-budget data', () => {
  const over = getBudgetStatus(data, MONTHLY_BUDGET, 8000).proposedPurchase;
  assert.deepEqual([over.affordable, over.exceedsBudgetBy, over.formattedExceedsBy], [false, 1500, 'INR 1,500']);
  const fits = getBudgetStatus(data, MONTHLY_BUDGET, 6500).proposedPurchase;
  assert.equal(fits.affordable, true);
  assert.equal(fits.remainingAfter, 0);
  assert.equal(getBudgetStatus(data, 10000).overBudget, true);
  assert.equal(formatINR(-1500), '-INR 1,500');
});

test('empty data is handled', () => {
  assert.equal(getTotalExpenses([]).total, 0);
  assert.deepEqual(getExpenseBreakdown([]).highest, []);
  assert.equal(getCategoryExpenses([], 'food').found, false);
});

test('read functions do not mutate the starter data', () => {
  const before = JSON.stringify(STARTER_EXPENSES);
  getExpenseBreakdown(getExpenses());
  getBudgetStatus(getExpenses(), MONTHLY_BUDGET, 100);
  assert.equal(JSON.stringify(STARTER_EXPENSES), before);
  assert.ok(Object.isFrozen(STARTER_EXPENSES[0]));
});

// --- tools --------------------------------------------------------------------------
test('four read tools + add_expense with distinct names', () => {
  assert.deepEqual(ALL_TOOLS.map((t) => t.name), [
    'get_total_expenses', 'get_category_expenses', 'get_expense_breakdown', 'get_budget_status', 'add_expense',
  ]);
});

test('tools return structured results', async () => {
  assert.equal((await parse(getTotalExpensesTool.invoke({}))).total, 13500);
  assert.equal((await parse(getCategoryExpensesTool.invoke({ category: 'food' }))).total, 2200);
  assert.deepEqual((await parse(getExpenseBreakdownTool.invoke({}))).highest, ['shopping']);
  assert.equal((await parse(getBudgetStatusTool.invoke({ proposedAmount: 8000 }))).proposedPurchase.exceedsBudgetBy, 1500);
});

test('Zod rejects invalid tool inputs', async () => {
  await assert.rejects(getCategoryExpensesTool.invoke({ category: 5 }));
  await assert.rejects(getCategoryExpensesTool.invoke({}));
  await assert.rejects(getBudgetStatusTool.invoke({ proposedAmount: -10 }));
  await assert.rejects(addExpenseTool.invoke({ category: 'food', amount: 0 }));
  await assert.rejects(addExpenseTool.invoke({ category: 'food', amount: '100' }));
});

test('add_expense refuses without authorization and leaves data unchanged', async () => {
  const r = await parse(addExpenseTool.invoke({ category: 'food', amount: 300 }));
  assert.equal(r.error, 'not_authorized');
  const r2 = await parse(addExpenseTool.invoke({ category: 'food', amount: 300 }, { configurable: { allowWrites: 'yes' } }));
  assert.equal(r2.error, 'not_authorized');
  assert.equal(getTotalExpenses(getExpenses()).total, 13500);
});

test('add_expense with authorization updates totals (in memory)', async () => {
  const r = await parse(addExpenseTool.invoke({ category: ' Food ', amount: 300 }, { configurable: { allowWrites: true } }));
  assert.equal(r.success, true);
  assert.deepEqual(r.added, { id: 11, category: 'food', amount: 300, formattedAmount: 'INR 300' });
  assert.equal(getTotalExpenses(getExpenses()).total, 13800);
  assert.equal(STARTER_EXPENSES.length, 10, 'starter array not mutated');
  resetStore();
  assert.equal(getTotalExpenses(getExpenses()).total, 13500);
});

test('system prompt contains no expense figures', () => {
  for (const n of ['13,500', '13500', '6,500', '5,500', '2,200', '20,000']) assert.ok(!SYSTEM_PROMPT.includes(n), n);
});

// --- HTTP ----------------------------------------------------------------------------------
async function withServer(ask, fn) {
  const calls = [];
  const app = createApp({ ask: async (p, o) => { calls.push([p, o]); return ask(p, o); } });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`, calls);
  } finally {
    server.close();
  }
}
const post = (base, body, raw = false) =>
  fetch(`${base}/expenses/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ? body : JSON.stringify(body) });

test('200 response; authorizeChanges defaults to false and is passed through', async () => {
  await withServer(async () => 'ok', async (base, calls) => {
    const res = await post(base, { prompt: ' How much have I spent? ' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: 'ok' });
    await post(base, { prompt: 'add 100 food', authorizeChanges: true });
    assert.deepEqual(calls, [['How much have I spent?', { allowWrites: false }], ['add 100 food', { allowWrites: true }]]);
  });
});

for (const [label, body] of [
  ['missing prompt', {}],
  ['blank prompt', { prompt: '  ' }],
  ['non-string prompt', { prompt: 1 }],
  ['non-boolean authorizeChanges', { prompt: 'x', authorizeChanges: 'true' }],
  ['array body', []],
]) {
  test(`400 and no agent call: ${label}`, async () => {
    await withServer(async () => 'x', async (base, calls) => {
      assert.equal((await post(base, body)).status, 400);
      assert.equal(calls.length, 0);
    });
  });
}

test('400 on malformed JSON; 502 on agent failure', async () => {
  await withServer(async () => { throw new Error('boom'); }, async (base) => {
    assert.equal((await post(base, '{"prompt":', true)).status, 400);
    assert.equal((await post(base, { prompt: 'hi' })).status, 502);
  });
});

test('validateChatRequest trims prompt', () => {
  assert.deepEqual(validateChatRequest({ prompt: ' a ' }).value, { prompt: 'a', allowWrites: false });
});

// --- agent result handling --------------------------------------------------------------------
test('askExpenses passes allowWrites via configurable and returns only final text', async () => {
  let seenConfig;
  const fake = { invoke: async (_in, cfg) => { seenConfig = cfg; return { messages: [new HumanMessage('q'), new AIMessage('INR 13,500')] }; } };
  assert.equal(await askExpenses('q', { allowWrites: true }, fake), 'INR 13,500');
  assert.equal(seenConfig.configurable.allowWrites, true);
  await assert.rejects(askExpenses('q', {}, { invoke: async () => ({ messages: [] }) }), /empty/);
  await assert.rejects(askExpenses('q', {}, { invoke: async () => { throw new Error('x'); } }), /Agent invocation failed/);
  assert.equal(extractFinalText([new AIMessage({ content: '', tool_calls: [{ id: '1', name: 't', args: {} }] })]), '');
});
