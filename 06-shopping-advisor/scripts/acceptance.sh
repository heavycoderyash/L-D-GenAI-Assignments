#!/usr/bin/env bash
# Sends the acceptance-test prompts to a running server.
# Usage: npm start (in another terminal), then: bash scripts/acceptance.sh
BASE="${BASE_URL:-http://localhost:3000}"

ask() {
  echo "=== $1"
  curl -s -w '\nHTTP %{http_code}\n\n' -X POST "$BASE/shopping/chat" \
    -H 'Content-Type: application/json' -d "{\"prompt\":\"$1\"}"
}

ask "What is the price of the MacBook Air?"
ask "Which laptops do you have under or equal to INR 60,000?"
ask "Is the Dell Inspiron available?"
ask "Recommend an available 16GB laptop within INR 60,000."
ask "Compare the ASUS Vivobook price in your store with online prices."
ask "I need a laptop and accessories within INR 60,000 total. What can I get?"
ask "What is an operating system?"
echo "##### Extra"
ask "I am a software engineering student looking for a laptop within 60000 with at least 16GB RAM. What should I buy from your store?"
ask "Do you sell the iPhone 15?"
ask "What is the total for 1 ASUS Vivobook, 1 Mechanical Keyboard and 1 Logitech Mouse? My budget is INR 60,000."
echo "=== Empty prompt (expect 400)"
curl -s -w '\nHTTP %{http_code}\n\n' -X POST "$BASE/shopping/chat" -H 'Content-Type: application/json' -d '{"prompt":"  "}'
