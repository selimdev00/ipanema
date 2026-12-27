#!/bin/sh
# Use only on the local demo stack. Exercise the configured maximum client budget.
set -eu
docker compose exec -T api node --input-type=module <<'JS'
import postgres from 'postgres'
import assert from 'node:assert/strict'
const sql=postgres(process.env.DATABASE_URL,{max:90,prepare:false})
try {
 const rows=await Promise.all(Array.from({length:90},()=>sql.begin(async t=>{
   const [r]=await t`select pg_backend_pid() as pid, pg_sleep(0.25)`
   return r.pid
 })))
 const distinct=new Set(rows).size
 console.log({clients:rows.length,distinctBackendPids:distinct})
 assert.ok(distinct<=24)
} finally { await sql.end() }
JS
