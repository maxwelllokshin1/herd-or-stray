// What the title screen's meadow shows of yours (see farm.js):
//   { sheep: [colours you've won], level: your rank (1-7), visiting: out on it (VisitFarm.jsx), so the meadow rests }
let farm = { sheep: [], level: 1, visiting: false }
const listeners = new Set()

export function setFarm(next) {
  farm = { ...farm, ...next }
  listeners.forEach((fn) => fn(farm))
}

export function watchFarm(fn) {
  listeners.add(fn)
  fn(farm)
  return () => listeners.delete(fn)
}
