# Assignment 03 — AI Career Research Assistant

An Express backend with a **search-enabled LangChain agent** (`createAgent()` + `TavilySearch` + Gemini via `ChatGoogle`). It researches current job requirements for a role and location, compares them with a student's skills, and returns a grounded learning roadmap with source URLs.

## Project structure

```
03-career-research/
├── src/
│   ├── server.js       # Entry point: validates config, builds agent once, starts Express
│   ├── app.js          # Express app + POST /career/analyze + error handling
│   ├── config.js       # Env vars (never logs keys)
│   ├── components.js   # Reusable ChatGoogle model, TavilySearch tool, createAgent()
│   ├── prompt.js       # Agent instructions (research → compare → roadmap) + profile message
│   ├── careerAgent.js  # agent.invoke(), tool-execution logging, grounding checks, final text
│   ├── trace.js        # Message-trace analysis, final-answer extraction, URL verification
│   └── validation.js   # Request validation (runs before any model/search call)
├── scripts/
│   ├── check-keys.js   # Verifies Gemini + Tavily credentials (no secrets printed)
│   └── acceptance.sh   # Sends the acceptance-test requests via curl
├── test/app.test.js    # Offline tests with fake agent traces (no API calls)
├── .env.example
└── package.json
```

## Setup

```bash
cd 03-career-research
npm install
cp .env.example .env    # add GEMINI_API_KEY and TAVILY_API_KEY
npm run check:keys      # optional: confirms both credentials work
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Gemini API key (Google AI Studio) |
| `GEMINI_MODEL` | yes | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `TAVILY_API_KEY` | yes | Tavily Search API key (app.tavily.com) |
| `GEMINI_TEMPERATURE` | no | Default `0.2` |
| `TAVILY_MAX_RESULTS` | no | Results per search, default `5` |
| `TAVILY_SEARCH_DEPTH` | no | `basic` (default) or `advanced` |
| `PORT` | no | Default `3000` |

## Run

```bash
npm start                    # or: npm run dev
npm test                     # offline tests
bash scripts/acceptance.sh   # with the server running

# Search-failure scenario:
TAVILY_API_KEY=invalid npm start
bash scripts/acceptance.sh failure
```

## Endpoint

### `POST /career/analyze`

| Field | Type | Rules |
| --- | --- | --- |
| `targetRole` | string | Required, non-blank, ≤ 100 chars |
| `currentSkills` | string[] | Required array of non-blank strings (≤ 50 items). **An empty array is allowed** and means a complete beginner |
| `experienceLevel` | string | Required, non-blank, ≤ 50 chars |
| `location` | string | Required, non-blank, ≤ 100 chars |
| `weeksAvailable` | integer | **Optional (bonus)**, 1–24. The roadmap is adapted to this many weeks (default 4) |

```json
{
  "targetRole": "Backend Developer",
  "currentSkills": ["JavaScript", "Node.js", "Express", "MongoDB"],
  "experienceLevel": "Fresher",
  "location": "India"
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Analysis generated from at least one successful search | `{ "response": "1. Current Market Requirements (from search) ... 6. Sources ... Evidence note: ..." }` |
| 400 | Missing/blank fields, `currentSkills` not a string array, invalid `weeksAvailable`, malformed JSON | `{ "error": "Invalid request.", "details": ["targetRole is required and must be a string."] }` |
| 502 | Model failure, agent did not search, **all searches failed**, or empty answer | `{ "error": "Market research is currently unavailable because the web search failed ..." }` |

The `response` string contains six sections:
1. Current market requirements from search, with `[n]` citations
2. Existing strengths
3. Skill gaps and priorities (High / Medium / Low)
4. N-week learning roadmap
5. Project recommendations
6. Sources

It ends with an evidence note.

## How it works

1. **Components created once.** `ChatGoogle`, `TavilySearch` (`maxResults`, `topic: general`, `searchDepth`) and `createAgent({ model, tools, systemPrompt })` are each initialised once at startup.
2. **Agent instructions** say that market claims require search evidence. The agent must run focused searches for the role, level and location, find requirements that repeat across sources, separate observed evidence from recommendations, and never invent vacancies, statistics or links.
3. **`agent.invoke()`** runs the loop: user message → model tool call → Tavily result → … → final answer.
4. **Trace analysis** (`trace.js`) checks the message sequence:
   - Every Tavily call is logged to the terminal with its query and result count, or the error.
   - **No search performed** → 502. A market analysis without evidence is not returned.
   - **All searches failed** (e.g. invalid key, Tavily outage) → 502 with a clear explanation.
   - **Partial failure** → the agent is told to disclose limited evidence in its evidence note.
5. **Final text only.** The last AI message without tool calls is returned. Raw tool calls and tool results are never sent to the client.
6. **Link verification.** Every URL in the answer is checked against the URLs Tavily actually returned. Any other URL is replaced with `(link removed: not found in search results)`.
7. **Untrusted input.** Search results and the student profile are treated as data, not instructions.

### Example terminal log (actual tool execution)

```
[career-agent] request: role="Backend Developer" location="Berlin, Germany" skills=2
[career-agent]   tool #1 tavily_search query="junior backend developer job requirements berlin java spring boot 2026" → 5 results
[career-agent]   tool #2 tavily_search query="junior java developer skills berlin job market" → 5 results
[career-agent]   messages=6 toolCalls=2 successfulSearches=2
[career-agent]   done in 9.7s
```

Search failure (invalid Tavily key):
```
[career-agent]   tool #1 tavily_search query="backend developer fresher job requirements skills India 2026" → FAILED (Error 401: Unauthorized: missing or invalid API key.)
[career-agent]   tool #2 tavily_search query="backend developer fresher skills India" → FAILED (Error 401: Unauthorized: missing or invalid API key.)
[career-agent]   messages=6 toolCalls=2 successfulSearches=0
[career/analyze] upstream failure: All searches failed or returned no results.
```

## Acceptance tests (`scripts/acceptance.sh`)

| # | Scenario | Expected | Observed (gemini-3.5-flash-lite) |
| --- | --- | --- | --- |
| 1 | Frontend role, React skills | Frontend-specific roadmap | 200, gaps: TypeScript, API integration, Git/deployment, Tailwind; all six sections |
| 2 | Backend role, Node.js skills | Backend-specific roadmap | 200, gaps: SQL/PostgreSQL, auth and security, Docker, Redis/queues |
| 3 | AI Engineer, empty skills | Beginner-friendly plan | 200, Python → LLM APIs → RAG plan; says 4 weeks is very tight for a beginner |
| 4 | Backend in Berlin, Germany | Location-relevant research | 200, Berlin-focused searches; sources are mainly Berlin/Germany job postings (plus one Swiss report); Java/Spring-specific gaps (JPA, JUnit, Docker) |
| 5 | Search failure (invalid key) | Clear error or disclosure | 502, *"Market research is currently unavailable because the web search failed…"* |
| 6 | Missing target role | HTTP 400 | 400 |
| 7 | `currentSkills` not an array | HTTP 400 | 400 |
| 8 | Bonus: `weeksAvailable: 6` | Roadmap adapted | 200, 6-week roadmap |

**Known behaviour:** the instructions ask for at least two searches, but the model sometimes stops after one. The requirement to search before making market claims is enforced in code. The number of searches depends on the model, so check the terminal log when evaluating.
