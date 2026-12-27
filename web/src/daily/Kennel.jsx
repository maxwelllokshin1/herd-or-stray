// The kennel: name your sheepdog and choose its coat, ears, eyes, what it wears
// and how it barks. Every choice shows straight away, here and out on the farm.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as sfx from '../audio/sfx'
import DogPicture from '../components/DogPicture'
import { COATS, COLOURS, EYES } from '../scene/dogArt'
import { NAME_MAX, PARTS, SHEP, cleanDogName, dogArt, setDog, useDog } from '../scene/dogStore'
import { isStill } from './moves'
import './MyFlock.css'
import './Kennel.css'

/** The dog's face for a button. */
export function DogFace() {
  return <DogPicture scale={1.2} />
}

const SHOW = { w: 76, h: 34, ground: 28 }
/** Your dog on a bit of grass: trotting about, sitting, lying low, wagging. Click it for a bark. */
function DogShow({ happy }) {
  const ref = useRef(null)
  const wag = useRef(0)
  useEffect(() => {
    wag.current = 50 // (it likes the new look)
  }, [happy])
  useEffect(() => {
    const ctx = ref.current.getContext('2d')
    const still = isStill()
    const plan = [['walk', 90], ['sit', 80], ['run', 70], ['lie', 90], ['stand', 40]]
    let time = 0
    let part = 0
    let left = plan[0][1]
    let x = 20
    let dir = 1
    const draw = () => {
      time++
      if (wag.current > 0) wag.current--
      else if (--left <= 0) {
        part = (part + 1) % plan.length
        left = plan[part][1]
      }
      const [pose] = plan[part]
      const art = dogArt()
      const moving = !still && !wag.current && (pose === 'walk' || pose === 'run')
      if (moving) {
        x += dir * (pose === 'run' ? 1.6 : 0.6)
        if (x > SHOW.w - 18 || x < 18) dir = x < 18 ? 1 : -1
      }
      const img = (still || wag.current ? (Math.floor(time / 8) % 2 && !still ? art.stand : art.wag) : moving ? art[pose][Math.floor(time / (pose === 'run' ? 6 : 11)) % 2] : art[pose])[dir]
      ctx.fillStyle = '#5aaef0'
      ctx.fillRect(0, 0, SHOW.w, SHOW.h)
      ctx.fillStyle = '#fbf6ea'
      for (const [cx, cy, w] of [[6, 6, 14], [9, 4, 7], [52, 9, 16], [57, 7, 7]]) ctx.fillRect(cx, cy, w, 3)
      ctx.fillStyle = '#4caf2e'
      ctx.fillRect(0, SHOW.ground - 7, SHOW.w, SHOW.h)
      ctx.fillStyle = '#9bea5a'
      ctx.fillRect(0, SHOW.ground - 7, SHOW.w, 1)
      ctx.fillStyle = '#3f8a2a'
      for (const [gx, gy] of [[8, 24], [30, 32], [47, 25], [66, 31]]) ctx.fillRect(gx, gy, 2, 1)
      ctx.fillRect(Math.round(x - 11), SHOW.ground, 22, 1)
      ctx.drawImage(img, Math.round(x - img.width / 2), SHOW.ground + 1 - img.height)
    }
    draw()
    if (still) {
      const id = setInterval(draw, 200)
      return () => clearInterval(id)
    }
    // (60 steps a second, whatever the screen does)
    let last = performance.now()
    let id = requestAnimationFrame(function step(now) {
      if (now - last > 200) last = now - 17
      while (now - last >= 1000 / 60) {
        last += 1000 / 60
        draw()
      }
      id = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(id)
  }, [])
  const bark = () => {
    wag.current = 60
    sfx.woof()
  }
  return (
    <button type="button" className="kennel__show" data-sound="none" onClick={bark} aria-label="Pet your dog">
      <canvas ref={ref} width={SHOW.w} height={SHOW.h} />
    </button>
  )
}

/** One thing to choose. `show`: what's on each button (its name is always read out). */
function Pick({ label, part, value, show, kind = 'words' }) {
  return (
    <fieldset className={`kennel__pick kennel__pick--${kind}`}>
      <legend>{label}</legend>
      <div>
        {Object.entries(PARTS[part]).map(([key, choice]) => {
          const name = choice.name ?? (typeof choice === 'string' && !choice.startsWith('#') ? choice : key)
          return (
            <button
              key={key}
              type="button"
              aria-pressed={key === value}
              aria-label={name}
              title={name}
              data-sound={part === 'bark' ? 'none' : undefined}
              onClick={() => {
                setDog({ [part]: key })
                if (part === 'bark') sfx.woof()
              }}
            >
              {show ? show(key) : name}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

const anyOf = (choices, not) => {
  const keys = Object.keys(choices).filter((k) => k !== not)
  return keys[Math.floor(Math.random() * keys.length)]
}

/** `level`: your rank (the dog moves into the title's meadow at 2). */
export default function Kennel({ level, onClose }) {
  const dog = useDog()
  const [name, setName] = useState(dog.name)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const { name: _, bark: __, ...look } = dog
  const surprise = () => setDog(Object.fromEntries(['coat', 'ears', 'eyes', 'neck', 'colour'].map((part) => [part, anyOf(PARTS[part], part === 'coat' ? dog.coat : null)])))
  return createPortal(
    <div className="screen flock-book" onClick={onClose}>
      <section className="daily-card flock-book__card kennel" role="dialog" aria-modal="true" aria-label="Your sheepdog" onClick={(e) => e.stopPropagation()}>
        <h2>{dog.name}</h2>
        <DogShow happy={Object.values(look).join()} />
        <label className="kennel__name">
          Name
          <input
            type="text"
            value={name}
            maxLength={NAME_MAX}
            placeholder={SHEP.name}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            onChange={(e) => {
              const next = cleanDogName(e.target.value)
              setName(next)
              setDog({ name: next })
            }}
          />
        </label>
        <Pick label={`Coat: ${COATS[dog.coat].name}`} part="coat" value={dog.coat} kind="coats" show={(coat) => <DogPicture look={{ ...dog, coat }} scale={1.6} />} />
        <Pick label="Ears" part="ears" value={dog.ears} />
        <Pick label="Eyes" part="eyes" value={dog.eyes} kind="colours" show={(key) => <span style={{ background: EYES[key] }} />} />
        <Pick label="Wearing" part="neck" value={dog.neck} />
        {dog.neck !== 'none' && <Pick label={`${PARTS.neck[dog.neck]} colour`} part="colour" value={dog.colour} kind="colours" show={(key) => <span style={{ background: COLOURS[key][0] }} />} />}
        <Pick label="Bark" part="bark" value={dog.bark} />
        <p className="flock-book__note">{level >= 2 ? 'Find your dog on the title screen and out on your farm.' : 'Your dog is out on your farm: tap Visit farm. At your next rank, the title screen’s meadow too!'}</p>
        <div className="kennel__end">
          <button type="button" onClick={surprise}>
            Surprise me
          </button>
          <button type="button" className="big-button" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>,
    document.body,
  )
}
