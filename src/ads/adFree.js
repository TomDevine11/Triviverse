// Sections of the site that carry no adverts at all (no Journey/Mediavine tag, no
// in-content slots, no gutters, no sticky footer). Scout Lab is ad-free for now.
//
// The build leaves the ad tag off these pages (scripts/lib/mediavine.mjs) and the
// worker serves them an ad-free app shell. Because the site navigates without page
// loads, <AdBoundary> forces one real load when a visitor crosses the boundary, so an
// ad script already running on a game page never carries into Scout Lab.

export const AD_FREE_PATH = /^\/scout-lab(\/|$)/

/** Flattened dist file names (scripts/cloudflare-pages.mjs) that must not get the tag. */
export const isAdFreeFile = file => file === 'scout-lab.html' || file.startsWith('scout-lab/') || file === 'app-shell-noads.html'
