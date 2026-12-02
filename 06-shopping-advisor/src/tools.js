import { tool } from 'langchain';
import { z } from 'zod';
import { searchProduct, filterProducts, checkStock, calculateBundle } from './catalog.js';

const logTool = (name, input, summary) =>
  console.log(`[tool] ${name} input=${JSON.stringify(input)} → ${summary}`);

const lookupSummary = (r) =>
  r.found ? 'FOUND' : r.ambiguous ? `AMBIGUOUS (${r.candidates.join(' / ')})` : 'NOT FOUND';

const productName = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .describe('Product name as the user wrote it, e.g. "MacBook Air" or "ASUS Vivobook".');

// 1. Exact product lookup ---------------------------------------------------------
export const searchProductTool = tool(
  async (input) => {
    const r = searchProduct(input.productName);
    logTool('search_product', input, r.found ? `${r.product.name} ${r.product.formattedPrice}` : lookupSummary(r));
    return JSON.stringify(r);
  },
  {
    name: 'search_product',
    description:
      'STORE CATALOGUE: look up ONE specific product by name and return its store price (INR), category, RAM and stock. ' +
      'Use for "price of X", "details of X". Returns found:false (with catalogue or candidates) if missing/ambiguous.',
    schema: z.object({ productName }),
  }
);

// 2. Filtering ----------------------------------------------------------------------
export const filterProductsTool = tool(
  async (input) => {
    const r = filterProducts(input);
    logTool(
      'filter_products',
      input,
      r.found ? `${r.matchCount} match(es), ${r.inStockCount} in stock: ${r.matches.map((m) => m.name).join(', ') || '-'}` : 'UNKNOWN CATEGORY'
    );
    return JSON.stringify(r);
  },
  {
    name: 'filter_products',
    description:
      'STORE CATALOGUE: list products in a category, optionally within a maximum price (inclusive) and minimum RAM. ' +
      'Every match includes stock/inStock. Use for budget or specification searches such as "laptops under 60000 with 16GB RAM".',
    schema: z.object({
      category: z.string().trim().min(1).max(50).describe('Store category: "laptop" or "accessories".'),
      maxPrice: z
        .number()
        .nonnegative()
        .max(10_000_000)
        .optional()
        .describe('Optional maximum price in INR (inclusive: a product priced exactly at maxPrice matches).'),
      minRamGB: z
        .number()
        .int()
        .positive()
        .max(256)
        .optional()
        .describe('Optional minimum RAM in GB, e.g. 16. Products without RAM (accessories) never satisfy it.'),
    }),
  }
);

// 3. Stock ---------------------------------------------------------------------------
export const checkStockTool = tool(
  async (input) => {
    const r = checkStock(input.productName);
    logTool('check_stock', input, r.found ? `${r.name} stock=${r.stock}` : lookupSummary(r));
    return JSON.stringify(r);
  },
  {
    name: 'check_stock',
    description:
      'STORE CATALOGUE: check whether ONE specific product is available in the store and how many units are in stock. ' +
      'Use for "is X available / in stock?".',
    schema: z.object({ productName }),
  }
);

// 4. Bonus: bundle price -----------------------------------------------------------------
export const calculateBundlePriceTool = tool(
  async (input) => {
    const r = calculateBundle(input);
    logTool(
      'calculate_bundle_price',
      input,
      r.success
        ? `total ${r.formattedTotal}${r.budget !== undefined ? (r.withinBudget ? ' (within budget)' : ` (over by ${r.formattedOverBudgetBy})`) : ''}`
        : `FAILED (${r.problems.join(' ')})`
    );
    return JSON.stringify(r);
  },
  {
    name: 'calculate_bundle_price',
    description:
      'STORE CATALOGUE: calculate the exact combined store price of several selected products (with quantities), ' +
      'check stock for the quantities, and optionally compare the total against a budget. ' +
      'Use whenever the user wants several items together (e.g. laptop + mouse within a budget). Never add prices yourself.',
    schema: z.object({
      items: z
        .array(
          z.object({
            productName,
            quantity: z.number().int().min(1).max(20).optional().describe('Units of this product (default 1).'),
          })
        )
        .min(1)
        .max(10)
        .describe('Selected store products.'),
      budget: z.number().nonnegative().max(10_000_000).optional().describe('Optional total budget in INR.'),
    }),
  }
);

export const CUSTOM_TOOLS = [searchProductTool, filterProductsTool, checkStockTool, calculateBundlePriceTool];
