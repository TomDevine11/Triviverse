import { GROUPS, SUBJECT } from '../palette'

/** Series colour by entity order: the reference is always purple, then the fixed categorical order. */
export const seriesColor = k => k === 0 ? SUBJECT : GROUPS[(k - 1) % GROUPS.length].color
