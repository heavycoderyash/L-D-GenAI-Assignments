# Assignment 06 — AI Shopping Advisor and Market Comparison Agent

An Express backend with one LangChain agent (`createAgent()` + Gemini via `ChatGoogle`). It combines **internal store tools** (deterministic JavaScript over a fictional catalogue) with **external web research** (`TavilySearch`), which it uses only when the user asks for market or online comparisons.

## Project structure

```
06-shopping-advisor/
├── src/
│   ├── data/products.js  # Frozen fictional catalogue (INR)
│   ├── catalog.js        # Business logic: name resolution, filter, stock, bundle total, RAM parsing
│   ├── tools.js          # search_product, filter_products, check_stock, calculate_bundle_price (bonus)
│   ├── components.js     # TavilySearch (separate), model, createAgent with all tools (once)
│   ├── prompt.js         # Evidence-source rules, stock rules, comparison and citation rules
│   ├── advisor.js        # agent.invoke(), tool/search logging, final text, URL verification
│   ├── trace.js          # Message-trace analysis; only Tavily URLs are citable
│   ├── app.js            # Express, validation, POST /shopping/chat
│   ├── config.js         # Env vars (never logs keys)
│   └── server.js         # Entry point
├── scripts/
│   ├── test-tools.js     # Steps 2–4: business rules + tool.invoke(), no LLM or web
│   └── acceptance.sh     # Acceptance prompts via curl
├── test/app.test.js      # Offline tests
├── .env.example
└── package.json
```

## Setup and run

```bash
cd 06-shopping-advisor
npm install
cp .env.example .env         # add GEMINI_API_KEY and TAVILY_API_KEY
npm run test:tools           # verify business rules without the LLM
npm test                     # offline tests
npm start                    # or: npm run dev
bash scripts/acceptance.sh   # with the server running
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Gemini API key |
| `GEMINI_MODEL` | yes | e.g. `gemini-3.5-flash-lite` |
| `TAVILY_API_KEY` | yes | Tavily Search API key |
| `GEMINI_TEMPERATURE` | no | Default `0.2` |
| `TAVILY_MAX_RESULTS` | no | Default `5` |
| `TAVILY_SEARCH_DEPTH` | no | `basic` (default) or `advanced` |
| `PORT` | no | Default `3000` |

## Endpoint

### `POST /shopping/chat`

```json
{ "prompt": "I am a software engineering student looking for a laptop within 60000 with at least 16GB RAM. What should I buy from your store?" }
```

| Status | When | Body |
| --- | --- | --- |
| 200 | Answer generated | `{ "response": "Store:\n- ASUS Vivobook: INR 55,000, 16GB RAM, In stock (5 units available).\n- Dell Inspiron: INR 60,000, 16GB RAM, Out of stock (0 units).\n\nRecommendation:\nI recommend the ASUS Vivobook. ..." }` |
| 400 | Missing, blank or non-string `prompt` (≤ 1000 chars), malformed JSON | `{ "error": "Invalid request.", "details": [...] }` |
| 502 | Model/agent failure or empty answer | `{ "error": "The AI service is currently unavailable. Please try again later." }` |

## Tools

| Tool | Type | Zod schema | Responsibility |
| --- | --- | --- | --- |
| `search_product` | Custom | `{ productName: string }` | Exact lookup of one product: store price, RAM, stock |
| `filter_products` | Custom | `{ category: string, maxPrice?: number ≥ 0, minRamGB?: int ≥ 1 }` | Category/budget/RAM filter; every match includes stock |
| `check_stock` | Custom | `{ productName: string }` | Availability of one product |
| `calculate_bundle_price` | Custom (bonus) | `{ items: [{ productName, quantity? 1–20 }] (1–10), budget?: number ≥ 0 }` | Exact combined price, stock for those quantities, within/over budget |
| `tavily_search` | External | Tavily's own schema | Online prices and specs, used only for comparisons or market research |

### Business rules (`catalog.js`, all in JavaScript)

- **Name resolution:** lowercased and whitespace-normalised, then an exact match, then a partial match ("dell" → Dell Inspiron). Several partial matches return an **ambiguous** result with the candidates, and the agent asks the user to choose. Unknown products return `found:false` with the catalogue list.
- **`maxPrice` is inclusive:** the Dell Inspiron at exactly INR 60,000 matches a 60,000 budget.
- **RAM is compared as a number:** `"16GB"` becomes 16 (MB and TB are converted). Products without RAM (accessories) never satisfy a `minRamGB` filter.
- **Stock is always reported.** The filter returns out-of-stock matches with `inStock:false` and a note so they're transparent. The agent's instructions forbid presenting them as purchasable.
- **Bundles:** totals, the remaining amount or the overspend, and stock for the requested quantities are all calculated in JS. The model never adds prices.
- The catalogue is frozen, and no tool modifies it.

## Evidence rules (agent instructions)

| Claim | Source |
| --- | --- |
| Store price, RAM, stock, bundle totals | Store tools only. The instructions contain no catalogue prices (a test checks this) |
| Online prices, market info, specs not in the catalogue | `tavily_search` only, and only when asked for a comparison or market research |
| General knowledge ("What is an operating system?") | Direct answer, no tools |

For comparisons, answers must:
- Label "Store price" separately from "Online (external)".
- Say the catalogue lacks exact model numbers and configurations, so the comparison is approximate, not like-for-like.
- Cite only URLs that the search actually returned.

**Link verification.** `advisor.js` replaces any URL in the final answer that wasn't returned by a Tavily call in the same request. Store-tool results never count as citable sources.

## Acceptance tests (`scripts/acceptance.sh`), observed with gemini-3.5-flash-lite

| Prompt | Expected | Tools called (log) | Response |
| --- | --- | --- | --- |
| Price of MacBook Air? | INR 90,000 (internal) | `search_product` | "Store: … priced at INR 90,000 … in stock with 3 units" |
| Laptops ≤ INR 60,000? | Lenovo, ASUS, Dell; stock disclosed | `filter_products(laptop, 60000)` | All three, with Dell marked **Out of stock** |
| Is Dell Inspiron available? | Out of stock | `check_stock` | "…currently out of stock (0 units) and cannot be purchased immediately" |
| Available 16GB laptop ≤ INR 60,000 | ASUS Vivobook | `filter_products(laptop, 60000, 16)` | Recommends ASUS Vivobook; Dell listed as out of stock |
| Compare ASUS Vivobook with online prices | Internal + Tavily; model uncertainty | `search_product`, `tavily_search` | Store INR 55,000 vs online listings; notes configurations differ; 3 retrieved source URLs |
| Laptop + accessories ≤ INR 60,000 | Multiple lookups, budget-aware | `filter_products` ×2, `calculate_bundle_price` ×3 | ASUS Vivobook + Logitech Mouse = INR 56,500 (in stock, within budget); alternative INR 48,500 |
| What is an operating system? | Direct LLM answer | none | General explanation |
| *Extra:* example prompt from the brief | ASUS Vivobook | `filter_products(laptop, 60000, 16)` | ASUS Vivobook recommended; Dell out of stock |
| *Extra:* Do you sell the iPhone 15? | Not in catalogue | `search_product` → NOT FOUND | Says it isn't sold; lists what the store offers |
| *Bonus:* ASUS + keyboard + mouse, budget INR 60,000 | INR 60,000 total | `calculate_bundle_price` | "…INR 60,000, which matches your budget exactly. All three items are in stock" |
| Empty prompt | 400 | none | 400 |

No web search ran for any store-only question. The only Tavily call happened on the explicit comparison request.

### Terminal log excerpt

```
[advisor] prompt: "Compare the ASUS Vivobook price in your store with online prices."
[tool] search_product input={"productName":"ASUS Vivobook"} → ASUS Vivobook INR 55,000
[tool] tavily_search query="ASUS Vivobook 16GB RAM price online India" → 5 results
[advisor]   messages=6 toolCalls=2 [search_product, tavily_search] webSearches=1
[advisor] prompt: "What is an operating system?"
[advisor]   messages=2 toolCalls=0 (answered directly, no tools) webSearches=0
```

**Note:** the code guarantees that every cited link was really retrieved. It cannot guarantee that the model summarised the external prices on those pages correctly, and search results are not confirmed current prices. Open the cited links to check external figures.
