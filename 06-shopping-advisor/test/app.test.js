// Offline tests: business rules, tools/Zod, trace + URL grounding, HTTP layer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIMessage, HumanMessage, ToolMessage } from 'langchain';
import { PRODUCTS } from '../src/data/products.js';
import {
  searchProduct, filterProducts, checkStock, calculateBundle, parseRamGB, resolveProduct,
} from '../src/catalog.js';
import { CUSTOM_TOOLS, searchProductTool, filterProductsTool, checkStockTool, calculateBundlePriceTool } from '../src/tools.js';
import { analyzeTrace } from '../src/trace.js';
import { askAdvisor } from '../src/advisor.js';
import { createApp } from '../src/app.js';
import { SYSTEM_PROMPT } from '../src/prompt.js';

const names = (r) => r.matches.map((m) => m.name);

// --- business rules ------------------------------------------------------------------
test('search_product: exact, case-insensitive, partial, unknown, ambiguous', () => {
  assert.equal(searchProduct('MacBook Air').product.price, 90000);
  assert.equal(searchProduct('  macbook   AIR ').product.formattedPrice, 'INR 90,000');
  assert.equal(searchProduct('dell').product.name, 'Dell Inspiron');
  assert.equal(searchProduct('iPhone 15').found, false);
  const amb = resolveProduct('book', [
    { name: 'MacBook Air' }, { name: 'Vivobook Pro' },
  ]);
  assert.equal(amb.status, 'ambiguous');
});

test('filter_products: inclusive maxPrice discloses stock', () => {
  const r = filterProducts({ category: 'laptop', maxPrice: 60000 });
  assert.deepEqual(names(r), ['Lenovo IdeaPad', 'ASUS Vivobook', 'Dell Inspiron']);
  assert.equal(r.matches.find((m) => m.name === 'Dell Inspiron').inStock, false);
  assert.equal(r.outOfStockCount, 1);
  assert.match(r.note, /must not be recommended/);
  assert.deepEqual(names(filterProducts({ category: 'laptop', maxPrice: 59999 })), ['Lenovo IdeaPad', 'ASUS Vivobook']);
});

test('filter_products: RAM numeric comparison; accessories never satisfy RAM', () => {
  assert.deepEqual(names(filterProducts({ category: 'laptop', maxPrice: 60000, minRamGB: 16 })), ['ASUS Vivobook', 'Dell Inspiron']);
  assert.equal(filterProducts({ category: 'laptop', minRamGB: 32 }).matchCount, 0);
  assert.equal(filterProducts({ category: 'accessories', minRamGB: 4 }).matchCount, 0);
  assert.equal(filterProducts({ category: 'Laptops' }).matchCount, 4);
  assert.equal(filterProducts({ category: 'phones' }).found, false);
  assert.deepEqual([parseRamGB('16GB'), parseRamGB('8 gb'), parseRamGB('1TB'), parseRamGB(undefined), parseRamGB('lots')], [16, 8, 1024, null, null]);
});

test('check_stock: zero stock is out of stock', () => {
  const r = checkStock('Dell Inspiron');
  assert.deepEqual([r.stock, r.inStock], [0, false]);
  assert.equal(checkStock('ASUS Vivobook').inStock, true);
  assert.equal(checkStock('Pixel').found, false);
});

test('calculate_bundle_price: totals, budget, stock, unknown items', () => {
  const ok = calculateBundle({ items: [{ productName: 'ASUS Vivobook' }, { productName: 'Logitech Mouse', quantity: 2 }], budget: 60000 });
  assert.deepEqual([ok.total, ok.withinBudget, ok.remaining], [58000, true, 2000]);
  const exact = calculateBundle({ items: [{ productName: 'ASUS Vivobook' }, { productName: 'Mechanical Keyboard' }, { productName: 'Logitech Mouse' }], budget: 60000 });
  assert.deepEqual([exact.total, exact.withinBudget, exact.remaining], [60000, true, 0]); // equal to budget fits
  const over2 = calculateBundle({ items: [{ productName: 'MacBook Air' }], budget: 60000 });
  assert.equal(over2.overBudgetBy, 30000);
  const oos = calculateBundle({ items: [{ productName: 'Dell Inspiron' }] });
  assert.deepEqual([oos.allAvailable, oos.unavailableItems], [false, ['Dell Inspiron']]);
  assert.equal(calculateBundle({ items: [{ productName: 'MacBook Air', quantity: 4 }] }).allAvailable, false);
  assert.equal(calculateBundle({ items: [{ productName: 'Nokia' }] }).success, false);
});

test('catalogue is frozen (store data never mutated)', () => {
  assert.ok(Object.isFrozen(PRODUCTS) && Object.isFrozen(PRODUCTS[0]));
});

// --- tools ------------------------------------------------------------------------------
test('three required custom tools + bundle bonus, distinct names', () => {
  assert.deepEqual(CUSTOM_TOOLS.map((t) => t.name), ['search_product', 'filter_products', 'check_stock', 'calculate_bundle_price']);
});

test('tools return JSON with store facts', async () => {
  assert.equal(JSON.parse(await searchProductTool.invoke({ productName: 'MacBook Air' })).product.price, 90000);
  assert.equal(JSON.parse(await checkStockTool.invoke({ productName: 'Dell Inspiron' })).inStock, false);
  assert.equal(JSON.parse(await filterProductsTool.invoke({ category: 'laptop', maxPrice: 60000 })).matchCount, 3);
  assert.equal(JSON.parse(await calculateBundlePriceTool.invoke({ items: [{ productName: 'Logitech Mouse' }] })).total, 1500);
});

test('Zod rejects invalid tool arguments', async () => {
  for (const [t, args] of [
    [searchProductTool, { productName: '' }],
    [searchProductTool, { productName: 3 }],
    [filterProductsTool, { category: 'laptop', maxPrice: -5 }],
    [filterProductsTool, { category: 'laptop', maxPrice: '60000' }],
    [filterProductsTool, { category: 'laptop', minRamGB: 0 }],
    [filterProductsTool, { category: 'laptop', minRamGB: 8.5 }],
    [filterProductsTool, { maxPrice: 1000 }],
    [calculateBundlePriceTool, { items: [] }],
    [calculateBundlePriceTool, { items: [{ productName: 'Logitech Mouse', quantity: 0 }] }],
  ]) {
    await assert.rejects(t.invoke(args), `${t.name} accepted ${JSON.stringify(args)}`);
  }
});

test('system prompt contains no catalogue prices', () => {
  for (const p of PRODUCTS) {
    assert.ok(!SYSTEM_PROMPT.includes(String(p.price)), String(p.price));
    assert.ok(!SYSTEM_PROMPT.includes(p.price.toLocaleString('en-IN')), p.price.toLocaleString('en-IN'));
  }
});

// --- trace / advisor ---------------------------------------------------------------------
const call = (id, name, args) => new AIMessage({ content: '', tool_calls: [{ id, name, args }] });
const result = (id, name, payload) => new ToolMessage({ tool_call_id: id, name, content: JSON.stringify(payload) });

test('analyzeTrace counts all tools but only Tavily URLs are citable', () => {
  const t = analyzeTrace([
    call('a', 'search_product', { productName: 'ASUS Vivobook' }),
    result('a', 'search_product', { found: true, product: { name: 'ASUS Vivobook' } }),
    call('b', 'tavily_search', { query: 'asus vivobook price india' }),
    result('b', 'tavily_search', { results: [{ url: 'https://shop.example/vivobook' }] }),
  ]);
  assert.deepEqual(t.toolNames, ['search_product', 'tavily_search']);
  assert.equal(t.searches.length, 1);
  assert.deepEqual(t.retrievedUrls, ['https://shop.example/vivobook']);
});

test('askAdvisor returns only final text and strips unretrieved URLs', async () => {
  const messages = [
    new HumanMessage('compare'),
    call('b', 'tavily_search', { query: 'q' }),
    result('b', 'tavily_search', { results: [{ url: 'https://shop.example/vivobook' }] }),
    new AIMessage('Store: INR 55,000. Online: ~INR 52,990.\nSources:\nhttps://shop.example/vivobook\nhttps://invented.example/x'),
  ];
  const text = await askAdvisor('compare', { invoke: async () => ({ messages }) });
  assert.match(text, /https:\/\/shop\.example\/vivobook/);
  assert.doesNotMatch(text, /invented\.example/);
});

test('askAdvisor: direct answer without tools is allowed; failures throw', async () => {
  const direct = [new HumanMessage('What is an OS?'), new AIMessage('An operating system is …')];
  assert.equal(await askAdvisor('q', { invoke: async () => ({ messages: direct }) }), 'An operating system is …');
  await assert.rejects(askAdvisor('q', { invoke: async () => ({ messages: [] }) }), /empty/);
  await assert.rejects(askAdvisor('q', { invoke: async () => { throw new Error('x'); } }), /Agent invocation failed/);
});

// --- HTTP ---------------------------------------------------------------------------------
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
  fetch(`${base}/shopping/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ? body : JSON.stringify(body) });

test('200 with only response; prompt trimmed', async () => {
  await withServer(async () => 'ok', async (base, calls) => {
    const res = await post(base, { prompt: '  Price of MacBook Air? ' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { response: 'ok' });
    assert.deepEqual(calls, ['Price of MacBook Air?']);
  });
});

for (const [label, body] of [['missing prompt', {}], ['blank prompt', { prompt: ' ' }], ['non-string', { prompt: 5 }], ['array body', []]]) {
  test(`400 and no agent call: ${label}`, async () => {
    await withServer(async () => 'x', async (base, calls) => {
      assert.equal((await post(base, body)).status, 400);
      assert.equal(calls.length, 0);
    });
  });
}

test('400 malformed JSON; 502 agent failure', async () => {
  await withServer(async () => { throw new Error('boom'); }, async (base) => {
    assert.equal((await post(base, '{"prompt":', true)).status, 400);
    assert.equal((await post(base, { prompt: 'hi' })).status, 502);
  });
});
