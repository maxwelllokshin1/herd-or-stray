import { useEffect, useRef, useState } from 'react'
import { SLIDES } from './slides'
import { FlipDemo, StrayLine } from '../daily/Cards'
import './Tutorial.css'

// the best a card can do: the sheep with everyone, the wolf all alone
const BEST = [
  { position: 1, label: 'herd', points: 120 },
  { position: 2, label: 'stray', points: 120 },
]

// Every picture in src/assets/tutorial/, by file name. Vite bundles whatever
// is in the folder, so adding a picture is just dropping the file in.
const PICTURES = Object.fromEntries(
  Object.entries(
    import.meta.glob('../assets/tutorial/*.{png,jpg,jpeg,gif,webp,svg,PNG,JPG,JPEG}', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [path.split('/').pop(), url]),
)

function Picture({ name, title }) {
  if (!name) return null
  const url = PICTURES[name]
  if (!url) {
    return (
      <div className="tutorial__placeholder">
        Picture goes here:
        <br />
        web/src/assets/tutorial/{name}
      </div>
    )
  }
  return <img className="tutorial__picture" src={url} alt={title} />
}

/** The how-to-play slides. Shown when the game opens and from the "?" button. */
export default function Tutorial({ onClose }) {
  const [index, setIndex] = useState(0)
  const card = useRef(null)
  const slide = SLIDES[index]
  const last = index === SLIDES.length - 1

  useEffect(() => card.current?.focus(), [])

  const next = () => (last ? onClose() : setIndex(index + 1))
  const back = () => setIndex(Math.max(0, index - 1))

  const onKeyDown = (e) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowRight') next()
    else if (e.key === 'ArrowLeft') back()
  }

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-label="How to play" onKeyDown={onKeyDown}>
      <section className="tutorial__card" ref={card} tabIndex={-1}>
        <p className="tutorial__step">
          How to play: {index + 1} of {SLIDES.length}
        </p>
        <Picture name={slide.picture} title={slide.title} />
        {slide.demo === 'flip' && <FlipDemo />}
        {slide.demo === 'line' && <StrayLine sides={BEST} />}
        <h2 className="tutorial__title">{slide.title}</h2>
        {slide.text.split('\n\n').map((para, i) => (
          <p key={i} className="tutorial__text">
            {para}
          </p>
        ))}
        <div className="tutorial__dots" aria-hidden="true">
          {SLIDES.map((_, i) => (
            <span key={i} className={i === index ? 'is-current' : ''} />
          ))}
        </div>
        <div className="tutorial__nav">
          <button type="button" onClick={back} disabled={index === 0}>
            Back
          </button>
          <button type="button" className="tutorial__next" onClick={next}>
            {last ? "Let's play!" : 'Next'}
          </button>
        </div>
      </section>
      <button type="button" className="tutorial__skip" onClick={onClose}>
        Skip tutorial
      </button>
    </div>
  )
}

/** The "?" button in the top-left corner that opens the tutorial again. */
export function TutorialButton({ onClick }) {
  return (
    <button type="button" className="tutorial-button" onClick={onClick} aria-label="How to play" data-knockable>
      ?
    </button>
  )
}
