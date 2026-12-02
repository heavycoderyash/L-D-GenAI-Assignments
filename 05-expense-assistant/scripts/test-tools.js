// Steps 2–4: check business functions and tools directly (no LLM) against the reference table.
import { STARTER_EXPENSES, MONTHLY_BUDGET } from '../src/data/expenses.js';
import { getTotalExpenses, getCategoryExpenses, getExpenseBreakdown, getBudgetStatus } from '../src/expenseService.js';
import { ALL_TOOLS } from '../src/tools.js';

const data = [...STARTER_EXPENSES];
console.log('total        :', getTotalExpenses(data).formatted);
console.log('food         :', getCategoryExpenses(data, 'Food').formatted);
console.log('rent         :', getCategoryExpenses(data, 'rent').message);
console.log('breakdown    :', getExpenseBreakdown(data).categories.map((c) => `${c.category}=${c.total}`).join(', '));
console.log('budget       :', getBudgetStatus(data, MONTHLY_BUDGET).formatted);
console.log('+ INR 8,000  :', getBudgetStatus(data, MONTHLY_BUDGET, 8000).proposedPurchase);
console.log('empty data   :', getTotalExpenses([]).formatted, getExpenseBreakdown([]).highest);

console.log('\n--- tool.invoke()');
const [total, category, , budget, add] = ALL_TOOLS;
console.log(await total.invoke({}));
console.log(await category.invoke({ category: 'travel' }));
console.log(await budget.invoke({ proposedAmount: 8000 }));
console.log(await add.invoke({ category: 'food', amount: 100 })); // no authorization → refused
try {
  await category.invoke({ category: 5 });
} catch (e) {
  console.log('invalid type → rejected by Zod:', e.message.split('\n')[0]);
}
