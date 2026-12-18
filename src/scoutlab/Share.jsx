import { useState } from 'react'
import { FOCUS } from './kit'
import { track } from '../utils/analytics'

// Share a Scout Lab page: the phone's share sheet where there is one, otherwise copy the
// link. Permanent pages carry their own preview image, so the link looks right in
// WhatsApp, X, Reddit and iMessage.
export default function Share({ url = null, title = '', type = 'page', size = 'md', className = '' }) {
  const [state, setState] = useState(null)
  const href = () => new URL(url ?? (window.location.pathname + window.location.search), window.location.origin).href
  const go = async () => {
    const link = href()
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title, url: link })
        track('scoutlab_share', { type, method: 'native' })
        return
      }
      await navigator.clipboard.writeText(link)
      track('scoutlab_share', { type, method: 'copy' })
      setState('copied')
    } catch (e) {
      if (e?.name === 'AbortError') return
      setState('failed')
    }
    setTimeout(() => setState(null), 1800)
  }
  const small = size === 'sm'
  return (
    <button type="button" onClick={go} aria-live="polite"
      className={`inline-flex items-center gap-2 rounded-xl font-bold transition-colors ${small ? 'h-btn-sm px-3 text-caption' : 'h-btn px-4 text-body'} border border-border-strong text-secondary hover:text-primary hover:border-brand-bright ${FOCUS} ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 20 20" className={small ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13V3M6 7l4-4 4 4" /><path d="M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11" /></svg>
      {state === 'copied' ? 'Link copied' : state === 'failed' ? 'Couldn’t copy' : 'Share'}
    </button>
  )
}
