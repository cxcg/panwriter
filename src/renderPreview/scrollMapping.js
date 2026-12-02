/** @typedef {{source: number, preview: number}} ScrollAnchor */

/**
 * Build strictly increasing, bounded anchors. Repeated source annotations
 * (e.g. pagination), negative coordinates, and reversed layout fragments
 * must never create an invalid inverse map.
 * @param {ScrollAnchor[]} points
 * @param {number} sourceMax
 * @param {number} previewMax
 * @returns {ScrollAnchor[]}
 */
export function createScrollAnchors(points, sourceMax, previewMax) {
  const anchors = [{ source: 0, preview: 0 }]
  if (!(Number.isFinite(sourceMax) && sourceMax > 0 && Number.isFinite(previewMax) && previewMax > 0)) return anchors
  const sorted = points.filter(p => Number.isFinite(p.source) && Number.isFinite(p.preview) &&
    p.source > 0 && p.source < sourceMax && p.preview > 0 && p.preview < previewMax)
    .slice().sort((a, b) => a.source - b.source || a.preview - b.preview)
  for (const point of sorted) {
    const previous = anchors[anchors.length - 1]
    if (point.source > previous.source && point.preview > previous.preview) anchors.push(point)
  }
  anchors.push({ source: sourceMax, preview: previewMax })
  return anchors
}

/**
 * Binary-search the sparse map in either direction and interpolate.
 * @param {ScrollAnchor[]} anchors
 * @param {number} value
 * @param {boolean} reverse
 */
export function mapScroll(anchors, value, reverse = false) {
  if (!anchors.length || !Number.isFinite(value)) return 0
  const x = reverse ? 'preview' : 'source'
  const y = reverse ? 'source' : 'preview'
  let lo = 0, hi = anchors.length - 1
  if (value <= anchors[lo][x]) return anchors[lo][y]
  if (value >= anchors[hi][x]) return anchors[hi][y]
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (anchors[mid][x] <= value) lo = mid
    else hi = mid
  }
  const a = anchors[lo], b = anchors[hi]
  return a[y] + (b[y] - a[y]) * (value - a[x]) / (b[x] - a[x])
}
