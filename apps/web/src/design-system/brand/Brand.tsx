import { Link } from 'react-router'
import mark from './framelogic-mark.svg'

export function Brand() {
  return (
    <Link to="/" className="fl-brand" aria-label="FrameLogic, inicio">
      <img src={mark} alt="" width="32" height="24" />
      <span>FrameLogic</span>
    </Link>
  )
}
