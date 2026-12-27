import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWeather, readWeather } from '../src/weather/weather.js'

const current = (weather_code, more = {}) => ({ weather_code, temperature_2m: 7.8, cloud_cover: 10, wind_speed_10m: 30, ...more })

test('weather: codes become skies', () => {
  assert.deepEqual(readWeather(current(0)), { sky: 'clear', amount: 0, wind: 0.5, kmh: 30, temp: 8 })
  assert.equal(readWeather(current(2)).sky, 'cloudy')
  assert.equal(readWeather(current(3)).sky, 'overcast')
  assert.equal(readWeather(current(45)).sky, 'fog')
  assert.equal(readWeather(current(51)).sky, 'rain')
  assert.equal(readWeather(current(75)).sky, 'snow')
  assert.equal(readWeather(current(95)).sky, 'storm')
  assert.ok(readWeather(current(65)).amount > readWeather(current(61)).amount)
  assert.equal(readWeather(current(0, { wind_speed_10m: 200 })).wind, 1)
})

test('weather: nonsense is no weather', () => {
  assert.equal(readWeather(undefined), null)
  assert.equal(readWeather({ weather_code: 'x', temperature_2m: 3 }), null)
  assert.equal(readWeather({ weather_code: 3 }), null)
})

test('weather: asked once for everyone, kept through an outage, then dropped', async () => {
  let time = 0
  let calls = 0
  let up = true
  const fetch = async () => {
    calls++
    if (!up) throw new Error('down')
    return { ok: true, json: async () => ({ current: current(61) }) }
  }
  const w = createWeather({ fetch, now: () => time })
  await Promise.all([w.get(), w.get(), w.get()])
  assert.equal(calls, 1)
  time += 10 * 60_000
  await w.get()
  assert.equal(calls, 1)
  up = false
  time += 10 * 60_000
  assert.equal((await w.get()).sky, 'rain') // the last one still stands
  await w.get()
  assert.equal(calls, 2) // and it isn't asked again at once
  time += 3 * 60 * 60_000
  assert.equal(await w.get(), null)
})
