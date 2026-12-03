/**
 * Converts between the site's markdown-lite (what ArticleBody renders: `##`/`###` headings,
 * `-` and `1.` lists, tables, `>` quotes, `**bold**`, `[links](/path)`, paragraphs) and the HTML
 * the editable preview shows. Anything else typed in the preview flattens to plain text.
 */

const HEADING = /^(#{1,6})\s+(.*)$/
const BULLET = /^[-*]\s+(.*)$/
const NUMBERED = /^\d+\.\s+(.*)$/
const QUOTE = /^>\s?(.*)$/
const TABLE_DIVIDER = /^\|[\s:|-]+\|$/

function escape(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function inline(text: string) {
  return escape(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim())

type Kind = 'heading' | 'bullet' | 'numbered' | 'table' | 'quote' | 'text'

function kind(line: string): Kind {
  const trimmed = line.trim()
  if (HEADING.test(trimmed)) return 'heading'
  if (BULLET.test(trimmed)) return 'bullet'
  if (NUMBERED.test(trimmed)) return 'numbered'
  if (trimmed.startsWith('|')) return 'table'
  if (QUOTE.test(trimmed)) return 'quote'
  return 'text'
}

/**
 * Blocks split on blank lines, and also wherever the kind of line changes, so a heading written
 * straight above its bullets (as outlines often are) still renders as a heading and a list.
 */
function toBlocks(markdown: string): string[][] {
  const blocks: string[][] = []
  for (const chunk of markdown.split(/\n\s*\n/)) {
    let current: string[] = []
    let currentKind: Kind | null = null
    for (const line of chunk.split('\n').filter((l) => l.trim())) {
      const next = kind(line)
      if (current.length && (next !== currentKind || next === 'heading')) {
        blocks.push(current)
        current = []
      }
      current.push(line.trim())
      currentKind = next
    }
    if (current.length) blocks.push(current)
  }
  return blocks
}

export function markdownToHtml(markdown: string): string {
  return toBlocks(markdown)
    .map((lines) => {
      const first = lines[0]
      const heading = HEADING.exec(first)
      if (heading) {
        const tag = heading[1].length <= 2 ? 'h2' : 'h3'
        const rest = lines.slice(1).join(' ')
        return `<${tag}>${inline(heading[2])}</${tag}>${rest ? `<p>${inline(rest)}</p>` : ''}`
      }
      if (first.trim().startsWith('|') && TABLE_DIVIDER.test(lines[1]?.trim() ?? '')) {
        const head = cells(first).map((cell) => `<th>${inline(cell)}</th>`).join('')
        const rows = lines
          .slice(2)
          .map((line) => `<tr>${cells(line).map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`)
          .join('')
        return `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`
      }
      const ordered = NUMBERED.test(first)
      if (ordered || BULLET.test(first)) {
        const pattern = ordered ? NUMBERED : BULLET
        const items = lines.map((line) => `<li>${inline(pattern.exec(line.trim())?.[1] ?? line)}</li>`).join('')
        return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`
      }
      if (QUOTE.test(first)) {
        return `<blockquote>${inline(lines.map((line) => line.replace(QUOTE, '$1')).join(' '))}</blockquote>`
      }
      return `<p>${inline(lines.join(' '))}</p>`
    })
    .join('')
}

/** Inline markdown for one element's contents: bold and links survive, everything else is text. */
function inlineMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/ /g, ' ')
  if (!(node instanceof HTMLElement)) return ''
  if (node.tagName === 'BR') return ' '
  const inner = Array.from(node.childNodes).map(inlineMarkdown).join('')
  if (node.tagName === 'STRONG' || node.tagName === 'B') {
    const trimmed = inner.trim()
    return trimmed ? `**${trimmed}**` : inner
  }
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') ?? ''
    return href ? `[${inner.trim()}](${href})` : inner
  }
  return inner
}

const clean = (text: string) => text.replace(/\s+/g, ' ').replace(/\*\*\*\*/g, '').trim()

const BLOCK_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'DIV', 'UL', 'OL', 'TABLE', 'BLOCKQUOTE'])

function blocks(root: Node): string[] {
  const out: string[] = []
  let loose = ''
  const flush = () => {
    if (clean(loose)) out.push(clean(loose))
    loose = ''
  }
  for (const node of Array.from(root.childNodes)) {
    if (!(node instanceof HTMLElement) || !BLOCK_TAGS.has(node.tagName)) {
      loose += inlineMarkdown(node)
      continue
    }
    flush()
    const tag = node.tagName
    if (/^H[1-6]$/.test(tag)) {
      const text = clean(inlineMarkdown(node))
      if (text) out.push(`${tag === 'H1' || tag === 'H2' ? '##' : '###'} ${text}`)
    } else if (tag === 'UL' || tag === 'OL') {
      const items = Array.from(node.children)
        .filter((child) => child.tagName === 'LI')
        .map((li) => clean(inlineMarkdown(li)))
        .filter(Boolean)
      if (items.length) out.push(items.map((item, i) => (tag === 'OL' ? `${i + 1}. ${item}` : `- ${item}`)).join('\n'))
    } else if (tag === 'TABLE') {
      const rows = Array.from(node.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.children).map((cell) => clean(inlineMarkdown(cell)).replace(/\|/g, '/')),
      )
      if (rows.length) {
        const [head, ...rest] = rows
        const line = (row: string[]) => `| ${row.join(' | ')} |`
        out.push([line(head), line(head.map(() => '---')), ...rest.map(line)].join('\n'))
      }
    } else if (tag === 'BLOCKQUOTE') {
      const text = clean(inlineMarkdown(node))
      if (text) out.push(`> ${text}`)
    } else if (tag === 'DIV' && Array.from(node.children).some((child) => BLOCK_TAGS.has(child.tagName))) {
      out.push(...blocks(node))
    } else {
      const text = clean(inlineMarkdown(node))
      if (text) out.push(text)
    }
  }
  flush()
  return out
}

export function htmlToMarkdown(root: HTMLElement): string {
  return blocks(root).join('\n\n')
}
