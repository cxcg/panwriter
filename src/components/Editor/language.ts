import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { yamlLanguage } from '@codemirror/lang-yaml'
import { MarkdownConfig } from '@lezer/markdown'
import { parseMixed } from '@lezer/common'
import { tags } from '@lezer/highlight'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'

// A YAML block is recognized only at the start of the document. The
// Markdown/Pandoc renderer keeps its existing independent parsing rules.
// While the closing delimiter is being typed, highlight the unfinished block
// as YAML as well, matching the old yaml-frontmatter editing experience.
const frontMatter: MarkdownConfig = {
  defineNodes: [
    { name: 'FrontMatter', block: true },
    { name: 'FrontMatterMark', style: tags.processingInstruction },
    'FrontMatterContent'
  ],
  parseBlock: [{
    name: 'FrontMatter',
    before: 'HorizontalRule',
    parse(cx, line) {
      if (cx.lineStart !== 0 || line.text !== '---') return false
      const opening = cx.elt('FrontMatterMark', 0, 3)
      if (!cx.nextLine()) {
        cx.addElement(cx.elt('FrontMatter', 0, 3, [opening]))
        return true
      }
      const bodyStart = cx.lineStart
      let end = cx.prevLineEnd()
      const children = [opening]
      do {
        if (line.text === '---') {
          const bodyEnd = Math.max(bodyStart, cx.lineStart - 1)
          if (bodyEnd > bodyStart) children.push(cx.elt('FrontMatterContent', bodyStart, bodyEnd))
          end = cx.lineStart + 3
          children.push(cx.elt('FrontMatterMark', cx.lineStart, end))
          cx.nextLine()
          cx.addElement(cx.elt('FrontMatter', 0, end, children))
          return true
        }
        end = cx.lineStart + line.text.length
      } while (cx.nextLine())
      if (end > bodyStart) children.push(cx.elt('FrontMatterContent', bodyStart, end))
      cx.addElement(cx.elt('FrontMatter', 0, end, children))
      return true
    }
  }],
  wrap: parseMixed(node => node.name === 'FrontMatterContent' ? { parser: yamlLanguage.parser } : null)
}

export const sourceLanguage = () => markdown({
  base: markdownLanguage,
  extensions: [frontMatter],
  addKeymap: false,
  pasteURLAsLink: false,
  completeHTMLTags: false,
  codeLanguages: info => /^ya?ml$/i.test(info) ? yamlLanguage : null
})

export const sourceHighlighting = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.heading, tags.processingInstruction, tags.meta, tags.comment, tags.quote,
      tags.atom, tags.keyword, tags.number, tags.propertyName, tags.list], color: 'var(--highlight-font-color)' },
  { tag: tags.link, color: 'var(--highlight-font-color)' },
  { tag: tags.url, color: 'var(--highlight-font-color)', textDecoration: 'underline' },
  { tag: [tags.strong, tags.emphasis, tags.strikethrough], color: 'var(--font-color)' }
]))
