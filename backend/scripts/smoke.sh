#!/bin/sh
# Test de fumée de la CI : l'API démarre, sa base répond, on se connecte avec un compte de
# démonstration et on lit le catalogue des cours. Usage : PORT=3000 sh scripts/smoke.sh
set -e
PORT="${PORT:-3000}"
node src/server.js &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
for i in $(seq 1 30); do
  curl -sf "http://localhost:$PORT/api/health" > /dev/null && break
  sleep 1
done
curl -sf "http://localhost:$PORT/api/health"
echo
TOKEN=$(curl -sf -X POST "http://localhost:$PORT/api/auth/login" \
  -H 'content-type: application/json' \
  -d '{"email":"amira@fhemt.tn","password":"fhemt-demo"}' \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).token))')
COURSES=$(curl -sf "http://localhost:$PORT/api/courses" -H "authorization: Bearer $TOKEN" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);console.log((r.courses??r).length)})')
echo "Catalogue : $COURSES cours"
test "$COURSES" -gt 0
