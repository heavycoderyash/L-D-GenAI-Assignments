/**
 * In-memory expense store. Starts from a copy of the starter data;
 * changes made by add_expense (bonus) are lost when the server restarts.
 */
import { STARTER_EXPENSES, MONTHLY_BUDGET } from './data/expenses.js';
import { normaliseCategory, formatINR } from './expenseService.js';

let expenses = STARTER_EXPENSES.map((e) => ({ ...e }));

/** Read-only snapshot for calculations (callers cannot mutate the store). */
export const getExpenses = () => expenses.map((e) => ({ ...e }));
export const getBudget = () => MONTHLY_BUDGET;

/** Only write path. Validates again here, independent of the Zod schema. */
export function addExpense({ category, amount }) {
  const cat = normaliseCategory(category);
  if (!cat || !/^[a-z][a-z &-]{0,29}$/.test(cat)) throw new Error('Invalid category.');
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive, finite number.');
  }
  const rounded = Math.round(amount * 100) / 100;
  const entry = { id: Math.max(0, ...expenses.map((e) => e.id)) + 1, category: cat, amount: rounded };
  expenses = [...expenses, entry];
  return { ...entry, formattedAmount: formatINR(rounded) };
}

/** Test helper: restore starter data. */
export function resetStore() {
  expenses = STARTER_EXPENSES.map((e) => ({ ...e }));
}
