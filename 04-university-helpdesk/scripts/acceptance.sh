#!/usr/bin/env bash
# Sends the acceptance-test prompts to a running server.
# Usage: npm start (in another terminal), then: bash scripts/acceptance.sh
BASE="${BASE_URL:-http://localhost:3000}"

send() {
  echo "=== $1"
  curl -s -w '\nHTTP %{http_code}\n\n' -X POST "$BASE/helpdesk/chat" \
    -H 'Content-Type: application/json' -d "$2"
}
ask() { send "$1" "{\"prompt\":\"$1\"}"; }

ask "Can I enter the library at 9 PM?"
ask "When must I pay fees?"
ask "Is 70% attendance enough?"
ask "When are exams and fees due?"
ask "What is the hostel Wi-Fi password?"
ask "Am I guaranteed a scholarship with 9.2 CGPA?"
echo "##### Paraphrases / extra"
ask "What time does the library close?"
ask "I submitted my assignment 2 days late, what happens?"
ask "What happens if my attendance is 70%?"
send "Empty prompt (expect 400)" '{"prompt":"   "}'
send "Missing prompt (expect 400)" '{}'
