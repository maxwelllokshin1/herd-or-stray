// The pixel sticker next to an answer's title (which one: badgeFor in titles.js).
// The GIFs animate by themselves; the sheep is two pictures taking turns.
import crown from '../assets/emojis/herd/crown/crown.gif'
import grass from '../assets/emojis/herd/grass/grass.gif'
import log from '../assets/emojis/herd/log/log.gif'
import sheep1 from '../assets/emojis/herd/sheep/sheep-1.png'
import sheep2 from '../assets/emojis/herd/sheep/sheep-2.png'
import paws from '../assets/emojis/stray/paws/paws.gif'
import wolf from '../assets/emojis/stray/wolf/wolf.gif'
import z from '../assets/emojis/stray/z/z.gif'
import './Sticker.css'

const FRAMES = {
  crown: [crown],
  grass: [grass],
  log: [log],
  sheep: [sheep1, sheep2],
  paws: [paws],
  wolf: [wolf],
  z: [z],
}

export default function Sticker({ name }) {
  const frames = FRAMES[name]
  if (!frames) return null
  return (
    <span className={`sticker${frames.length > 1 ? ' sticker--flip' : ''}`} aria-hidden="true">
      {frames.map((src) => (
        <img key={src} src={src} alt="" draggable="false" />
      ))}
    </span>
  )
}
