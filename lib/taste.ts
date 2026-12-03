import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasNotes, notedSlugs, readArticle, readBaseline, readSeen, recordVersion, STEPS, writeBaseline, writeSeen, type Article, type Step } from './articles'

/**
 * What the studio has learned about how Stephen writes. Kept in git:
 * - lessons.md: the distilled style notes every prompt reads (editable on /taste).
 * - log.jsonl: every signal: his edits to what Claude wrote, and what he asked Claude to change.
 * - state.json: how far into the log the lessons have been updated.
 */
export const TASTE_DIR = join(process.cwd(), 'taste')
const LESSONS = join(TASTE_DIR, 'lessons.md')
const LOG = join(TASTE_DIR, 'log.jsonl')
const STATE = join(TASTE_DIR, 'state.json')

export type TasteEvent =
  | { at: string; slug: string; type: 'edit'; step: Step; diff: string }
  | { at: string; slug: string; type: 'command'; step: Step; command: string; passage?: string }
  | { at: string; slug: string; type: 'written'; step: Step; text: string }

type NewEvent = TasteEvent extends infer E ? (E extends TasteEvent ? Omit<E, 'at'> : never) : never

export function readLessons(): string {
  return existsSync(LESSONS) ? readFileSync(LESSONS, 'utf8') : ''
}

export function writeLessons(text: string) {
  mkdirSync(TASTE_DIR, { recursive: true })
  writeFileSync(LESSONS, text.trim() + '\n')
}

export function logEvent(event: NewEvent) {
  mkdirSync(TASTE_DIR, { recursive: true })
  appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...event }) + '\n')
}

function readLog(): TasteEvent[] {
  if (!existsSync(LOG)) return []
  return readFileSync(LOG, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as TasteEvent)
}

function learnedThrough(): number {
  return existsSync(STATE) ? (JSON.parse(readFileSync(STATE, 'utf8')).learnedThrough ?? 0) : 0
}

/** Signals logged since the lessons were last updated. */
export function unlearned(): { events: TasteEvent[]; through: number } {
  const log = readLog()
  return { events: log.slice(learnedThrough()), through: log.length }
}

export function markLearned(through: number) {
  mkdirSync(TASTE_DIR, { recursive: true })
  writeFileSync(STATE, JSON.stringify({ learnedThrough: through }, null, 2) + '\n')
}

export function tasteStats() {
  const log = readLog()
  return { events: log.length, unlearned: log.length - learnedThrough() }
}

export function stepText(article: Article, step: Step): string {
  if (step === 'description') return article.notes.description
  if (step === 'outline') return article.notes.outline
  if (step === 'article') return article.body
  const key = { title: 'title', subtitle: 'excerpt', meta: 'metaDescription' }[step]
  return String(article.fields[key] ?? '')
}

/** Paragraph-level diff: only what changed, so a long article's edit stays a short signal. */
export function paragraphDiff(before: string, after: string): string {
  const split = (text: string) => text.split(/\n{2,}|\n(?=\d+\. |- |#)/).map((p) => p.trim()).filter(Boolean)
  const a = split(before)
  const b = split(after)
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  const out: string[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++
      j++
    } else if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
      out.push(`+ ${b[j++]}`)
    } else {
      out.push(`- ${a[i++]}`)
    }
  }
  return out.join('\n')
}

/** Stephen's changes to Claude's last version of a step ('' when he hasn't changed it, or Claude never wrote it). */
export function editsSince(article: Article, step: Step): string {
  const baseline = readBaseline(article.slug, step)
  const current = stepText(article, step)
  if (baseline === null || baseline.trim() === current.trim()) return ''
  return paragraphDiff(baseline, current)
}

/**
 * Logs what Stephen changed in a step since it was last logged, once. His edits are diffed against
 * the last version seen (Claude's version the first time); a field he wrote from scratch is logged
 * whole. Claude's own baseline is left alone, so Regenerate still sees all his edits.
 */
export function captureEdits(article: Article, step: Step) {
  const current = stepText(article, step)
  const seen = readSeen(article.slug, step) ?? readBaseline(article.slug, step)
  if (seen === null) {
    if (!current.trim()) return
    // Articles from before Blog Studio were not written by Stephen here, so just start tracking them.
    if (hasNotes(article.slug)) logEvent({ slug: article.slug, type: 'written', step, text: current.slice(0, 4000) })
  } else if (seen.trim() !== current.trim()) {
    logEvent({ slug: article.slug, type: 'edit', step, diff: paragraphDiff(seen, current) })
  } else {
    return
  }
  writeSeen(article.slug, step, current)
}

/** Records every field's hand edits for one article, or all of them. Runs on page loads and before learning. */
export function sweepEdits(slug?: string) {
  for (const each of slug ? [slug] : notedSlugs()) {
    try {
      const article = readArticle(each)
      for (const step of STEPS) captureEdits(article, step)
    } catch (error) {
      console.error(error)
    }
  }
}

/** Claude just wrote a step: keep what it replaced, and make the new text both Claude's version and the learned mark. */
export function claudeWrote(article: Article, step: Step, text: string) {
  const before = stepText(article, step)
  if (before.trim() !== text.trim()) recordVersion(article.slug, step, before)
  writeBaseline(article.slug, step, text)
  writeSeen(article.slug, step, text)
}

/** Approved articles, newest first: the examples Claude writes toward. */
export function examples(exceptSlug: string, limit = 2): Article[] {
  return approved()
    .filter((article) => article.slug !== exceptSlug && article.body)
    .slice(0, limit)
}

export function approved(): Article[] {
  return notedSlugs()
    .map((slug) => {
      try {
        return readArticle(slug)
      } catch {
        return null
      }
    })
    .filter((article): article is Article => !!article?.notes.approved.article)
    .sort((a, b) => b.notes.approved.article!.localeCompare(a.notes.approved.article!))
}
