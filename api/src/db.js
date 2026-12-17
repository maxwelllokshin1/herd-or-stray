import pg from 'pg'

// Return DATE columns as 'YYYY-MM-DD' strings instead of local-midnight Dates.
pg.types.setTypeParser(1082, (v) => v)

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
})

// Runs fn(client) inside a transaction.
export async function withTx(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
