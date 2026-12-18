import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanMessage, spamCheck } from '../src/feedback/spam.js'

const ok = { honeypot: '', elapsedMs: 20_000, blocked: ['darn'] }
const check = (message, extra = {}) => spamCheck({ ...ok, message: cleanMessage(message), ...extra }).status

test('feedback: normal messages pass', () => {
  assert.equal(check('Loved the wolf! Could Unlimited have a 5 second mode?'), 'pending')
  assert.equal(check('¿Puedes añadir más preguntas en español?'), 'pending')
  assert.equal(check('The timer froze on question 3\nafter I typed "cow".'), 'pending')
})

test('feedback: bot signals are spam', () => {
  assert.equal(check('Great game', { honeypot: 'http://x.ru' }), 'spam')
  assert.equal(check('Great game', { elapsedMs: 800 }), 'spam')
  assert.equal(check('Great game', { elapsedMs: undefined }), 'spam')
  assert.equal(check('buy now https://a.com and https://b.com'), 'spam')
  assert.equal(check('aaaaaaaaaaaaaaaaaaaa'), 'spam')
  assert.equal(check('$$$ %%% ### !!! 123 456'), 'spam')
  assert.equal(check('qwkejhqwkjehqkwjehqkwjehkqwjehkqwjehkqwjehkqwjeh'), 'spam')
})

test('feedback: a link or a blocked word is held for a person to read', () => {
  assert.equal(check('see my screenshot at imgur.com please'), 'held')
  assert.equal(check('this darn timer is too short'), 'held')
})

test('feedback: messages are tidied', () => {
  assert.equal(cleanMessage('  hi\u0007   there\n\n\n\nbye  '), 'hi there\n\nbye')
})
