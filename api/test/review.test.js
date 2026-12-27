import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readLearnBlocked, rude, usable } from '../src/daily/learn.js'
import { groupRefused } from '../src/ops/review.js'

test('refused guesses: near-misses and plurals share a row, most refused first', () => {
  const rows = [
    { normalized: 'sigma', input: 'Sigma', times: 2 },
    { normalized: 'passionfruit', input: 'passionfruit', times: 3 },
    { normalized: 'pasionfruit', input: 'pasionfruit', times: 1 },
    { normalized: 'passionfruits', input: 'Passionfruits', times: 1 },
  ]
  const [first, second] = groupRefused(rows)
  assert.equal(first.name, 'Passionfruit')
  assert.equal(first.times, 5)
  assert.deepEqual([...first.spellings].sort(), ['pasionfruit', 'passionfruit', 'passionfruits'])
  assert.deepEqual(second, { name: 'Sigma', times: 2, spellings: ['sigma'] })
  assert.deepEqual(groupRefused([]), [])
})

test('refused guesses: long ones can be reviewed, rude ones never show', async () => {
  const blocked = await readLearnBlocked()
  const long = 'teach me how to dougie'
  assert.equal(usable(long, blocked), false) // never learned by itself...
  assert.equal(rude(long, blocked), false) // ...but you can add it
  assert.equal(rude('bull shit', blocked), true)
})
