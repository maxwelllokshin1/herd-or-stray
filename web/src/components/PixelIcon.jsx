import { iconUrl } from './icons'
import './PixelIcon.css'

/** One of the pixel icons in icons.js, as big as the text around it. */
export default function PixelIcon({ name }) {
  return <img className="pixel-icon" src={iconUrl(name)} alt="" aria-hidden="true" draggable="false" />
}
