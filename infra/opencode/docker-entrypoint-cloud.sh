#!/bin/sh
set -eu

TOKEN_FILE="${OPENCODE_TOKEN_FILE:-/home/opencode/.local/share/opencode/server-token.txt}"
TOKEN_DIR=$(dirname "$TOKEN_FILE")
PROVIDER_ID="${AI_PROVIDER_ID:-openai}"
PROVIDER_KEY="${AI_PROVIDER_API_KEY:-${OPENAI_API_KEY:-}}"
LISTEN_PORT="${OPENCODE_LISTEN_PORT:-4096}"
UPSTREAM_PORT="${OPENCODE_UPSTREAM_PORT:-4097}"
BASE_URL="http://127.0.0.1:${UPSTREAM_PORT}"

SERVER_PID=""
PROXY_PID=""
TMP_KEY_FILE=""
TMP_TOKEN_FILE=""

cleanup_tmp() {
  if [ -n "$TMP_KEY_FILE" ]; then
    rm -f "$TMP_KEY_FILE" 2>/dev/null || true
    TMP_KEY_FILE=""
  fi
  if [ -n "$TMP_TOKEN_FILE" ]; then
    rm -f "$TMP_TOKEN_FILE" 2>/dev/null || true
    TMP_TOKEN_FILE=""
  fi
}

handle_signal() {
  cleanup_tmp
  if [ -n "$PROXY_PID" ]; then
    kill -TERM "$PROXY_PID" 2>/dev/null || true
    set +e
    wait "$PROXY_PID"
    set -e
  fi
  if [ -n "$SERVER_PID" ]; then
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    set +e
    wait "$SERVER_PID"
    code=$?
    set -e
    exit "$code"
  fi
  exit 0
}

trap cleanup_tmp EXIT
trap handle_signal TERM INT

check_token_valid() {
  candidate_token="$1"
  [ -n "$candidate_token" ] || return 1
  candidate_b64=$(printf 'opencode:%s' "$candidate_token" | base64 | tr -d '\r\n')
  wget -q -T 5 -O /dev/null --header="Authorization: Basic $candidate_b64" "$BASE_URL/api/info" 2>/dev/null
}

opencode serve --service --hostname 127.0.0.1 --port "$UPSTREAM_PORT" "$@" &
SERVER_PID=$!

ready=0
attempt=0
while [ "$attempt" -lt 60 ]; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "[opencode-cloud] opencode serve exited during startup." >&2
    set +e
    wait "$SERVER_PID"
    code=$?
    set -e
    exit "${code:-1}"
  fi
  if wget -S -T 2 -O /dev/null "$BASE_URL/api/info" 2>&1 | grep -q 'HTTP/'; then
    ready=1
    break
  fi
  sleep 1
  attempt=$((attempt + 1))
done

if [ "$ready" -ne 1 ]; then
  echo "[opencode-cloud] Timed out waiting for OpenCode on $BASE_URL." >&2
  kill -TERM "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
  exit 1
fi

TOKEN=""
if [ -s "$TOKEN_FILE" ]; then
  TOKEN=$(tr -d '\r\n' < "$TOKEN_FILE" 2>/dev/null || true)
fi

if check_token_valid "$TOKEN"; then
  echo "[opencode-cloud] Reusing cached server token."
else
  echo "[opencode-cloud] Generating and redeeming new server token via opencode pair."
  PAIR_OUT=$(opencode pair --url "$BASE_URL" 2>&1 || true)
  PAIR_URL=$(printf '%s\n' "$PAIR_OUT" | grep -oE 'http://(127\.0\.0\.1|localhost):[0-9]+/auth/connect/[A-Za-z0-9_-]+' | head -n 1 || true)
  if [ -z "$PAIR_URL" ]; then
    echo "[opencode-cloud] Failed to obtain pairing URL from opencode pair." >&2
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
    exit 1
  fi

  REDEEM_JSON=$(wget -q -T 10 -O - "$PAIR_URL" 2>/dev/null || true)
  TOKEN=$(printf '%s' "$REDEEM_JSON" | tr -d '\r\n' | sed -n 's/.*"token"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')

  if ! check_token_valid "$TOKEN"; then
    echo "[opencode-cloud] Redeemed token failed /api/info verification." >&2
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
    exit 1
  fi

  mkdir -p "$TOKEN_DIR"
  chmod 700 "$TOKEN_DIR"
  OLD_UMASK=$(umask)
  umask 077
  TMP_TOKEN_FILE=$(mktemp "$TOKEN_DIR/.server-token.XXXXXX")
  umask "$OLD_UMASK"
  printf '%s\n' "$TOKEN" > "$TMP_TOKEN_FILE"
  chmod 600 "$TMP_TOKEN_FILE"
  mv -f "$TMP_TOKEN_FILE" "$TOKEN_FILE"
  TMP_TOKEN_FILE=""
  echo "[opencode-cloud] Saved verified server token."
fi

if [ -n "$PROVIDER_KEY" ]; then
  AUTH_B64=$(printf 'opencode:%s' "$TOKEN" | base64 | tr -d '\r\n')
  INTEGRATIONS_JSON=$(wget -q -T 10 -O - --header="Authorization: Basic $AUTH_B64" "$BASE_URL/api/integration" 2>/dev/null || true)
  CONN_STATE=$(printf '%s' "$INTEGRATIONS_JSON" | tr -d '\r\n' | awk -v pid="$PROVIDER_ID" '
    {
      pat = "\"id\":\"" pid "\",\"name\":"
      idx = index($0, pat)
      if (idx == 0) { print "missing"; exit }
      tail = substr($0, idx)
      cidx = index(tail, "\"connections\":")
      if (cidx == 0) { print "missing"; exit }
      after = substr(tail, cidx + 14)
      sub(/^[[:space:]]+/, "", after)
      if (substr(after, 1, 2) == "[]") { print "empty"; exit }
      print "connected"
    }
  ')

  if [ "$CONN_STATE" = "empty" ]; then
    OLD_UMASK=$(umask)
    umask 077
    TMP_KEY_FILE=$(mktemp /tmp/opencode-key.XXXXXX)
    umask "$OLD_UMASK"
    chmod 600 "$TMP_KEY_FILE"
    export PROVIDER_KEY
    awk 'BEGIN {
      k = ENVIRON["PROVIDER_KEY"]
      gsub(/\\/, "\\\\", k)
      gsub(/"/, "\\\"", k)
      gsub(/\r|\n/, "", k)
      printf "{\"key\":\"%s\"}", k
    }' > "$TMP_KEY_FILE"
    unset PROVIDER_KEY

    if wget -q -T 15 -O /dev/null \
      --header="Authorization: Basic $AUTH_B64" \
      --header="Content-Type: application/json" \
      --post-file="$TMP_KEY_FILE" \
      "$BASE_URL/api/integration/${PROVIDER_ID}/connect/key" 2>/dev/null; then
      echo "[opencode-cloud] Connected provider ${PROVIDER_ID} via API key."
    else
      echo "[opencode-cloud] Warning: failed to connect provider ${PROVIDER_ID} via API key." >&2
    fi
    rm -f "$TMP_KEY_FILE" 2>/dev/null || true
    TMP_KEY_FILE=""
  elif [ "$CONN_STATE" = "connected" ]; then
    echo "[opencode-cloud] Provider ${PROVIDER_ID} already has a connection; skipping bootstrap."
  else
    echo "[opencode-cloud] Warning: provider ${PROVIDER_ID} not found in /api/integration; skipping bootstrap." >&2
  fi
fi

echo "[opencode-cloud] Starting OAuth relay proxy on 0.0.0.0:${LISTEN_PORT} -> 127.0.0.1:${UPSTREAM_PORT}."
OPENCODE_RELAY_LISTEN_HOST=0.0.0.0 \
OPENCODE_RELAY_LISTEN_PORT="$LISTEN_PORT" \
OPENCODE_RELAY_UPSTREAM_HOST=127.0.0.1 \
OPENCODE_RELAY_UPSTREAM_PORT="$UPSTREAM_PORT" \
BUN_BE_BUN=1 /usr/local/bin/opencode /usr/local/bin/oauth-relay-proxy.mjs &
PROXY_PID=$!

proxy_ready=0
proxy_attempt=0
while [ "$proxy_attempt" -lt 30 ]; do
  if ! kill -0 "$PROXY_PID" 2>/dev/null; then
    echo "[opencode-cloud] oauth-relay-proxy exited during startup." >&2
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
    exit 1
  fi
  if wget -S -T 2 -O /dev/null "http://127.0.0.1:${LISTEN_PORT}/api/info" 2>&1 | grep -q 'HTTP/'; then
    proxy_ready=1
    break
  fi
  sleep 1
  proxy_attempt=$((proxy_attempt + 1))
done

if [ "$proxy_ready" -ne 1 ]; then
  echo "[opencode-cloud] Timed out waiting for oauth-relay-proxy on port ${LISTEN_PORT}." >&2
  kill -TERM "$PROXY_PID" 2>/dev/null || true
  kill -TERM "$SERVER_PID" 2>/dev/null || true
  wait "$PROXY_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
  exit 1
fi

echo "[opencode-cloud] OpenCode cloud entrypoint ready (server=${SERVER_PID}, proxy=${PROXY_PID})."
while kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$PROXY_PID" 2>/dev/null; do
  sleep 2
done

EXIT_CODE=0
if ! kill -0 "$SERVER_PID" 2>/dev/null; then
  set +e
  wait "$SERVER_PID"
  EXIT_CODE=$?
  set -e
  kill -TERM "$PROXY_PID" 2>/dev/null || true
  wait "$PROXY_PID" 2>/dev/null || true
else
  set +e
  wait "$PROXY_PID"
  EXIT_CODE=$?
  set -e
  kill -TERM "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
fi
exit "${EXIT_CODE:-1}"
