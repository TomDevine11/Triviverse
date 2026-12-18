// Permanent, descriptive Scout Lab addresses: /scout-lab/players/bukayo-saka-123456.
// The name part is for people and search engines; only the trailing numeric id is read,
// so a renamed or re-spelt player keeps working, and a bare id still resolves.
export const slugify = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/ø/gi, 'o').replace(/ß/g, 'ss').replace(/æ/gi, 'ae').replace(/đ/gi, 'd').replace(/ł/gi, 'l').replace(/ı/g, 'i')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const slugFor = (name, id) => { const s = slugify(name); return s ? `${s}-${id}` : String(id) }
/** The id at the end of a slug ("bukayo-saka-000123" → "000123"); a bare id passes through. */
export const idFromSlug = s => /(?:^|-)(\d+)$/.exec(String(s ?? ''))?.[1] ?? String(s ?? '')
