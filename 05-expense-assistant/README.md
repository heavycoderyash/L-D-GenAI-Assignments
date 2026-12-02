# Assignment 05 — AI Smart Expense Assistant

An Express backend with a LangChain **multi-tool agent** (`createAgent()` + Gemini via `ChatGoogle`). It answers natural-language questions about a month of spending. **All arithmetic is done in JavaScript** by four Zod-validated tools; the model chooses tools and explains the results, but never calculates. The bonus `add_expense` tool requires explicit authorization, enforced in application code.

## Project structure

```
05-expense-assistant/
├── src/
│   ├── data/expenses.js   # Frozen starter data, monthly budget (INR)
│   ├── expenseService.js  # Pure, deterministic calculations (filter/reduce)
│   ├── expenseStore.js    # In-memory store: read-only snapshots + validated addExpense (bonus)
│   ├── tools.js           # 4 read tools + add_expense, each tool() + Zod schema + execution log
│   ├── prompt.js          # Agent instructions (no figures: every number must come from a tool)
│   ├── agent.js           # Model + createAgent (once), invoke with configurable.allowWrites
│   ├── app.js             # Express, request validation, POST /expenses/chat
│   ├── config.js          # Env vars (never logs the key)
│   └── server.js          # Entry point
├── scripts/
│   ├── test-tools.js      # Steps 2–4: business functions + tool.invoke(), no LLM
│   └── acceptance.sh      # Acceptance prompts + bonus flow via curl
├── test/app.test.js       # Offline tests
├── .env.example
└── package.json
```

## Setup and run

```bash
cd 05-expense-assistant
npm install
cp .env.example .env         # add GEMINI_API_KEY (no Tavily needed)
npm run test:tools           # check calculations against the reference table
npm test                     # offline tests
npm start                    # or: npm run dev
bash scripts/acceptance.sh   # run against a freshly started server
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Gemini API key |
| `GEMINI_MODEL` | yes | e.g. `gemini-3.5-flash-lite` |
| `GEMINI_TEMPERATURE` | no | Default `0.1` |
| `PORT` | no | Default `3000` |

## Endpoint

### `POST /expenses/chat`

| Field | Type | Rules |
| --- | --- | --- |
| `prompt` | string | Required, non-blank, ≤ 1000 chars |
| `authorizeChanges` | boolean | **Optional (bonus)**, default `false`. Must be `true` for `add_expense` to modify data |

```json
{ "prompt": "Where am I spending the most money and how much budget is left?" }
```

| Status | When | Body |
| --- | --- | --- |
| 200 | Answer generated | `{ "response": "You are spending the most money on shopping, which totals INR 5,500 (40.7% of your spending). You have INR 6,500 remaining in your budget." }` |
| 400 | Missing/blank/non-string prompt, non-boolean `authorizeChanges`, malformed JSON | `{ "error": "Invalid request.", "details": [...] }` |
| 502 | Model/agent failure or empty answer | `{ "error": "The AI service is currently unavailable. Please try again later." }` |

## Tools

| Tool | Zod schema | Returns (JS-calculated) |
| --- | --- | --- |
| `get_total_expenses` | `z.object({})` | `total`, `formatted`, `transactionCount` |
| `get_category_expenses` | `{ category: string (1–30) }` | `found`, `category`, `total`, `formatted` or `found:false` + `availableCategories` |
| `get_expense_breakdown` | `z.object({})` | Categories sorted by amount with `sharePercent`, `highest`/`lowest` (ties included), total |
| `get_budget_status` | `{ proposedAmount?: positive number }` | `budget`, `totalSpent`, `remaining`, `percentUsed`; with `proposedAmount`: `affordable`, `remainingAfter`, `exceedsBudgetBy` |
| `add_expense` *(bonus)* | `{ category: string, amount: positive number }` | `success` + added entry, or `not_authorized` / `invalid_input` |

- **Deterministic.** `expenseService.js` uses only `filter`/`reduce`/`sort`. The breakdown sums amounts per category; it doesn't count records. Formatted strings (e.g. `INR 5,500`) are produced in JS, so the model never formats or adds numbers.
- **Read-only.** The starter data is frozen, and read tools get copies, so they can't mutate it.
- **Unknown categories** consistently return `found:false` with the categories that do exist, rather than a misleading 0.
- **Proposed purchases.** `get_budget_status` was extended with an optional `proposedAmount`, as Step 7 allows, so "Can I spend another INR 8,000?" is answered by JS arithmetic.
- **Logging.** Every real tool execution is logged with its name and input, e.g. `[tool] get_budget_status input={"proposedAmount":8000} → remaining INR 6,500, proposed INR 8,000 → exceeds by INR 1,500`.

## Bonus: `add_expense` and authorization

- **Authorization is an application check, not a prompt rule.** The client must send `"authorizeChanges": true`. The server passes this to the agent run as `config.configurable.allowWrites`, and the tool callback checks it before writing. Without it, the tool returns `not_authorized` and nothing changes, whatever the model decides. Only a real boolean `true` counts: `"true"` gets a 400 and `"yes"` is refused.
- **Amount validation** happens twice: Zod (`z.number().positive()`) and the store (`Number.isFinite`, `> 0`, category format).
- **Changes are in memory only and reset when the server restarts.** The tool's result and the server's startup log both say so.

## Acceptance tests (`scripts/acceptance.sh`), observed with gemini-3.5-flash-lite

| Prompt | Expected | Tools called | Response |
| --- | --- | --- | --- |
| How much have I spent? | INR 13,500 | `get_total_expenses` | "…a total of INR 13,500 across 10 transactions" |
| How much did I spend on food? | INR 2,200 | `get_category_expenses(food)` | "…INR 2,200 on food across 3 transactions" |
| Which category is highest? | Shopping | `get_expense_breakdown` | "…shopping at INR 5,500 … 40.7%" |
| How much budget remains? | INR 6,500 | `get_budget_status` | "INR 6,500 remaining out of your INR 20,000 … (67.5% used)" |
| Can I spend another INR 8,000? | Exceeds by INR 1,500 | `get_budget_status(proposedAmount: 8000)` | "…would exceed your remaining budget of INR 6,500 by INR 1,500" |
| How can I reduce expenses? | Grounded suggestions | `get_expense_breakdown` | Shopping INR 5,500 (40.7%), entertainment/food INR 2,200; cut discretionary before utilities |
| How much did I spend on rent? | No recorded category | `get_category_expenses(rent)` → NOT FOUND | "No recorded expenses in 'rent'… categories that exist are…" |
| Most spending + budget left (combined) | Both | `get_expense_breakdown`, `get_budget_status` | Shopping INR 5,500; INR 6,500 remaining |
| Empty prompt | 400 | none | 400 |
| *Bonus:* add INR 500 food, no authorization | Not saved | `add_expense` → REFUSED | Asks the user to authorize |
| *Bonus:* same, `authorizeChanges: true` | Saved | `add_expense` → ADDED id=11 | Confirms; mentions the reset on restart |
| *Bonus:* total afterwards | INR 14,000 | `get_total_expenses` | "INR 14,000 … across 11 transactions" |
| *Bonus:* add INR -200 (authorized) | Rejected | `add_expense` rejected by Zod before the callback ran | "Expense amounts must be positive…" |

**Known limitation:** no tool sums an arbitrary set of categories. "Travel and entertainment in total" gets both amounts listed (INR 1,800 and INR 2,200) rather than a sum, because the assistant is told never to do arithmetic itself.
