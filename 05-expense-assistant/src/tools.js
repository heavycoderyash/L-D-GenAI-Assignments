import { tool } from 'langchain';
import { z } from 'zod';
import {
  getTotalExpenses,
  getCategoryExpenses,
  getExpenseBreakdown,
  getBudgetStatus,
} from './expenseService.js';
import { getExpenses, getBudget, addExpense } from './expenseStore.js';

const logTool = (name, input, summary) =>
  console.log(`[tool] ${name} input=${JSON.stringify(input)} → ${summary}`);

const MAX_AMOUNT = 10_000_000;

// 1. Total spending ---------------------------------------------------------
export const getTotalExpensesTool = tool(
  async (input) => {
    const r = getTotalExpenses(getExpenses());
    logTool('get_total_expenses', input, r.formatted);
    return JSON.stringify(r);
  },
  {
    name: 'get_total_expenses',
    description: 'Returns the total amount spent this month across all categories (INR), with the number of transactions.',
    schema: z.object({}),
  }
);

// 2. One category ---------------------------------------------------------------
export const getCategoryExpensesTool = tool(
  async (input) => {
    const r = getCategoryExpenses(getExpenses(), input.category);
    logTool('get_category_expenses', input, r.found ? `${r.category} ${r.formatted}` : 'NOT FOUND');
    return JSON.stringify(r);
  },
  {
    name: 'get_category_expenses',
    description:
      'Returns the total spent in ONE spending category (e.g. food, travel). ' +
      'If the category has no recorded expenses, returns found:false with the list of recorded categories.',
    schema: z.object({
      category: z
        .string()
        .trim()
        .min(1)
        .max(30)
        .describe('A single spending category name in lowercase, e.g. "food", "travel", "shopping", "rent".'),
    }),
  }
);

// 3. Breakdown ------------------------------------------------------------------
export const getExpenseBreakdownTool = tool(
  async (input) => {
    const r = getExpenseBreakdown(getExpenses());
    logTool('get_expense_breakdown', input, `${r.categories.length} categories, highest=${r.highest.join('/')}`);
    return JSON.stringify(r);
  },
  {
    name: 'get_expense_breakdown',
    description:
      'Returns spending grouped by category (sorted highest first) with amounts, percentage share of total, ' +
      'and the highest and lowest categories. Use for comparisons, "where am I spending most", and saving suggestions.',
    schema: z.object({}),
  }
);

// 4. Budget status --------------------------------------------------------------
export const getBudgetStatusTool = tool(
  async (input) => {
    const r = getBudgetStatus(getExpenses(), getBudget(), input.proposedAmount);
    const extra = r.proposedPurchase
      ? `, proposed ${r.proposedPurchase.formattedAmount} → ${r.proposedPurchase.affordable ? 'affordable' : `exceeds by ${r.proposedPurchase.formattedExceedsBy}`}`
      : '';
    logTool('get_budget_status', input, `remaining ${r.formatted.remaining}${extra}`);
    return JSON.stringify(r);
  },
  {
    name: 'get_budget_status',
    description:
      'Returns the monthly budget, total spent, remaining balance and percentage used. ' +
      'Optionally pass proposedAmount to check whether a planned purchase fits: it returns the balance after the ' +
      'purchase and, if it does not fit, the exact amount by which it exceeds the budget.',
    schema: z.object({
      proposedAmount: z
        .number()
        .positive()
        .max(MAX_AMOUNT)
        .optional()
        .describe('Optional amount in INR of a planned additional purchase to check against the remaining budget.'),
    }),
  }
);

// Bonus: add_expense (write) -------------------------------------------------------
/**
 * Authorization is enforced HERE in application logic, not by the prompt:
 * the HTTP request must carry authorizeChanges:true, which the server passes
 * to the agent run as config.configurable.allowWrites. Without it the tool
 * refuses, whatever the model decides.
 */
export const addExpenseTool = tool(
  async (input, config) => {
    const allowed = config?.configurable?.allowWrites === true;
    if (!allowed) {
      logTool('add_expense', input, 'REFUSED (not authorized)');
      return JSON.stringify({
        success: false,
        error: 'not_authorized',
        message:
          'Adding expenses requires explicit authorization. The user must resend the request with "authorizeChanges": true.',
      });
    }
    try {
      const entry = addExpense(input);
      logTool('add_expense', input, `ADDED id=${entry.id}`);
      return JSON.stringify({
        success: true,
        added: entry,
        note: 'Saved in memory only; changes are lost when the server restarts.',
      });
    } catch (err) {
      logTool('add_expense', input, `REJECTED (${err.message})`);
      return JSON.stringify({ success: false, error: 'invalid_input', message: err.message });
    }
  },
  {
    name: 'add_expense',
    description:
      'Records a NEW expense in the in-memory data. Only use when the user explicitly asks to add/record an expense. ' +
      'Requires server-side authorization; returns success:false if not authorized.',
    schema: z.object({
      category: z.string().trim().min(1).max(30).describe('Spending category in lowercase, e.g. "food".'),
      amount: z.number().positive().max(MAX_AMOUNT).describe('Positive expense amount in INR.'),
    }),
  }
);

export const READ_TOOLS = [getTotalExpensesTool, getCategoryExpensesTool, getExpenseBreakdownTool, getBudgetStatusTool];
export const ALL_TOOLS = [...READ_TOOLS, addExpenseTool];
