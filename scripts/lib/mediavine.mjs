// Journey by Mediavine (ad network). Added by scripts/cloudflare-pages.mjs, so only
// the production build carries it: never dev, the Express server or the e2e tests.
//
// The tag shows no ads until Google approves the site for Mediavine (MCM). Until
// then it stops with "mcmNetworkCode is required" in the console, which is expected.
// To remove it, set MEDIAVINE_SITE_ID to ''.
//
// In-content ads go only inside elements with the class `tv-prose` (game guides, the
// home page's About text, article bodies): the Journey dashboard's Content Selector is
// set to `.tv-prose`. Never put that class on game UI.
import { isAdFreeFile } from '../../src/ads/adFree.js'

export const MEDIAVINE_SITE_ID = '3e8bc660-7853-431e-8d69-d2a0616d6784'

// Pages a visitor opens to read policy or get in touch. No ads there.
const NO_ADS = new Set(['404.html', 'privacy.html', 'terms.html', 'contact.html'])

// The tag exactly as the Mediavine dashboard gives it.
const tag = id => `<script type="text/javascript" async="async" data-noptimize="1" data-cfasync="false" src="//scripts.scriptwrapper.com/tags/${id}.js"></script>`

// Mediavine's "Update Privacy Settings" footer button is black, which is invisible
// on our background. Visitors must be able to find it to change their consent.
const style = '<style>.consumer-privacy-footer-btn{color:#a78bfa!important;text-decoration:underline}</style>'

// `file` is the page's path inside dist, after route files are flattened.
export function withMediavine(html, file, id = MEDIAVINE_SITE_ID) {
  if (!id || NO_ADS.has(file) || isAdFreeFile(file.split('\\').join('/')) || html.includes('scripts.scriptwrapper.com')) return html
  return html.replace('</head>', `${tag(id)}\n${style}\n</head>`)
}

// Mediavine hosts and updates our ads.txt; it recommends a 301 over a copy.
export const adsTxtRedirect = (id = MEDIAVINE_SITE_ID) =>
  id ? [['/ads.txt', `https://adstxt.mediavine.com/sites/${id}/ads.txt`]] : []
