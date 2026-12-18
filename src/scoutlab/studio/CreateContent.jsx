import { Link, useLocation } from 'react-router-dom'
import { FOCUS } from '../kit'
import { studioPath } from './context'

// The Create Content action. Pages pass what they already know (a plan of ids and seasons,
// or the question behind a report); the Studio opens with that subject ready to go.
export default function CreateContent({ plan = null, q = null, focus = null, from: fromProp = null, label = 'Create content', size = 'md', className = '' }) {
  const small = size === 'sm'
  const here = useLocation()
  const from = fromProp ?? here.pathname + here.search
  return (
    <Link to={studioPath({ plan, q, focus, from })} title="Turn this into a video or carousel"
      className={`inline-flex items-center gap-2 rounded-xl font-bold transition-colors ${small ? 'h-btn-sm px-3 text-caption border border-border-strong text-secondary hover:text-primary hover:border-brand-bright' : 'h-btn px-4 text-body bg-brand/15 border border-brand/50 text-brand-bright hover:bg-brand hover:text-primary'} ${FOCUS} ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 20 20" className={small ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="4" width="11" height="12" rx="2" /><path d="m13.5 8.5 4-2.5v8l-4-2.5" /></svg>
      {label}
    </Link>
  )
}
