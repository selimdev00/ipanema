#!/bin/sh
# Run in a disposable proxy on the test network. Force the shared pool to fail
# without stopping a real replica or depending on the exact timing of DNS.
set -eu
{
  echo 'worker_processes 1; error_log stderr crit; events {} http { access_log off;'
  sed 's/server api:3000 resolve fail_timeout=[^;]*;/server 127.0.0.1:1;/' /etc/nginx/conf.d/default.conf
  echo '}'
} >/tmp/failover.conf
grep -q 'server 127.0.0.1:1;' /tmp/failover.conf
nginx -c /tmp/failover.conf
post(){
  curl -sS --max-time 5 -o /tmp/body -w '%{http_code}' -H 'Content-Type: application/json' \
    -d "$2" "http://127.0.0.1/api/v1/$1"
}
# Calendar requires the original method and body. Writes must never follow
# the read fallback, even if a reachable API would reject the invalid input.
test "$(post calendar '{"biz":"11111111-1111-4111-8111-111111111111","date":"2029-03-15","public":true}')" = 200
grep -q '"halls"' /tmp/body
test "$(post me '{}')" = 200
test "$(post book '{}')" = 502
test "$(post login '{}')" = 502
echo 'Read fallback preserves the JSON body and excludes writes.'
org=http://127.0.0.1/api/v2/businesses/11111111-1111-4111-8111-111111111111
curl -fsS --max-time 5 "$org/calendar?date=2029-03-15&public=true" | grep -q '"halls"'
test "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -X DELETE "$org/bookings/11111111-1111-4111-8111-111111111111")" = 502
