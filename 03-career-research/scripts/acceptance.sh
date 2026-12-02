#!/usr/bin/env bash
# Sends the acceptance-test requests to a running server.
# Usage: npm start (in another terminal), then: bash scripts/acceptance.sh
# Search-failure test: restart the server with an invalid Tavily key, e.g.
#   TAVILY_API_KEY=invalid npm start   then   bash scripts/acceptance.sh failure
BASE="${BASE_URL:-http://localhost:3000}"

send() {
  echo "=== $1"
  curl -s -w '\nHTTP %{http_code}\n\n' -X POST "$BASE/career/analyze" \
    -H 'Content-Type: application/json' -d "$2"
}

if [ "$1" = "failure" ]; then
  send "5. Search failure (server started with invalid TAVILY_API_KEY)" \
    '{"targetRole":"Backend Developer","currentSkills":["Node.js"],"experienceLevel":"Fresher","location":"India"}'
  exit 0
fi

send "1. Frontend role, React skills" \
  '{"targetRole":"Frontend Developer","currentSkills":["HTML","CSS","JavaScript","React"],"experienceLevel":"Fresher","location":"India"}'
send "2. Backend role, Node.js skills" \
  '{"targetRole":"Backend Developer","currentSkills":["JavaScript","Node.js","Express","MongoDB"],"experienceLevel":"Fresher","location":"India"}'
send "3. AI Engineer, no AI skills (empty skills)" \
  '{"targetRole":"AI Engineer","currentSkills":[],"experienceLevel":"Fresher","location":"India"}'
send "4. Different location (Germany)" \
  '{"targetRole":"Backend Developer","currentSkills":["Java","Spring Boot"],"experienceLevel":"Junior (1 year)","location":"Berlin, Germany"}'
send "6. Missing target role (expect 400)" \
  '{"currentSkills":["Node.js"],"experienceLevel":"Fresher","location":"India"}'
send "7. currentSkills not an array (expect 400)" \
  '{"targetRole":"Backend Developer","currentSkills":"Node.js","experienceLevel":"Fresher","location":"India"}'
send "8. Bonus: weeksAvailable = 6" \
  '{"targetRole":"DevOps Engineer","currentSkills":["Linux","Python"],"experienceLevel":"Fresher","location":"Bangalore, India","weeksAvailable":6}'
