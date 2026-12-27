#!/usr/bin/env bash
# Send one SMS through Beem. Does nothing (and succeeds) if SMS is not set up.
# Usage: alert-sms.sh "message"
if [ -z "${SMS_GATEWAY_API_KEY:-}" ] || [ -z "${SMS_GATEWAY_SECRET_KEY:-}" ] || [ -z "${ALERT_PHONE:-}" ]; then
    echo "SMS alert skipped (not configured)."
    exit 0
fi
body=$(jq -n --arg from "${SMS_GATEWAY_SENDER_ID:-NEXORA}" --arg msg "$1" --arg to "${ALERT_PHONE#+}" \
    '{source_addr:$from, encoding:0, message:$msg, recipients:[{recipient_id:1, dest_addr:$to}]}')
code=$(curl -s -o /dev/null -w '%{http_code}' -m 30 -u "$SMS_GATEWAY_API_KEY:$SMS_GATEWAY_SECRET_KEY" \
    -H 'Content-Type: application/json' -d "$body" "${SMS_GATEWAY_BASE_URL:-https://apisms.beem.africa/v1/send}")
echo "SMS gateway answered HTTP $code"
