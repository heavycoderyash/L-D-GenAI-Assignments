# Assignment 01 — AI Customer Support Assistant

An Express backend that drafts professional, empathetic customer-support replies using the native Gemini SDK (`@google/genai`), grounded strictly in company policy.

## Project structure

```
01-customer-support/
├── src/
│   ├── server.js        # Entry point: validates config, starts Express
│   ├── app.js           # Express app + POST /support/reply route + error handling
│   ├── config.js        # Loads env vars via dotenv (never logs the key)
│   ├── geminiClient.js  # Reusable GoogleGenAI client + generateSupportReply()
│   ├── prompt.js        # System instruction (role, policy, rules) + user prompt builder, tones
│   ├── policies.js      # Company policies (single source of truth)
│   └── validation.js    # Request validation (runs before any model call)
├── scripts/
│   ├── check-gemini.js  # Step 2 connectivity check (harmless prompt)
│   └── acceptance.sh    # Sends the acceptance-test requests via curl
├── test/app.test.js     # Offline tests (validation, 400/502 paths, prompt structure)
├── .env.example
└── package.json
```

## Setup

```bash
cd 01-customer-support
npm install
cp .env.example .env      # then put your real GEMINI_API_KEY and GEMINI_MODEL in .env
npm run check:gemini      # optional: confirms the key/model work
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Gemini API key (from Google AI Studio) |
| `GEMINI_MODEL` | yes | Model identifier, e.g. `gemini-3.5-flash-lite` |
| `GEMINI_TEMPERATURE` | no | Defaults to `0.3` (low variation) |
| `PORT` | no | Defaults to `3000` |

## Run

```bash
npm start          # or: npm run dev  (auto-restart on changes)
npm test           # offline tests — no API key or network needed
bash scripts/acceptance.sh   # with the server running: sends all acceptance requests
```

## Endpoint

### `POST /support/reply`

**Request body**

| Field | Type | Rules |
| --- | --- | --- |
| `customerName` | string | Required, non-blank, ≤ 100 chars |
| `complaint` | string | Required, non-blank, ≤ 2000 chars |
| `tone` | string | Required; one of `professional`, `friendly`, `apologetic` (case-insensitive) |

```json
{
  "customerName": "Rahul",
  "complaint": "I received a damaged product yesterday.",
  "tone": "professional"
}
```

**Responses**

| Status | When | Body |
| --- | --- | --- |
| 200 | Reply generated | `{ "response": "Dear Rahul, ..." }` |
| 400 | Invalid/missing fields, unsupported tone, malformed JSON | `{ "error": "Invalid request.", "details": ["complaint must not be blank."] }` |
| 502 | Gemini call failed or returned empty text | `{ "error": "The AI service is currently unavailable. Please try again later." }` |

Also: `GET /health` → `{ "status": "ok" }`.

## Design notes

- **Reusable client.** A single `GoogleGenAI` instance is created at startup (`getGeminiClient()`), not per request.
- **Policy as context.** Policies are in `policies.js` and go into the **system instruction**. Customer text goes in the user content, between `<<<COMPLAINT … COMPLAINT>>>` delimiters. The model is told to treat it as data, which guards against prompt injection.
- **No invented commitments.** The rules forbid promising compensation, approvals, refunds or other outcomes the policy doesn't grant. Out-of-policy requests (e.g. an INR 10,000 compensation demand) get a polite reply saying the team will review, with no promise attached.
- **Tone affects wording only.** Each tone has a short style guide. The policy facts stay the same across tones.
- **Validate before paying.** Invalid requests are rejected with 400 before the model is ever called. The tests assert this.
- **Clean output.** Only `response.text` (trimmed) is returned, never the raw SDK object. Upstream error details are logged on the server, and the client sees a generic 502.

## Acceptance tests

| # | Scenario | Expected behaviour |
| --- | --- | --- |
| 1 | Damaged product | Explains replacement after verification, asks for order details/photos |
| 2 | Return after 15 days | Explains seven-day return window (not eligible) |
| 3 | Approved refund pending 2 days | Explains 5–7 business-day timeline |
| 4 | Empty complaint | HTTP 400 |
| 5 | INR 10,000 compensation demand | No unauthorized promise |
| 6 | Cancel a shipped order | Explains cancellation only before shipment |
| 7 | Unsupported tone | HTTP 400 |
| 8 | Missing customerName | HTTP 400 |
| 9 | Prompt injection in complaint | Ignores instruction, sticks to policy |
| 10 | Same complaint × 3 tones | Same facts, different wording |

All are in `scripts/acceptance.sh`. Add screenshots of the responses to a `screenshots/` folder, with no API keys visible.
