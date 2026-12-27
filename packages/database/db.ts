import postgres from 'postgres'
export const db = postgres(process.env.DATABASE_URL!, {
  max: 6,
  prepare: false,
  transform: { undefined: null },
  types: {},
})
export type Tx = postgres.TransactionSql
