// Time of day during the daily: each answered question moves the sun along,
// from morning to sunset, and night falls when the wolf comes out to eat.
// The sky, sun and clouds are painted in the canvas (SKIES / CLOUD_TONES);
// this is the light on the land: a CSS filter on the scene plus two tinted
// layers masked to the land (both work in every browser and animate smoothly
// with a CSS transition).
//
// phase: 0 = before the first answer ... 5 = all answered, 6 = night (feast)
const STOPS = [
  // saturation, brightness, tint over the land (r, g, b, alpha, multiplied),
  // and a warm glow over the land and the sheep as the sun goes down
  { sat: 1.0, bright: 1.02, tint: [255, 210, 190, 0.18], land: [255, 190, 150, 0.1] }, // dawn
  { sat: 1.1, bright: 1.03, tint: [255, 245, 220, 0.06], land: [255, 200, 150, 0] }, // morning
  { sat: 1.25, bright: 1.04, tint: [255, 255, 255, 0], land: [255, 170, 90, 0] }, // midday: brightest and most vivid
  { sat: 1.22, bright: 1.0, tint: [255, 222, 160, 0.14], land: [255, 160, 70, 0.12] }, // afternoon
  { sat: 1.25, bright: 0.99, tint: [255, 170, 110, 0.26], land: [255, 110, 40, 0.32] }, // golden hour
  { sat: 1.2, bright: 0.97, tint: [215, 95, 125, 0.4], land: [255, 70, 30, 0.5] }, // sunset: pink shadows, red-gold light
  { sat: 0.8, bright: 0.93, tint: [55, 70, 160, 0.55], land: [90, 40, 120, 0.12] }, // night (still light enough to watch the feast)
]

const mix = (a, b, t) => a + (b - a) * t

export function lightFor(phase) {
  const p = Math.max(0, Math.min(STOPS.length - 1, phase))
  const i = Math.min(STOPS.length - 2, Math.floor(p))
  const t = p - i
  const a = STOPS[i]
  const b = STOPS[i + 1]
  const tint = a.tint.map((v, k) => mix(v, b.tint[k], t))
  const land = a.land.map((v, k) => mix(v, b.land[k], t))
  return {
    land: `rgba(${land.slice(0, 3).map(Math.round).join(',')},${land[3].toFixed(3)})`,
    filter: `saturate(${mix(a.sat, b.sat, t).toFixed(3)}) brightness(${mix(a.bright, b.bright, t).toFixed(3)})`,
    tint: `rgba(${tint.slice(0, 3).map(Math.round).join(',')},${tint[3].toFixed(3)})`,
    night: Math.max(0, p - 5), // 0..1, for the moon and stars
  }
}
