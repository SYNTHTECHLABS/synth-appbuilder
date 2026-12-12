#!/data/data/com.termux/files/usr/bin/bash
# SYNTH.APPBUILDER — smoke test (no Gradle build; validates the control server only).
# Proves: health, setup token, token gate (POST without token -> 401 + nothing written),
#         project create from a store URL incl. https/package validation, app.conf on disk,
#         GET project/list, PUT update, slug path guard, doctor endpoint shape, empty artifacts.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER="$HERE/src/server.js"
BASE="${TMPDIR:-$HOME/.cache}"; mkdir -p "$BASE"
TMP="$(mktemp -d "$BASE/ab-smoke.XXXXXX")"
export SYNTH_APPBUILDER_CONFIG_DIR="$TMP/config"
export SYNTH_APPBUILDER_DATA_DIR="$TMP/data"
export SYNTH_APPBUILDER_DOWNLOADS="$TMP/downloads"
export SYNTH_APPBUILDER_SECRETS="$TMP/secrets"
PORT=$(node -e "const n=require('net');const s=n.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>console.log(p))})"); FAIL=0
pass(){ echo "  ✓ $*"; }; fail(){ echo "  ✗ $*"; FAIL=1; }
wait_port(){ for i in $(seq 1 30); do curl -s -m1 "http://127.0.0.1:$1/api/v1/health" >/dev/null 2>&1 && return 0; node -e "setTimeout(function(){},300)" 2>/dev/null; done; return 1; }
jget(){ node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{let v=JSON.parse(s);for(const k of process.argv[1].split('.'))v=v&&v[k];console.log(v==null?'':v)}catch(e){console.log('')}})" "$1"; }
code(){ curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "== SYNTH.APPBUILDER smoke =="; echo "tmp: $TMP"

# Start in setup mode
SYNTH_APPBUILDER_PORT=$PORT setsid nohup node "$SERVER" >"$TMP/s1.log" 2>&1 < /dev/null & SRV=$!
wait_port "$PORT" || { fail "start"; cat "$TMP/s1.log"; kill $SRV 2>/dev/null; exit 1; }

H=$(curl -s "http://127.0.0.1:$PORT/api/v1/health")
[ "$(echo "$H" | jget ok)" = "true" ] && pass "health ok" || fail "health"
[ "$(echo "$H" | jget setup)" = "true" ] && pass "reports setup mode" || fail "setup flag"

R=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/setup" -H 'Content-Type: application/json' -d "{\"port\":$PORT}")
TOKEN=$(echo "$R" | jget token)
[ -n "$TOKEN" ] && pass "setup token" || fail "no token"
kill $SRV 2>/dev/null; node -e "setTimeout(function(){},500)" 2>/dev/null

# Restart in normal mode
SYNTH_APPBUILDER_PORT=$PORT setsid nohup node "$SERVER" >"$TMP/s2.log" 2>&1 < /dev/null & SRV=$!
wait_port "$PORT" || { fail "restart"; cat "$TMP/s2.log"; kill $SRV 2>/dev/null; exit 1; }

# doctor endpoint shape (ok may be false if toolchain absent; must be JSON 200 with ok field)
DC=$(curl -s "http://127.0.0.1:$PORT/api/v1/doctor")
case "$(echo "$DC" | jget ok)" in true|false) pass "doctor endpoint returns ok field";; *) fail "doctor shape ($DC)";; esac

# POST without token MUST be 401 and write nothing
C=$(code -X POST "http://127.0.0.1:$PORT/api/v1/projects" -H 'Content-Type: application/json' -d '{"slug":"notoken","BASE_URL":"https://x.com","APP_ID":"com.x.y"}')
[ "$C" = "401" ] && pass "create without token -> 401" || fail "token gate ($C)"
[ ! -d "$TMP/data/projects/notoken" ] && pass "nothing written without token" || fail "project written despite 401!"

AUTH=(-H "X-Synth-Token: $TOKEN" -H 'Content-Type: application/json')

# https validation
C=$(code -X POST "http://127.0.0.1:$PORT/api/v1/projects" "${AUTH[@]}" -d '{"slug":"nohttps","BASE_URL":"http://x.com","APP_ID":"com.x.y"}')
[ "$C" = "400" ] && pass "non-https store URL -> 400" || fail "https guard ($C)"

# package id validation
C=$(code -X POST "http://127.0.0.1:$PORT/api/v1/projects" "${AUTH[@]}" -d '{"slug":"badid","BASE_URL":"https://x.com","APP_ID":"notapackage"}')
[ "$C" = "400" ] && pass "invalid package id -> 400" || fail "appid guard ($C)"

# slug path guard
C=$(code -X POST "http://127.0.0.1:$PORT/api/v1/projects" "${AUTH[@]}" -d '{"slug":"../escape","BASE_URL":"https://x.com","APP_ID":"com.x.y"}')
[ "$C" = "400" ] && pass "slug traversal -> 400" || fail "slug guard ($C)"
[ ! -e "$TMP/data/escape" ] && pass "nothing written outside projects/" || fail "traversal written!"

# valid create
PNAME="myshop"
CR=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/projects" "${AUTH[@]}" -d "{\"slug\":\"$PNAME\",\"APP_NAME\":\"My Shop\",\"BASE_URL\":\"https://myshop.example.com\",\"APP_ID\":\"com.example.myshop\"}")
[ "$(echo "$CR" | jget ok)" = "true" ] && pass "project created: $PNAME" || fail "create ($CR)"
CONF="$TMP/data/projects/$PNAME/app.conf"
[ -f "$CONF" ] && pass "app.conf written" || fail "app.conf missing"
grep -q "APP_ID='com.example.myshop'" "$CONF" 2>/dev/null && pass "app.conf shell-quoted APP_ID" || fail "app.conf content"
grep -q "BASE_URL='https://myshop.example.com'" "$CONF" 2>/dev/null && pass "app.conf BASE_URL" || fail "app.conf BASE_URL"

# GET project + list reflect it
GP=$(curl -s "http://127.0.0.1:$PORT/api/v1/projects/$PNAME")
[ "$(echo "$GP" | jget project.domain)" = "myshop.example.com" ] && pass "GET project domain" || fail "GET project"
curl -s "http://127.0.0.1:$PORT/api/v1/projects" | grep -q "\"$PNAME\"" && pass "project in list" || fail "list"

# PUT update
PU=$(curl -s -X PUT "http://127.0.0.1:$PORT/api/v1/projects/$PNAME" "${AUTH[@]}" -d '{"VERSION_NAME":"2.5.0"}')
[ "$(echo "$PU" | jget project.VERSION_NAME)" = "2.5.0" ] && pass "PUT updates version" || fail "PUT"
grep -q "VERSION_NAME='2.5.0'" "$CONF" 2>/dev/null && pass "update persisted to app.conf" || fail "update persist"

# artifacts empty (no build run)
AR=$(curl -s "http://127.0.0.1:$PORT/api/v1/projects/$PNAME/artifacts")
[ "$(echo "$AR" | jget ok)" = "true" ] && pass "artifacts endpoint ok (empty)" || fail "artifacts"

kill $SRV 2>/dev/null; rm -rf "$TMP"
echo "========================"
[ "$FAIL" = 0 ] && { echo "ALL TESTS PASSED"; exit 0; } || { echo "FAILED"; exit 1; }
