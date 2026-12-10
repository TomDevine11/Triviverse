import { articlesForGame, isHub } from './index.js'

// Editorial articles that use this game's data (src/articles). Plain anchors:
// the articles are static pages, not app routes. The two hubs show a featured set
// with each article's chart as a thumbnail; game pages show a short list of links.
export default function FurtherReading({ path, className = 'mb-6' }) {
  const list = articlesForGame(path)
  if (!list.length) return null
  if (isHub(path)) {
    return (
      <div className={className}>
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <h2 className="text-primary font-semibold text-lg">From our articles</h2>
          <a href="/articles" className="text-brand-bright hover:text-brand transition-colors text-sm shrink-0">All articles</a>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5">
          {list.map(a => (
            <li key={a.slug}>
              <a href={`/articles/${a.slug}`} className="group block">
                <img
                  src={`/article-img/${a.slug}-t.webp`} alt="" width="720" height="380" loading="lazy" decoding="async"
                  className="w-full h-auto rounded-xl border border-border mb-2"
                />
                <span className="text-secondary group-hover:text-primary transition-colors text-sm font-medium leading-snug">{a.title}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  return (
    <div className={className}>
      <h2 className="text-primary font-semibold text-base mb-2">Further reading</h2>
      <ul className="space-y-1 text-sm">
        {list.map(a => (
          <li key={a.slug}>
            <a href={`/articles/${a.slug}`} className="text-brand-bright hover:text-brand transition-colors">{a.title}</a>
          </li>
        ))}
      </ul>
    </div>
  )
}
