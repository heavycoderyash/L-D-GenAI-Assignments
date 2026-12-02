/**
 * Deterministic business logic — pure functions over (expenses, budget).
 * All arithmetic happens here in JavaScript; the LLM never calculates totals.
 */
import { CURRENCY } from './data/expenses.js';

export const formatINR = (amount) =>
  `${amount < 0 ? '-' : ''}${CURRENCY} ${Math.abs(amount).toLocaleString('en-IN')}`;
export const normaliseCategory = (c) => String(c).toLowerCase().trim().replace(/\s+/g, ' ');

const sum = (items) => items.reduce((acc, e) => acc + e.amount, 0);

export function listCategories(expenses) {
  return [...new Set(expenses.map((e) => e.category))];
}

export function getTotalExpenses(expenses) {
  const total = sum(expenses);
  return { total, formatted: formatINR(total), transactionCount: expenses.length, currency: CURRENCY };
}

export function getCategoryExpenses(expenses, category) {
  const requested = normaliseCategory(category);
  // Accept simple singular/plural variants (e.g. "utility" → "utilities" is not covered; exact or trailing-s only).
  const known = listCategories(expenses);
  const match = known.find((c) => c === requested || c === `${requested}s` || `${c}s` === requested);

  if (!match) {
    return {
      found: false,
      requestedCategory: requested,
      message: `No expenses are recorded under "${requested}".`,
      availableCategories: known,
    };
  }

  const items = expenses.filter((e) => e.category === match);
  const total = sum(items);
  return {
    found: true,
    category: match,
    total,
    formatted: formatINR(total),
    transactionCount: items.length,
    currency: CURRENCY,
  };
}

export function getExpenseBreakdown(expenses) {
  const grandTotal = sum(expenses);
  const totals = expenses.reduce((acc, e) => {
    acc[e.category] = (acc[e.category] ?? 0) + e.amount;
    return acc;
  }, {});

  const categories = Object.entries(totals)
    .map(([category, total]) => ({
      category,
      total,
      formatted: formatINR(total),
      sharePercent: grandTotal ? Math.round((total / grandTotal) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  const top = categories[0]?.total;
  return {
    categories,
    highest: categories.filter((c) => c.total === top).map((c) => c.category),
    lowest: categories.length
      ? categories.filter((c) => c.total === categories.at(-1).total).map((c) => c.category)
      : [],
    total: grandTotal,
    formattedTotal: formatINR(grandTotal),
    currency: CURRENCY,
  };
}

export function getBudgetStatus(expenses, budget, proposedAmount) {
  const total = sum(expenses);
  const remaining = budget - total;
  const status = {
    budget,
    totalSpent: total,
    remaining,
    formatted: { budget: formatINR(budget), totalSpent: formatINR(total), remaining: formatINR(remaining) },
    percentUsed: budget ? Math.round((total / budget) * 1000) / 10 : 0,
    overBudget: remaining < 0,
    currency: CURRENCY,
  };

  if (proposedAmount !== undefined) {
    const remainingAfter = remaining - proposedAmount;
    status.proposedPurchase = {
      amount: proposedAmount,
      formattedAmount: formatINR(proposedAmount),
      affordable: remainingAfter >= 0,
      remainingAfter,
      formattedRemainingAfter: formatINR(remainingAfter),
      ...(remainingAfter < 0 && {
        exceedsBudgetBy: -remainingAfter,
        formattedExceedsBy: formatINR(-remainingAfter),
      }),
    };
  }
  return status;
}
