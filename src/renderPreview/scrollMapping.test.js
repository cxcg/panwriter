import { createScrollAnchors, mapScroll } from './scrollMapping'

test('sparse scroll map interpolates both ways and clamps endpoints', () => {
  const anchors = createScrollAnchors([{ source: 100, preview: 400 }], 300, 800)
  expect(mapScroll(anchors, 50)).toBe(200)
  expect(mapScroll(anchors, 200)).toBe(600)
  expect(mapScroll(anchors, 600, true)).toBe(200)
  expect(mapScroll(anchors, -100)).toBe(0)
  expect(mapScroll(anchors, 1000)).toBe(800)
  expect(mapScroll(anchors, 1000, true)).toBe(300)
})

test('pagination duplicates and non-monotonic or invalid geometry are discarded', () => {
  const anchors = createScrollAnchors([
    { source: 200, preview: 250 }, { source: 100, preview: 300 },
    { source: 100, preview: 350 }, { source: 300, preview: 500 },
    { source: -20, preview: 12 }, { source: NaN, preview: 50 },
    { source: 1000, preview: 700 }
  ], 400, 800)
  expect(anchors).toEqual([
    { source: 0, preview: 0 }, { source: 100, preview: 300 },
    { source: 300, preview: 500 }, { source: 400, preview: 800 }
  ])
  for (let x = 0; x <= 400; x += 10) {
    expect(mapScroll(anchors, mapScroll(anchors, x), true)).toBeCloseTo(x)
  }
})

test('empty preview and no annotations remain safe', () => {
  expect(mapScroll(createScrollAnchors([], 0, 500), 100, true)).toBe(0)
  expect(mapScroll(createScrollAnchors([], 500, 0), 100)).toBe(0)
  expect(mapScroll(createScrollAnchors([], 100, 500), 50)).toBe(250)
  expect(mapScroll([], NaN)).toBe(0)
})
