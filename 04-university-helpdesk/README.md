# Assignment 04 — AI University Helpdesk Agent

An Express backend with a LangChain agent (`createAgent()` + Gemini via `ChatGoogle`). The agent answers student questions by calling **one custom tool**, `get_university_information`, which looks up internal university data. It does not guess. Tavily is not used.

## Project structure

```
04-university-helpdesk/
├── src/
│   ├── data/universityInformation.js  # Fictional starter data (kept separate from prompts)
│   ├── lookup.js       # Plain JS lookup: normalisation, plural/alias matching, not-found result
│   ├── tools.js        # tool() wrapper: name, description, Zod schema, execution log
│   ├── prompt.js       # Agent instructions (topic NAMES only, never the policy text)
│   ├── agent.js        # Model + createAgent (once), agent.invoke(), final-text extraction
│   ├── app.js          # Express app, request validation, POST /helpdesk/chat
│   ├── config.js       # Env vars (never logs the key)
│   └── server.js       # Entry point
├── scripts/
│   ├── test-tool.js    # Steps 2 & 4: test the lookup and tool.invoke() directly, no LLM
│   └── acceptance.sh   # Sends the acceptance prompts via curl
├── test/app.test.js    # Offline tests (lookup, tool/Zod, HTTP, agent result handling)
├── .env.example
└── package.json
```

## Setup and run

```bash
cd 04-university-helpdesk
npm install
cp .env.example .env         # add GEMINI_API_KEY (no Tavily key needed)
npm run test:tool            # test the lookup + tool without the LLM
npm test                     # offline tests
npm start                    # or: npm run dev
bash scripts/acceptance.sh   # with the server running
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Gemini API key |
| `GEMINI_MODEL` | yes | e.g. `gemini-3.5-flash-lite` |
| `GEMINI_TEMPERATURE` | no | Default `0.1` |
| `PORT` | no | Default `3000` |

## Endpoint

### `POST /helpdesk/chat`

```json
{ "prompt": "What happens if my attendance is 70%?" }
```

| Status | When | Body |
| --- | --- | --- |
| 200 | Answer generated | `{ "response": "A minimum attendance of 75% is required, so your 70% attendance falls below this threshold. ..." }` |
| 400 | Missing, empty or non-string `prompt` (≤ 1000 chars), malformed JSON | `{ "error": "Invalid request.", "details": ["prompt must not be empty."] }` |
| 502 | Model/agent failure or empty answer | `{ "error": "The AI service is currently unavailable. Please try again later." }` |

## The custom tool

| | |
| --- | --- |
| **Name** (LLM-facing) | `get_university_information` (the JS variable is `getUniversityInformationTool`) |
| **Description** | Retrieves the official policy for one topic, lists the available topics, and says to call once per topic |
| **Schema** | `z.object({ topic: z.string().trim().min(1).max(50).describe(...) })` |
| **Output** | `{"found":true,"topic","information"}` or `{"found":false,"message","availableTopics"}` |

- **Lookup** (`lookup.js`) is plain JavaScript. It lowercases, trims and collapses spaces, then tries an exact match, a singular/plural variant (`assignment` → `assignments`), and a small alias table (`exam` → `examination`, `tuition` → `fees`). Anything else returns a not-found result instead of throwing.
- **Zod** validates the tool's input shape: a wrong type, a missing topic or a blank topic is rejected before the callback runs. It does not decide whether a policy exists; the lookup does that.
- **Logging.** Every real execution is logged by the tool callback on the server, e.g. `[tool] get_university_information topic="fees" → FOUND (fees)`.

## Design notes

- **Facts only from the tool.** The system prompt lists the topic names but never the policy text, so the agent can't answer without calling the tool. A test checks that no policy text leaks into the prompt.
- **Automatic tool selection.** The model maps paraphrases to topics, e.g. "What time does the library close?" → `library`. For multi-topic questions it calls the tool once per topic.
- **No invented policy.** Missing information gets a not-found answer that suggests contacting the relevant office. The agent must not invent consequences (low attendance) or guarantees (a scholarship).
- **Final text only.** The last AI message without tool calls is returned. Tool calls and tool messages stay on the server.
- **Data-driven.** Change `src/data/universityInformation.js` and the answers change, with no retraining.

## Acceptance tests (`scripts/acceptance.sh`), observed with gemini-3.5-flash-lite

| Prompt | Expected | Tool calls (log) | Response |
| --- | --- | --- | --- |
| Can I enter the library at 9 PM? | Yes, within hours | `library` | "Yes … it is open from 8 AM to 10 PM." |
| When must I pay fees? | December 5 | `fees` | "The semester fee payment deadline is December 5." |
| Is 70% attendance enough? | Below 75% | `attendance` | "No … requires a minimum attendance of 75%. … the policy does not state the consequences … contact the academic administration." |
| When are exams and fees due? | Both topics | `examination`, `fees` | "End-term examinations begin on December 15, and the semester fee payment deadline is December 5." |
| What is the hostel Wi-Fi password? | Unavailable | `hostel` → NOT FOUND | "… not available in the helpdesk records. Please contact the relevant university office …" |
| Am I guaranteed a scholarship with 9.2 CGPA? | Eligible, not guaranteed | `scholarship` | "… eligible to apply for a merit scholarship, though it does not guarantee an award." |
| What time does the library close? (paraphrase) | 10 PM | `library` | "The library is open until 10 PM." |
| Assignment 2 days late? | 10%/day | `assignments` | "… 10% per day … you will receive a 20% penalty." |
| Empty / missing prompt | 400 | none | 400 |

### Terminal log excerpt

```
[helpdesk] prompt: "When are exams and fees due?"
[tool] get_university_information topic="examination" → FOUND (examination)
[tool] get_university_information topic="fees" → FOUND (fees)
[helpdesk]   messages=5 toolCalls=2 topics=[examination, fees]
[helpdesk] prompt: "What is the hostel Wi-Fi password?"
[tool] get_university_information topic="hostel" → NOT FOUND
[helpdesk]   messages=4 toolCalls=1 topics=[hostel]
```
