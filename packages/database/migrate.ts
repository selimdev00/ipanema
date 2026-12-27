import { drizzle } from 'drizzle-orm/postgres-js'
import { sql } from 'drizzle-orm'
import { readFileSync } from 'node:fs'
import { db } from './db.ts'
if (process.env.DEMO !== '1') throw Error('Demo only')
await drizzle(db).transaction(async (tx) => {
  await tx.execute(sql.raw('create table if not exists migrations(version int primary key)'))
  for (const version of [1, 2, 3]) {
    if ((await tx.execute(sql.raw('select 1 from migrations where version=' + version))).length)
      continue
    for (const stmt of readFileSync('packages/database/00' + version + '.sql', 'utf8')
      .split(';')
      .filter((x) => x.trim()))
      await tx.execute(sql.raw(stmt))
    await tx.execute(sql.raw('insert into migrations values(' + version + ')'))
  }
})
await db.end()
