import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The site's blog folder: the site reads final.md here directly. */
export const APP_DIR = join(process.cwd(), '../app')
export const ARTICLES_DIR = join(APP_DIR, 'blog/articles')
/** Copies of final.md taken before each Claude rewrite, for Undo. Studio-only, gitignored. */
const HISTORY_DIR = join(process.cwd(), 'data/history')
/** Each article's description, outline, and research: kept here, in this project, never in the app. */
const NOTES_DIR = join(process.cwd(), 'articles')
const notesFile = (slug: string) => join(NOTES_DIR, slug, 'notes.json')

export const DRAFT_DATE = 'YYYY-MM-DD'

export type ResearchItem = {
  id: string
  by: 'claude' | 'me'
  title: string
  url: string
  notes: string
  addedAt: string
}


/** When Stephen approved the outline (unlocks the article) and the article (makes it an example). */
export type Approvals = { outline?: string; article?: string }

/** Every field Claude writes and Stephen edits: each keeps Claude's last version so edits can be seen and learned. */
export const STEPS = ['description', 'title', 'subtitle', 'meta', 'outline', 'article'] as const
export type Step = (typeof STEPS)[number]

/** Everything the studio keeps beside final.md. */
export type Notes = {
  createdAt: string
  description: string
  outline: string
  research: ResearchItem[]
  approved: Approvals
}

/** One front matter line, kept raw so fields the studio never touches round-trip untouched. */
type Field = { key: string; raw: string }

export type Article = {
  slug: string
  fields: Record<string, string | string[]>
  body: string
  notes: Notes
}

export type ArticleSummary = {
  slug: string
  title: string
  imageUrl: string
  date: string
  draft: boolean
  featured: boolean
  words: number
  sources: number
  /** When final.md last changed. */
  editedAt: string
  outlineApproved: boolean
  /** When the article was approved, if it was. */
  approvedAt?: string
}

const countWords = (body: string) =>
  body
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/[#*_>`|[\]]/g, ' ')
    .split(/\s+/)
    .filter((word) => /[a-z0-9]/i.test(word)).length

/** The approval and size details every list row shows. */
function details(slug: string): Pick<ArticleSummary, 'words' | 'sources' | 'editedAt' | 'outlineApproved' | 'approvedAt'> {
  const { body, notes } = readArticle(slug)
  return {
    words: countWords(body),
    sources: notes.research.length,
    editedAt: statSync(join(dir(slug), 'final.md')).mtime.toISOString(),
    outlineApproved: !!notes.approved.outline,
    approvedAt: notes.approved.article,
  }
}

function parseScalar(raw: string): string {
  const value = raw.trim()
  if (value.startsWith("'")) return value.slice(1, -1).replace(/''/g, "'")
  if (value.startsWith('"')) return JSON.parse(value)
  return value
}

function parseList(raw: string): string[] {
  const items: string[] = []
  let current = ''
  let quote = ''
  for (const char of raw.trim().slice(1, -1)) {
    if (quote) {
      if (char === quote) quote = ''
    } else if (char === "'" || char === '"') {
      quote = char
    } else if (char === ',') {
      items.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (current.trim()) items.push(current)
  return items.map(parseScalar)
}

type Prettier = {
  resolveConfig: (file: string) => Promise<Record<string, unknown> | null>
  format: (text: string, options: Record<string, unknown>) => Promise<string>
}
let prettier: Promise<Prettier> | undefined

/** Writes through the app's own Prettier and config, so `npm run format-check` stays green. */
async function writeFormatted(file: string, text: string) {
  prettier ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(join(APP_DIR, 'node_modules/prettier/index.mjs')).href) as Promise<Prettier>
  const lib = await prettier
  // Plugins (Tailwind class sorting) only touch code files and would resolve from the wrong folder.
  const { plugins: _plugins, ...options } = (await lib.resolveConfig(file)) ?? {}
  writeFileSync(file, await lib.format(text, { ...options, filepath: file }))
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`

function serialize(value: string | string[]): string {
  return Array.isArray(value) ? `[${value.map(quote).join(', ')}]` : quote(value)
}

/** Splits final.md into its raw front matter lines and the body (FAQ included). */
export function splitFinal(source: string): { lines: Field[]; body: string } {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source)
  if (!match) return { lines: [], body: source.trim() }
  const lines = match[1]
    .split('\n')
    .filter((line) => line.includes(':'))
    .map((line) => {
      const colon = line.indexOf(':')
      return { key: line.slice(0, colon).trim(), raw: line.slice(colon + 1).trim() }
    })
  return { lines, body: match[2].trim() }
}

export function readValue(raw: string): string | string[] {
  return raw.startsWith('[') ? parseList(raw) : parseScalar(raw)
}

const TEMPLATE_KEYS = ['title', 'excerpt', 'metaDescription', 'publishedDate', 'author', 'imageUrl', 'tags']

function dir(slug: string) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`Bad slug: ${slug}`)
  return join(ARTICLES_DIR, slug)
}

function readNotes(slug: string): Notes {
  dir(slug)
  const file = notesFile(slug)
  const finalFile = join(dir(slug), 'final.md')
  const createdAt = existsSync(finalFile) ? statSync(finalFile).birthtime.toISOString() : new Date().toISOString()
  const saved: Partial<Notes> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  return {
    createdAt,
    description: '',
    outline: '',
    research: [],
    ...saved,
    approved: saved.approved ?? {},
  }
}

export function readArticle(slug: string): Article {
  const finalFile = join(dir(slug), 'final.md')
  const { lines, body } = splitFinal(existsSync(finalFile) ? readFileSync(finalFile, 'utf8') : '')
  const fields: Record<string, string | string[]> = {}
  for (const { key, raw } of lines) fields[key] = readValue(raw)
  return { slug, fields, body, notes: readNotes(slug) }
}

/** Every article's slug, title, and subtitle, so Claude can link to the one that covers a topic. */
export function articleIndex(): { slug: string; title: string; excerpt: string; draft: boolean }[] {
  return readdirSync(ARTICLES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(ARTICLES_DIR, entry.name, 'final.md')))
    .map((entry) => {
      const { fields } = readArticle(entry.name)
      return { slug: entry.name, title: String(fields.title ?? ''), excerpt: String(fields.excerpt ?? ''), draft: (fields.publishedDate ?? DRAFT_DATE) === DRAFT_DATE }
    })
}

/** Slugs of articles that have notes in this project. */
export function notedSlugs(): string[] {
  return existsSync(NOTES_DIR) ? readdirSync(NOTES_DIR).filter((name) => existsSync(notesFile(name))) : []
}

/** Claude's last version of a step, kept beside the notes so Stephen's edits since can be learned from. */
export function readBaseline(slug: string, step: Step): string | null {
  const file = join(NOTES_DIR, slug, 'ai', `${step}.md`)
  return existsSync(file) ? readFileSync(file, 'utf8') : null
}

export function writeBaseline(slug: string, step: Step, text: string) {
  dir(slug)
  mkdirSync(join(NOTES_DIR, slug, 'ai'), { recursive: true })
  writeFileSync(join(NOTES_DIR, slug, 'ai', `${step}.md`), text)
}

/** The version of a step last logged for learning, so each edit is learned from exactly once. */
export function readSeen(slug: string, step: Step): string | null {
  const file = join(NOTES_DIR, slug, 'ai', `${step}.seen.md`)
  return existsSync(file) ? readFileSync(file, 'utf8') : null
}

export function writeSeen(slug: string, step: Step, text: string) {
  dir(slug)
  mkdirSync(join(NOTES_DIR, slug, 'ai'), { recursive: true })
  writeFileSync(join(NOTES_DIR, slug, 'ai', `${step}.seen.md`), text)
}

export function hasNotes(slug: string): boolean {
  return existsSync(notesFile(slug))
}

/**
 * Every version of every field Claude is about to replace, kept in git beside the notes, so no
 * edit of Stephen's is ever lost, even for fields Undo doesn't cover.
 */
export function recordVersion(slug: string, step: Step, text: string) {
  if (!text.trim()) return
  dir(slug)
  mkdirSync(join(NOTES_DIR, slug), { recursive: true })
  appendFileSync(join(NOTES_DIR, slug, 'versions.jsonl'), JSON.stringify({ at: new Date().toISOString(), step, text }) + '\n')
}

type Compiled = {
  featured: string[]
  articles: { slug: string; title: string; imageUrl: string; publishedDate: string; archiveDate?: string; step?: number }[]
}

/** Drafts (newest first), then the blog in the order the site shows it. */
export async function listArticles(): Promise<{ drafts: ArticleSummary[]; published: ArticleSummary[] }> {
  const drafts = readdirSync(ARTICLES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(ARTICLES_DIR, entry.name, 'final.md')))
    .map((entry) => readArticle(entry.name))
    .filter(({ fields }) => (fields.publishedDate ?? DRAFT_DATE) === DRAFT_DATE)
    .map(({ slug, fields, notes }) => ({
      slug,
      title: String(fields.title ?? ''),
      imageUrl: String(fields.imageUrl ?? ''),
      date: notes.createdAt.slice(0, 10),
      draft: true,
      featured: false,
      ...details(slug),
    }))
    .sort((a, b) => b.date.localeCompare(a.date))

  // The app's own parser, so the published set and its base order match the site.
  const { compileArticles } = (await import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ `${pathToFileURL(join(APP_DIR, 'scripts/blog/compile-articles.mjs')).href}?t=${Date.now()}`
  )) as { compileArticles: (dir: string) => Compiled }
  const { featured, articles } = compileArticles(ARTICLES_DIR)
  const summary = (article: Compiled['articles'][number], isFeatured: boolean): ArticleSummary => ({
    slug: article.slug,
    title: article.title,
    imageUrl: article.imageUrl,
    date: article.archiveDate ?? article.publishedDate,
    draft: false,
    featured: isFeatured,
    ...details(article.slug),
  })
  // Mirrors getFeaturedArticles + getRecentArticles in app/src/app/(frontend)/data/hard-coded/blog-articles.ts.
  const recent = articles
    .filter((article) => !featured.includes(article.slug))
    .sort(
      (a, b) =>
        (b.archiveDate ?? b.publishedDate).localeCompare(a.archiveDate ?? a.publishedDate) ||
        (a.step ?? Infinity) - (b.step ?? Infinity),
    )
  return {
    drafts,
    published: [
      ...articles.filter((article) => featured.includes(article.slug)).map((article) => summary(article, true)),
      ...recent.map((article) => summary(article, false)),
    ],
  }
}

/** Writes final.md, changing only the given fields and keeping every other line as it was. */
export async function writeFinal(slug: string, fields: Record<string, string | string[]>, body: string) {
  const finalFile = join(dir(slug), 'final.md')
  const { lines } = splitFinal(existsSync(finalFile) ? readFileSync(finalFile, 'utf8') : '')
  const out = lines.map((line) => ({ ...line }))
  for (const [key, value] of Object.entries(fields)) {
    const existing = out.find((line) => line.key === key)
    if (existing) existing.raw = serialize(value)
    else out.push({ key, raw: serialize(value) })
  }
  const front = out.map(({ key, raw }) => `${key}: ${raw}`).join('\n')
  await writeFormatted(finalFile, `---\n${front}\n---\n\n${body.trim()}\n`)
}

export async function writeNotes(slug: string, notes: Notes) {
  dir(slug)
  mkdirSync(join(NOTES_DIR, slug), { recursive: true })
  writeFileSync(notesFile(slug), `${JSON.stringify(notes, null, 2)}\n`)
}

export async function createArticle(): Promise<string> {
  const slug = `untitled-${Date.now().toString(36)}`
  mkdirSync(dir(slug), { recursive: true })
  // Every field the site's parser requires, so a draft never breaks the blog.
  const fields: Record<string, string | string[]> = {
    title: '',
    excerpt: '',
    metaDescription: '',
    publishedDate: DRAFT_DATE,
    author: 'The itsFurnished Team',
    imageUrl: '',
    tags: [],
  }
  writeFileSync(join(dir(slug), 'final.md'), '')
  await writeFinal(slug, Object.fromEntries(TEMPLATE_KEYS.map((key) => [key, fields[key]])), '')
  await writeNotes(slug, { createdAt: new Date().toISOString(), description: '', outline: '', research: [], approved: {} })
  return slug
}

export function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

/** Renames a draft's folder; a published slug never changes. */
export function renameArticle(slug: string, next: string): string {
  const target = slugify(next)
  if (!target || target === slug) return slug
  if (readArticle(slug).fields.publishedDate !== DRAFT_DATE) throw new Error('A published slug never changes.')
  if (existsSync(dir(target))) throw new Error(`An article named ${target} already exists.`)
  renameSync(dir(slug), dir(target))
  if (existsSync(join(HISTORY_DIR, slug))) renameSync(join(HISTORY_DIR, slug), join(HISTORY_DIR, target))
  if (existsSync(join(NOTES_DIR, slug))) renameSync(join(NOTES_DIR, slug), join(NOTES_DIR, target))
  return target
}

/** Undo copies: the article's final.md in the slug folder, outlines in its outline/ subfolder. */
type HistoryKind = 'article' | 'outline'
const historyFolder = (slug: string, kind: HistoryKind) => (kind === 'article' ? join(HISTORY_DIR, slug) : join(HISTORY_DIR, slug, 'outline'))

export function saveHistory(slug: string) {
  const finalFile = join(dir(slug), 'final.md')
  if (!existsSync(finalFile)) return
  mkdirSync(join(HISTORY_DIR, slug), { recursive: true })
  writeFileSync(join(HISTORY_DIR, slug, `${Date.now()}.md`), readFileSync(finalFile))
}

export function saveOutlineHistory(slug: string, outline: string) {
  if (!outline.trim()) return
  mkdirSync(historyFolder(slug, 'outline'), { recursive: true })
  writeFileSync(join(historyFolder(slug, 'outline'), `${Date.now()}.md`), outline)
}

export function historyCount(slug: string, kind: HistoryKind = 'article'): number {
  const folder = historyFolder(slug, kind)
  return existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.md')).length : 0
}

/** Removes the newest saved copy from the history and returns its text. */
function popHistory(slug: string, kind: HistoryKind): string | null {
  const folder = historyFolder(slug, kind)
  if (!existsSync(folder)) return null
  const newest = readdirSync(folder).filter((name) => name.endsWith('.md')).sort().at(-1)
  if (!newest) return null
  const copy = join(folder, newest)
  const text = readFileSync(copy, 'utf8')
  renameSync(copy, `${copy}.undone`)
  return text
}

/** Restores the newest saved copy of the article. */
export function undoLast(slug: string) {
  const text = popHistory(slug, 'article')
  if (text !== null) writeFileSync(join(dir(slug), 'final.md'), text)
}

/** The outline from before the last Claude change, or null when there is none. */
export function popOutline(slug: string): string | null {
  return popHistory(slug, 'outline')
}
