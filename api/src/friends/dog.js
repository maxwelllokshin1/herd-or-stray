// A player's sheepdog, as their phone sends it: a name and which look it has.
// Only looks the game can draw (web/src/scene/dogArt.js: keep these the same)
// and a name as clean as a nickname get through to the other phones.
const LOOKS = {
  coat: ['classic', 'tricolour', 'merle', 'red', 'redmerle', 'sable', 'heeler', 'grey', 'cream'],
  ears: ['tipped', 'pricked', 'floppy'],
  eyes: ['amber', 'brown', 'blue'],
  neck: ['collar', 'bandana', 'none'],
  colour: ['red', 'green', 'blue', 'purple', 'orange', 'pink'],
}
const SHEP = { name: 'Shep', coat: 'classic', ears: 'tipped', eyes: 'amber', neck: 'collar', colour: 'red' }

export function cleanDog(dog) {
  const name = (typeof dog?.name === 'string' ? dog.name : '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}' .’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12)
    .trim()
  const out = { ...SHEP, ...(name && { name }) }
  for (const [part, looks] of Object.entries(LOOKS)) if (looks.includes(dog?.[part])) out[part] = dog[part]
  return out
}
