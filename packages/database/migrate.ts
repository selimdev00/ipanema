import { readFile } from 'node:fs/promises'
import { db } from './db.ts'

if (process.env.DEMO !== '1') throw Error('Demo only')
try {
  await db.begin(async (t) => {
    await t`select pg_advisory_xact_lock(8345091)`
    await t`create table if not exists migrations(version int primary key)`
    for (const version of [1, 2, 3, 4, 5, 6]) {
      if ((await t`select 1 from migrations where version=${version}`).length) continue
      const source = await readFile(
        new URL(`./${String(version).padStart(3, '0')}.sql`, import.meta.url),
        'utf8',
      )
      await t.unsafe(source).simple()
      await t`insert into migrations values(${version})`
    }
  })
} finally {
  await db.end()
}
