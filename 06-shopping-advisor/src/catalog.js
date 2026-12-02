/**
 * Deterministic store business logic. All filtering, stock and price
 * arithmetic happens here in JavaScript — never in the LLM.
 */
import { PRODUCTS, CURRENCY } from './data/products.js';

export const formatINR = (n) => `${n < 0 ? '-' : ''}${CURRENCY} ${Math.abs(n).toLocaleString('en-IN')}`;
export const normalise = (s) => String(s).toLowerCase().trim().replace(/\s+/g, ' ');

/** "16GB" → 16, "512 MB" → 0.5; missing/unparseable → null (e.g. accessories). */
export function parseRamGB(ram) {
  if (typeof ram !== 'string') return null;
  const m = ram.trim().match(/^(\d+(?:\.\d+)?)\s*(GB|MB|TB)$/i);
  if (!m) return null;
  const value = Number(m[1]);
  const unit = m[2].toUpperCase();
  return unit === 'GB' ? value : unit === 'MB' ? value / 1024 : value * 1024;
}

/** Public view of a product with derived, store-verified fields. */
export function describeProduct(p) {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    price: p.price,
    formattedPrice: formatINR(p.price),
    ram: p.ram ?? null,
    stock: p.stock,
    inStock: p.stock > 0,
    availability: p.stock > 0 ? `In stock (${p.stock} units)` : 'Out of stock — not available for immediate purchase',
    source: 'store catalogue',
  };
}

/**
 * Resolves a product name: exact normalised match first, then partial
 * (query within name, or name within query). Multiple partial hits → ambiguous.
 */
export function resolveProduct(productName, products = PRODUCTS) {
  const q = normalise(productName);
  const exact = products.find((p) => normalise(p.name) === q);
  if (exact) return { status: 'found', product: exact };

  const partial = products.filter((p) => {
    const n = normalise(p.name);
    return n.includes(q) || q.includes(n) || n.split(' ').some((w) => w.length > 2 && q.split(' ').includes(w));
  });
  if (partial.length === 1) return { status: 'found', product: partial[0] };
  if (partial.length > 1) return { status: 'ambiguous', candidates: partial.map((p) => p.name) };
  return { status: 'not_found' };
}

const notFound = (requested, products) => ({
  found: false,
  requestedName: normalise(requested),
  message: `"${requested}" is not in the store catalogue.`,
  catalogue: products.map((p) => p.name),
});

const ambiguous = (requested, candidates) => ({
  found: false,
  ambiguous: true,
  requestedName: normalise(requested),
  message: `"${requested}" matches several products; ask the user which one they mean.`,
  candidates,
});

// --- search_product -------------------------------------------------------------
export function searchProduct(productName, products = PRODUCTS) {
  const r = resolveProduct(productName, products);
  if (r.status === 'ambiguous') return ambiguous(productName, r.candidates);
  if (r.status === 'not_found') return notFound(productName, products);
  return { found: true, product: describeProduct(r.product) };
}

// --- check_stock -----------------------------------------------------------------
export function checkStock(productName, products = PRODUCTS) {
  const r = resolveProduct(productName, products);
  if (r.status === 'ambiguous') return ambiguous(productName, r.candidates);
  if (r.status === 'not_found') return notFound(productName, products);
  const p = r.product;
  return {
    found: true,
    name: p.name,
    stock: p.stock,
    inStock: p.stock > 0,
    availability: describeProduct(p).availability,
    source: 'store catalogue',
  };
}

// --- filter_products ---------------------------------------------------------------
const CATEGORY_ALIASES = Object.freeze({
  laptops: 'laptop',
  notebook: 'laptop',
  notebooks: 'laptop',
  accessory: 'accessories',
  'computer accessories': 'accessories',
});

export function filterProducts({ category, maxPrice, minRamGB } = {}, products = PRODUCTS) {
  const requested = normalise(category);
  const cat = CATEGORY_ALIASES[requested] ?? requested;
  const categories = [...new Set(products.map((p) => p.category))];

  if (!categories.includes(cat)) {
    return {
      found: false,
      requestedCategory: requested,
      message: `No category "${requested}" in the store catalogue.`,
      availableCategories: categories,
    };
  }

  const matches = products
    .filter((p) => p.category === cat)
    .filter((p) => maxPrice === undefined || p.price <= maxPrice) // inclusive
    .filter((p) => {
      if (minRamGB === undefined) return true;
      const ram = parseRamGB(p.ram);
      return ram !== null && ram >= minRamGB; // products without RAM info cannot satisfy a RAM requirement
    })
    .sort((a, b) => a.price - b.price)
    .map(describeProduct);

  return {
    found: true,
    criteria: {
      category: cat,
      maxPrice: maxPrice ?? null,
      maxPriceInclusive: true,
      minRamGB: minRamGB ?? null,
    },
    matchCount: matches.length,
    inStockCount: matches.filter((m) => m.inStock).length,
    outOfStockCount: matches.filter((m) => !m.inStock).length,
    matches,
    note: matches.some((m) => !m.inStock)
      ? 'Out-of-stock matches are listed for transparency but must not be recommended as immediately purchasable.'
      : undefined,
  };
}

// --- calculate_bundle_price (bonus) ------------------------------------------------------
export function calculateBundle({ items, budget }, products = PRODUCTS) {
  const lines = [];
  const problems = [];

  for (const { productName, quantity = 1 } of items) {
    const r = resolveProduct(productName, products);
    if (r.status !== 'found') {
      problems.push(
        r.status === 'ambiguous'
          ? `"${productName}" is ambiguous (${r.candidates.join(', ')}).`
          : `"${productName}" is not in the store catalogue.`
      );
      continue;
    }
    const p = r.product;
    const subtotal = p.price * quantity;
    lines.push({
      name: p.name,
      unitPrice: p.price,
      quantity,
      subtotal,
      formattedSubtotal: formatINR(subtotal),
      stock: p.stock,
      inStock: p.stock > 0,
      enoughStock: p.stock >= quantity,
    });
  }

  if (problems.length) return { success: false, problems };

  const total = lines.reduce((acc, l) => acc + l.subtotal, 0);
  const result = {
    success: true,
    items: lines,
    total,
    formattedTotal: formatINR(total),
    allAvailable: lines.every((l) => l.enoughStock),
    unavailableItems: lines.filter((l) => !l.enoughStock).map((l) => l.name),
    source: 'store catalogue',
  };

  if (budget !== undefined) {
    const difference = budget - total;
    Object.assign(result, {
      budget,
      formattedBudget: formatINR(budget),
      withinBudget: difference >= 0,
      ...(difference >= 0
        ? { remaining: difference, formattedRemaining: formatINR(difference) }
        : { overBudgetBy: -difference, formattedOverBudgetBy: formatINR(-difference) }),
    });
  }
  return result;
}
