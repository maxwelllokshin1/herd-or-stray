// Pictures made ahead of time, in the gaps between frames, so nothing has to be
// painted all at once just as it comes on screen. Each task should be small.
const queue = []
let going = false
const whenIdle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn) : (fn) => setTimeout(() => fn({ timeRemaining: () => 0 }), 50)

function run(spare) {
  do {
    try {
      queue.shift()?.()
    } catch {
      // (it'll be made, or fail, when it's wanted)
    }
  } while (queue.length && spare.timeRemaining() > 8)
  if (queue.length) whenIdle(run)
  else going = false
}

export function warm(...tasks) {
  queue.push(...tasks)
  if (going || !queue.length) return
  going = true
  whenIdle(run)
}

const held = new Map()
/** What `make` paints, held on to under `key` for the next time it's wanted (the last few dozen are). */
export function kept(key, make) {
  const was = held.get(key)
  held.delete(key)
  const now = was ?? make()
  held.set(key, now)
  if (held.size > 28) held.delete(held.keys().next().value)
  return now
}
