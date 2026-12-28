// A row of small tabs for the things you only want now and then. Tap one and it
// opens underneath; tap it again (or another) and it's put away.
import { useId, useState } from 'react'
import './Folds.css'

/** `items`: [{ id, label, body }] (anything falsy is left out). */
export default function Folds({ items }) {
  const [open, setOpen] = useState(null)
  const id = useId()
  const all = items.filter(Boolean)
  const shown = all.find((x) => x.id === open)
  return (
    <div className="folds">
      <div className="folds__tabs">
        {all.map((x) => (
          <button key={x.id} type="button" className="fold" aria-expanded={x.id === open} aria-controls={id} onClick={() => setOpen(x.id === open ? null : x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <div id={id} className="folds__body" hidden={!shown}>
        {shown?.body}
      </div>
    </div>
  )
}
