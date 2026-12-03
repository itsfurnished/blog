'use server'

import { redirect } from 'next/navigation'
import {
  createArticle,
  historyCount,
  popOutline,
  readArticle,
  renameArticle,
  saveHistory,
  saveOutlineHistory,
  splitFinal,
  undoLast,
  writeFinal,
  writeNotes,
  type Article,
  type Notes,
  type ResearchItem,
  type Step,
} from '@/lib/articles'
import { askClaude, parseJson } from '@/lib/claude'
import {
  articlePrompt,
  changePrompt,
  descriptionPrompt,
  learnPrompt,
  metaPrompt,
  outlinePrompt,
  passagePrompt,
  proofreadPrompt,
  researchPrompt,
  subtitlePrompt,
  titlePrompt,
} from '@/lib/prompts'
import { captureEdits, claudeWrote, editsSince, logEvent, markLearned, readLessons, stepText, sweepEdits, unlearned, writeLessons } from '@/lib/taste'

export type Snapshot = Article & { undoable: number; outlineUndoable: number }
export type Result = { article?: Snapshot; error?: string }

const snapshot = (slug: string): Snapshot => ({ ...readArticle(slug), undoable: historyCount(slug), outlineUndoable: historyCount(slug, 'outline') })

async function run(work: () => Promise<string> | string): Promise<Result> {
  try {
    return { article: snapshot(await work()) }
  } catch (error) {
    console.error(error)
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

export async function newArticle() {
  redirect(`/a/${await createArticle()}`)
}

export async function saveNotes(slug: string, patch: Partial<Notes>) {
  await writeNotes(slug, { ...readArticle(slug).notes, ...patch })
}

export async function saveFields(slug: string, fields: Record<string, string | string[]>) {
  await writeFinal(slug, fields, readArticle(slug).body)
}

export async function saveBody(slug: string, body: string) {
  await writeFinal(slug, {}, body)
}

export async function rename(slug: string, next: string): Promise<Result> {
  return run(() => renameArticle(slug, next))
}

const unquote = (text: string) => text.replace(/^["'“]|["'”]$/g, '').trim()
const unfence = (text: string) => text.replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/, '$1').trim()

/**
 * Every Claude step works the same way: it sees Stephen's edits to its last version (and builds on
 * them), those edits are logged for learning, and what it writes becomes the new baseline.
 */
async function generate(slug: string, step: Step, write: (article: Article, edits: string) => Promise<string>) {
  const article = readArticle(slug)
  const edits = editsSince(article, step)
  captureEdits(article, step)
  const text = await write(article, edits)
  claudeWrote(article, step, text)
  maybeLearn()
  return slug
}

const FIELD_KEYS = { title: 'title', subtitle: 'excerpt', meta: 'metaDescription' } as const

export async function generateField(slug: string, step: 'description' | 'title' | 'subtitle' | 'meta'): Promise<Result> {
  return run(() =>
    generate(slug, step, async (article, edits) => {
      if (step === 'description') {
        const text = unquote(await askClaude(descriptionPrompt(article, edits), { model: 'sonnet', research: true }))
        await saveNotes(slug, { description: text })
        return text
      }
      const prompt = { title: titlePrompt, subtitle: subtitlePrompt, meta: metaPrompt }[step](article, edits)
      const text = unquote(await askClaude(prompt, { model: 'sonnet' }))
      await writeFinal(slug, { [FIELD_KEYS[step]]: text }, readArticle(slug).body)
      return text
    }),
  )
}

export async function generateResearch(slug: string, focus: string): Promise<Result> {
  return run(async () => {
    const current = readArticle(slug)
    if (!current.notes.description.trim() && !String(current.fields.title ?? '').trim() && !focus) {
      throw new Error('Add a title or a description first, so Claude knows what to research.')
    }
    const found = parseJson<{ title: string; url: string; notes: string }[]>(await askClaude(researchPrompt(current, focus), { model: 'sonnet', research: true }))
    const article = readArticle(slug)
    const now = new Date().toISOString()
    const items: ResearchItem[] = found.map((item) => ({
      id: crypto.randomUUID(),
      by: 'claude',
      title: String(item.title ?? ''),
      url: String(item.url ?? ''),
      notes: String(item.notes ?? ''),
      addedAt: now,
    }))
    await writeNotes(slug, { ...article.notes, research: [...article.notes.research, ...items] })
    return slug
  })
}

async function saveOutline(slug: string, outline: string, { reopen = false } = {}) {
  const article = readArticle(slug)
  saveOutlineHistory(slug, article.notes.outline)
  await saveNotes(slug, { outline, approved: reopen ? { ...article.notes.approved, outline: undefined } : article.notes.approved })
}

async function saveArticleBody(slug: string, body: string) {
  saveHistory(slug)
  await writeFinal(slug, {}, body)
}

export async function generateOutline(slug: string): Promise<Result> {
  return run(() =>
    generate(slug, 'outline', async (article, edits) => {
      const outline = unfence(await askClaude(outlinePrompt(article, edits), { model: 'opus', code: true }))
      await saveOutline(slug, outline, { reopen: true })
      return outline
    }),
  )
}

export async function generateArticle(slug: string): Promise<Result> {
  return run(() =>
    generate(slug, 'article', async (article, edits) => {
      if (!article.notes.approved.outline) throw new Error('Approve the outline first: the article is written from it.')
      const body = splitFinal(unfence(await askClaude(articlePrompt(article, edits), { model: 'opus', code: true }))).body
      if (!body) throw new Error('Claude returned an empty article.')
      await saveArticleBody(slug, body)
      return body
    }),
  )
}

/**
 * Stephen's request for the outline or article: just the passage he selected when there is one,
 * otherwise the whole thing, always building on his edits.
 */
export async function changeText(slug: string, step: 'outline' | 'article', command: string, selected: string): Promise<Result> {
  return run(() =>
    generate(slug, step, async (article, edits) => {
      const current = step === 'outline' ? article.notes.outline : article.body
      if (!current.trim()) throw new Error(`Generate the ${step} first.`)
      if (command) logEvent({ slug, type: 'command', step, command, passage: selected || undefined })
      let next: string
      if (selected.trim()) {
        const { find, replace } = parseJson<{ find: string; replace: string }>(await askClaude(passagePrompt(step, article, selected, command, edits), { model: 'opus', code: true }))
        if (!find || !current.includes(find)) throw new Error('Claude couldn’t find the part you selected. Select whole lines and try again.')
        next = current.replace(find, replace.trim()).replace(/\n{3,}/g, '\n\n')
      } else {
        if (!command) throw new Error('Select the part to rewrite, or describe the change.')
        next = splitFinal(unfence(await askClaude(changePrompt(step, article, command, edits), { model: 'opus', code: true }))).body
      }
      if (step === 'outline') await saveOutline(slug, next)
      else await saveArticleBody(slug, next)
      return next
    }),
  )
}

let learning: Promise<string | undefined> | null = null

/** Turns signals logged since last time into updated lessons. Never throws. */
async function learn(): Promise<string | undefined> {
  if (learning) return learning
  learning = (async () => {
    sweepEdits()
    const { events, through } = unlearned()
    if (!events.length) return
    try {
      const lessons = await askClaude(learnPrompt(readLessons(), events), { model: 'opus' })
      writeLessons(unfence(lessons))
      markLearned(through)
    } catch (error) {
      console.error(error)
      return `Learning from your edits failed (it retries next time): ${error instanceof Error ? error.message : String(error)}`
    }
  })()
  try {
    return await learning
  } finally {
    learning = null
  }
}

/** Lessons update in the background once enough new signals have piled up. */
function maybeLearn() {
  if (unlearned().events.length >= 6) void learn()
}

export type ProofreadIssue = { quote: string; issue: string; fix: string }

/** Finds grammar issues without changing anything; the editor highlights them in place. */
export async function proofread(slug: string): Promise<{ issues?: ProofreadIssue[]; error?: string }> {
  try {
    const article = readArticle(slug)
    if (!article.body.trim()) return { error: 'There is no article to proofread yet.' }
    const found = parseJson<Partial<ProofreadIssue>[]>(await askClaude(proofreadPrompt(article), { model: 'sonnet' }))
    return {
      issues: found
        .map((item) => ({ quote: String(item.quote ?? '').trim(), issue: String(item.issue ?? '').trim(), fix: String(item.fix ?? '').trim() }))
        .filter((item) => item.quote && item.quote !== item.fix),
    }
  } catch (error) {
    console.error(error)
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

export async function approve(slug: string, step: 'outline' | 'article'): Promise<Result> {
  const result = await run(async () => {
    const article = readArticle(slug)
    if (!stepText(article, step).trim()) throw new Error(`There's no ${step} to approve yet.`)
    captureEdits(article, step)
    await saveNotes(slug, { approved: { ...article.notes.approved, [step]: new Date().toISOString() } })
    return slug
  })
  if (result.error) return result
  return { ...result, error: await learn() }
}

/** Records hand edits to every field (one article, or all) and learns once enough have piled up. */
export async function recordHandEdits(slug?: string) {
  sweepEdits(slug)
  maybeLearn()
}

export async function learnNow(): Promise<{ error?: string }> {
  return { error: await learn() }
}

export async function saveLessons(text: string) {
  writeLessons(text)
}

export async function undoOutline(slug: string): Promise<Result> {
  return run(async () => {
    const article = readArticle(slug)
    captureEdits(article, 'outline')
    const outline = popOutline(slug)
    if (outline !== null) {
      await saveNotes(slug, { outline })
      // Restoring isn't an edit to learn from.
      claudeWrote(article, 'outline', outline)
    }
    return slug
  })
}

export async function undo(slug: string): Promise<Result> {
  return run(() => {
    const article = readArticle(slug)
    captureEdits(article, 'article')
    undoLast(slug)
    claudeWrote(article, 'article', readArticle(slug).body)
    return slug
  })
}
