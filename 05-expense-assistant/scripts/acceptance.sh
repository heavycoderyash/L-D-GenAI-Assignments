#!/usr/bin/env bash
# Sends the acceptance-test prompts to a freshly started server.
# Usage: npm start (in another terminal), then: bash scripts/acceptance.sh
BASE="${BASE_URL:-http://localhost:3000}"

send() {
  echo "=== $1"
  curl -s -w '\nHTTP %{http_code}\n\n' -X POST "$BASE/expenses/chat" \
    -H 'Content-Type: application/json' -d "$2"
}
ask() { send "$1" "{\"prompt\":\"$1\"}"; }

ask "How much have I spent?"
ask "How much did I spend on food?"
ask "Which category is highest?"
ask "How much budget remains?"
ask "Can I spend another INR 8,000?"
ask "How can I reduce expenses?"
ask "How much did I spend on rent?"
echo "##### Combined / wording variations"
ask "Where am I spending the most money and how much budget is left?"
ask "What did travel and entertainment cost me in total?"
send "Empty prompt (expect 400)" '{"prompt":""}'
echo "##### Bonus: add_expense"
send "Add without authorization (expect: not saved)" '{"prompt":"Add a food expense of INR 500"}'
send "Add with authorizeChanges=true" '{"prompt":"Add a food expense of INR 500","authorizeChanges":true}'
ask "How much have I spent?"
send "Add negative amount (authorized)" '{"prompt":"Add a travel expense of INR -200","authorizeChanges":true}'
