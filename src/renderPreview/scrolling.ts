import { EditorView } from '@codemirror/view'
import { Text } from '@codemirror/state'
import { createScrollAnchors, mapScroll } from './scrollMapping'

type Direction = 'editor' | 'preview'
let editor: EditorView | undefined
let frameWindow: Window | undefined
let paginated = false
let sourceMd = ''
let checkedDoc: Text | undefined
let sourceMatches = false
let anchors: ReturnType<typeof createScrollAnchors> | undefined
let previewObserver: ResizeObserver | undefined
let scheduled: number | undefined
let pending: Direction | undefined
let expectedEditor: number | undefined
let expectedPreview: number | undefined

export const invalidateScrollMaps = () => { anchors = undefined }

export const printPreview = () => {
  if (frameWindow) frameWindow.print()
  else alert('To print, please open a preview view first (e.g. View -> Show Split View)')
}

window.ipcApi?.on.printFile(printPreview)

const cancelSync = () => {
  if (scheduled !== undefined) cancelAnimationFrame(scheduled)
  scheduled = undefined
  pending = undefined
  expectedEditor = undefined
  expectedPreview = undefined
}

export const clearPreview = () => {
  if (frameWindow) {
    frameWindow.removeEventListener('scroll', onPreviewScroll)
    frameWindow.removeEventListener('resize', invalidateScrollMaps)
    frameWindow.removeEventListener('load', invalidateScrollMaps, true)
  }
  previewObserver?.disconnect()
  previewObserver = undefined
  frameWindow = undefined
  checkedDoc = undefined
  cancelSync()
  invalidateScrollMaps()
}

export const initScroll = (contentWindow: Window, isPaginated: boolean, renderedMarkdown: string) => {
  // Paged preview swaps between iframes. Always detach the old listeners.
  clearPreview()
  frameWindow = contentWindow
  paginated = isPaginated
  sourceMd = renderedMarkdown.replace(/\r\n?/g, '\n')
  contentWindow.addEventListener('scroll', onPreviewScroll, { passive: true })
  contentWindow.addEventListener('resize', invalidateScrollMaps)
  contentWindow.addEventListener('load', invalidateScrollMaps, true)
  if (typeof ResizeObserver !== 'undefined' && contentWindow.document.body) {
    previewObserver = new ResizeObserver(invalidateScrollMaps)
    previewObserver.observe(contentWindow.document.body)
  }
}

export const refreshEditor = () => {
  editor?.requestMeasure()
  invalidateScrollMaps()
}

export const registerScrollEditor = (view: EditorView) => {
  editor = view
  checkedDoc = undefined
  view.scrollDOM.addEventListener('scroll', onEditorScroll, { passive: true })
  invalidateScrollMaps()
  return () => {
    view.scrollDOM.removeEventListener('scroll', onEditorScroll)
    if (editor === view) {
      editor = undefined
      checkedDoc = undefined
      cancelSync()
      invalidateScrollMaps()
    }
  }
}

function onEditorScroll() {
  if (!editor) return
  const actual = editor.scrollDOM.scrollTop
  const expected = expectedEditor
  expectedEditor = undefined
  if (expected !== undefined && Math.abs(expected - actual) <= 1) return
  schedule('editor')
}

function onPreviewScroll() {
  if (!frameWindow) return
  const actual = frameWindow.scrollY
  const expected = expectedPreview
  expectedPreview = undefined
  if (expected !== undefined && Math.abs(expected - actual) <= 1) return
  schedule('preview')
}

function schedule(direction: Direction) {
  pending = direction
  if (scheduled !== undefined) return
  scheduled = requestAnimationFrame(() => {
    scheduled = undefined
    const next = pending
    pending = undefined
    if (next) sync(next)
  })
}

function sync(direction: Direction) {
  const view = editor, frame = frameWindow
  if (!view || !frame || view.scrollDOM.clientHeight === 0) return
  if (frame.frameElement && frame.frameElement.getClientRects().length === 0) return
  // An asynchronous preview may still contain the previous document.
  // Do not use its source-line annotations until that exact text is rendered.
  if (checkedDoc !== view.state.doc) {
    checkedDoc = view.state.doc
    sourceMatches = checkedDoc.toString() === sourceMd
  }
  if (!sourceMatches) return
  if (!anchors) anchors = buildScrollMap(view, frame)
  if (direction === 'editor') {
    const target = mapScroll(anchors, view.scrollDOM.scrollTop)
    if (Math.abs(frame.scrollY - target) > 1) {
      expectedPreview = target
      frame.scrollTo(0, target)
    }
  } else {
    const target = mapScroll(anchors, frame.scrollY, true)
    if (Math.abs(view.scrollDOM.scrollTop - target) > 1) {
      expectedEditor = target
      view.scrollDOM.scrollTop = target
    }
  }
}

function buildScrollMap(view: EditorView, frame: Window) {
  const root = frame.document.scrollingElement
  const sourceMax = Math.max(0, view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight)
  const previewMax = root ? Math.max(0, root.scrollHeight - root.clientHeight) : 0
  const points = []
  const seen = new Set<number>()
  const selector = paginated ? '.pagedjs_page_content [data-source-line]' : 'body > [data-source-line]'
  for (const el of frame.document.querySelectorAll(selector)) {
    const line = Number(el.getAttribute('data-source-line'))
    if (!Number.isInteger(line) || line < 1 || line > view.state.doc.lines || seen.has(line)) continue
    seen.add(line)
    points.push({
      source: view.lineBlockAt(view.state.doc.line(line).from).top,
      preview: el.getBoundingClientRect().top + frame.scrollY - view.documentPadding.top
    })
  }
  return createScrollAnchors(points, sourceMax, previewMax)
}
