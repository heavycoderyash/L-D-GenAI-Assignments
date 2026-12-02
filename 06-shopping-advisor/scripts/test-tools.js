// Steps 2–4: verify business rules and tool.invoke() directly (no LLM, no web search).
import { searchProduct, filterProducts, checkStock, calculateBundle, parseRamGB } from '../src/catalog.js';
import { CUSTOM_TOOLS } from '../src/tools.js';

const names = (r) => r.matches.map((m) => `${m.name}${m.inStock ? '' : ' (OUT)'}`).join(', ');

console.log('search "macbook air" :', searchProduct('macbook air').product.formattedPrice);
console.log('search "dell"        :', searchProduct('dell').product.name);
console.log('search "iphone"      :', searchProduct('iphone').message);
console.log('stock Dell Inspiron  :', checkStock('Dell Inspiron').availability);
console.log('laptops <= 60000     :', names(filterProducts({ category: 'laptop', maxPrice: 60000 })));
console.log('laptops <= 60000 16GB:', names(filterProducts({ category: 'laptops', maxPrice: 60000, minRamGB: 16 })));
console.log('laptops 32GB         :', filterProducts({ category: 'laptop', minRamGB: 32 }).matchCount, 'matches');
console.log('accessories 8GB RAM  :', filterProducts({ category: 'accessories', minRamGB: 8 }).matchCount, 'matches');
console.log('phones               :', filterProducts({ category: 'phones' }).message);
console.log('parseRamGB           :', parseRamGB('16GB'), parseRamGB(undefined));
const b = calculateBundle({ items: [{ productName: 'ASUS Vivobook' }, { productName: 'Logitech Mouse' }], budget: 60000 });
console.log('bundle ASUS+mouse    :', b.formattedTotal, b.withinBudget ? `remaining ${b.formattedRemaining}` : `over ${b.formattedOverBudgetBy}`);

console.log('\n--- tool.invoke()');
const [search, filter, stock] = CUSTOM_TOOLS;
console.log(await search.invoke({ productName: 'MacBook Air' }));
console.log(await stock.invoke({ productName: 'Dell Inspiron' }));
await filter.invoke({ category: 'laptop', maxPrice: 60000, minRamGB: 16 });
for (const bad of [{ category: 'laptop', maxPrice: -1 }, { category: 'laptop', minRamGB: 0 }, { category: 'laptop', maxPrice: '60000' }]) {
  try {
    await filter.invoke(bad);
    console.log('accepted (unexpected):', bad);
  } catch {
    console.log('rejected by Zod:', JSON.stringify(bad));
  }
}
