import { versionLabel } from '../version'
import './VersionTag.css'

/** The release in the bottom-right corner, e.g. "Beta v1.0". */
export default function VersionTag() {
  return <p className="version-tag">{versionLabel}</p>
}
