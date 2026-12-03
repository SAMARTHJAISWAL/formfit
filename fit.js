// Search for an encoding whose file size lands inside a form's KB window.
// The encoder is injected, so the search is pure and testable without a browser.

export class FitError extends Error {
  constructor(code, message, detail = {}) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const round = (q) => Math.round(q * 1000) / 1000;

/**
 * @param {(quality: number, scale: number) => Promise<Uint8Array>} encode
 *   Produces a file at a quality in (0, 1] and a scale relative to the target size.
 *   Output size should grow with quality and with scale.
 * @param {object} o
 * @param {number} [o.minBytes=0]
 * @param {number} [o.maxBytes=Infinity]
 * @param {number[]} [o.scales=[1]] scales to try for fitting under maxBytes, largest first
 * @param {number[]} [o.upScales=[]] scales above 1 to try when the best result is under minBytes
 * @param {(bytes: Uint8Array, minBytes: number) => Uint8Array} [o.pad] last resort for minBytes
 * @param {number} [o.qMin=0.3] lowest quality used before shrinking the size
 * @param {number} [o.qMax=0.92] highest quality used when fitting under maxBytes
 * @param {number} [o.qGood=0.6] a scale whose best quality is below this is passed over for a smaller one
 * @param {number} [o.qFloor=0.05] absolute lowest quality, used only when nothing else fits
 * @param {number} [o.steps=7] bisection steps per scale
 * @returns {Promise<{bytes: Uint8Array, quality: number, scale: number, padded: boolean, tries: number}>}
 */
export async function fitSize(encode, o = {}) {
  const {
    minBytes = 0,
    maxBytes = Infinity,
    scales = [1],
    upScales = [],
    pad = null,
    qMin = 0.3,
    qMax = 0.92,
    qGood = 0.6,
    qFloor = 0.05,
    steps = 7,
  } = o;
  if (!(maxBytes > minBytes)) throw new RangeError(`empty size window: ${minBytes}..${maxBytes}`);
  if (!scales.length) throw new RangeError("no scales to try");

  const cache = new Map();
  let tries = 0;
  const enc = async (q, s) => {
    const key = `${round(q)}|${s}`;
    if (!cache.has(key)) {
      tries++;
      cache.set(key, await encode(round(q), s));
    }
    return cache.get(key);
  };

  // Highest quality in [lo, hi] whose output is at most maxBytes, or null if even lo is too big.
  async function bestUnder(s, lo, hi) {
    const top = await enc(hi, s);
    if (top.length <= maxBytes) return { quality: round(hi), bytes: top, scale: s };
    const bottom = await enc(lo, s);
    if (bottom.length > maxBytes) return null;
    let a = lo;
    let b = hi;
    let best = { quality: round(lo), bytes: bottom, scale: s };
    for (let i = 0; i < steps; i++) {
      const m = (a + b) / 2;
      const out = await enc(m, s);
      if (out.length <= maxBytes) {
        best = { quality: round(m), bytes: out, scale: s };
        a = m;
      } else {
        b = m;
      }
    }
    return best;
  }

  const done = (r, padded = false) => ({ ...r, padded, tries });

  let pick = null;
  let fallback = null;
  for (const s of scales) {
    const r = await bestUnder(s, qMin, qMax);
    if (!r) continue;
    if (r.quality >= qGood) {
      pick = r;
      break;
    }
    if (!fallback || r.quality > fallback.quality) fallback = r;
  }
  pick ??= fallback;
  if (!pick) {
    const s = scales[scales.length - 1];
    pick = await bestUnder(s, qFloor, qMin);
    if (!pick) {
      const smallest = await enc(qFloor, s);
      throw new FitError("too-big", "Can't get the file small enough, even at the lowest quality.", {
        smallestBytes: smallest.length,
      });
    }
  }
  if (pick.bytes.length >= minBytes) return done(pick);

  // Under the minimum: spend the room on quality first, then on pixels, then pad.
  const full = await bestUnder(pick.scale, pick.quality, 1);
  if (full.bytes.length >= minBytes) return done(full);
  pick = full;
  for (const s of upScales) {
    const r = await bestUnder(s, qGood, 1);
    if (!r) continue;
    if (r.bytes.length >= minBytes) return done(r);
    if (r.bytes.length > pick.bytes.length) pick = r;
  }
  if (!pad) return done(pick);
  const padded = pad(pick.bytes, minBytes);
  if (padded.length > maxBytes) {
    throw new FitError("window-too-narrow", "The size window is too narrow to hit.", { minBytes, maxBytes });
  }
  return done({ ...pick, bytes: padded }, true);
}
