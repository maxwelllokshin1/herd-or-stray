import { test } from 'node:test'
import assert from 'node:assert/strict'
import { streakOf } from '../src/daily/streak.js'
import { cleanReferrer, cleanSource } from '../src/ops/arrivals.js'
import { dailyNumber, previewSvg, wrap } from '../src/ops/og.js'

test('streaks: days in a row, still alive the day after', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-15', '2026-12-16']
  const is = (list, today, current, best, minded = false) => assert.deepEqual(streakOf(list, today), { current, best, minded })
  is(days, '2026-12-16', 2, 3) // played today
  is(days, '2026-12-17', 2, 3) // not yet today: still counts
  is(days, '2026-12-18', 2, 3, true) // missed a day: the dog minds it
  is(days, '2026-12-19', 0, 3) // missed two
  is([], '2026-12-18', 0, 0)
  // back after the missed day: it goes on, but the next miss that week ends it
  const back = [...days, '2026-12-18', '2026-12-19']
  is(back.slice(0, -1), '2026-12-18', 3, 3, true)
  is(back, '2026-12-19', 4, 4)
  is(back, '2026-12-21', 0, 4)
  // a week later she can do it again
  is([...back, '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25'], '2026-12-25', 9, 9, true)
  // across a month and a year
  assert.deepEqual(streakOf(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01'), { current: 3, best: 3, minded: false })
})

test('where players came from: a short tag and a host name, nothing more', () => {
  assert.equal(cleanSource('Reddit!'), 'reddit')
  assert.equal(cleanSource('r/WebGames'), 'rwebgames')
  assert.equal(cleanSource(''), 'direct')
  assert.equal(cleanSource('<script>'), 'script')
  assert.equal(cleanSource('x'.repeat(50)).length, 32)
  assert.equal(cleanReferrer('https://www.reddit.com/r/WebGames/comments/1?user=someone'), 'www.reddit.com')
  assert.equal(cleanReferrer('android-app://com.reddit.frontpage/'), 'com.reddit.frontpage')
  assert.equal(cleanReferrer('not a url at all'), '')
  assert.equal(cleanReferrer(''), '')
})

test('the link preview: today\'s question, wrapped and escaped', () => {
  assert.equal(dailyNumber('2026-12-16'), 1)
  assert.equal(dailyNumber('2026-12-22'), 7)
  assert.deepEqual(wrap('Name something you put on toast.', 18), ['Name something you', 'put on toast.'])
  const svg = previewSvg({ number: 7, prompt: 'Name a "snack" <&> you love.' })
  assert.match(svg, /HERD![^]*STRAY!/)
  assert.match(svg, /&quot;snack&quot; &lt;&amp;&gt;/)
  assert.ok(!svg.includes('<&>'))
  // a very long question still fits in 4 lines
  const long = previewSvg({ number: 1, prompt: 'word '.repeat(60) })
  assert.ok((long.match(/font-family="Pirkkala" font-size="(?!32)/g) ?? []).length <= 4)
})
