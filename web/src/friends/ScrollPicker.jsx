// A scroll wheel for picking one of a few values (like a phone's time picker):
// flick it up or down and it snaps to the value in the middle. A mouse wheel,
// the arrow keys or a tap on a value work too.
import { useEffect, useRef } from 'react'

const ITEM = 40 // px per value (the wheel shows three)

export default function ScrollPicker({ label, options, value, onChange, format = String }) {
  const wheel = useRef(null)
  const scrolling = useRef(false)
  const settle = useRef(null)
  const latest = useRef({ value, onChange })
  useEffect(() => {
    latest.current = { value, onChange }
  })

  // keep the wheel on the current value (unless someone is turning it)
  useEffect(() => {
    const el = wheel.current
    const i = options.indexOf(value)
    if (!el || i < 0 || scrolling.current) return
    if (Math.round(el.scrollTop / ITEM) !== i) el.scrollTo({ top: i * ITEM })
  }, [value, options])
  useEffect(() => () => clearTimeout(settle.current), [])

  const pickAt = (i) => {
    const o = options[Math.max(0, Math.min(options.length - 1, i))]
    if (o !== latest.current.value) latest.current.onChange(o)
  }

  // the value is picked once the wheel stops
  const onScroll = () => {
    scrolling.current = true
    clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      scrolling.current = false
      pickAt(Math.round(wheel.current.scrollTop / ITEM))
    }, 140)
  }

  const go = (i) => wheel.current?.scrollTo({ top: Math.max(0, Math.min(options.length - 1, i)) * ITEM, behavior: 'smooth' })

  const onKeyDown = (e) => {
    const i = options.indexOf(value)
    if (e.key === 'ArrowUp') go(i - 1)
    else if (e.key === 'ArrowDown') go(i + 1)
    else return
    e.preventDefault()
  }

  return (
    <div className="picker">
      <span className="picker__label" id={`picker-${label}`}>
        {label}
      </span>
      <div className="picker__frame">
        <div
          ref={wheel}
          className="picker__wheel"
          role="listbox"
          tabIndex={0}
          aria-labelledby={`picker-${label}`}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
        >
          {options.map((o, i) => (
            <div key={o} role="option" aria-selected={o === value} className={`picker__item${o === value ? ' is-on' : ''}`} onClick={() => go(i)}>
              {format(o)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
