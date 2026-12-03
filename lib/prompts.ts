import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR, articleIndex, type Article, type Step } from './articles'
import { examples, readLessons, type TasteEvent } from './taste'

const ROLE =
  "You help Stephen, the founder of itsFurnished (a platform for furnished monthly stays where hosts and guests deal directly), write articles for the itsFurnished blog. You are an editor who values the reader's time above everything: clear, organized, accurate, and nothing extra."

const DOCS_DIR = join(APP_DIR, '../docs')
const BRAND_FILE = join(DOCS_DIR, 'notes/product/brand.md')

/** One markdown section, from its heading to the next heading of the same or higher level. */
function section(text: string, heading: string): string {
  const start = text.indexOf(heading)
  if (start === -1) return ''
  const level = heading.match(/^#+/)![0].length
  const next = text.slice(start + heading.length).search(new RegExp(`\\n#{1,${level}} `))
  return text.slice(start, next === -1 ? undefined : start + heading.length + next).trim()
}

const join2 = (...parts: string[]) => parts.filter((part) => part.trim()).join('\n\n')

/** Steps that can read the app are told to check every product claim there. */
const PRODUCT_FACTS = `## Facts about itsFurnished come from the app's code, not from memory

You can read the itsFurnished app with the Read, Grep, and Glob tools. The app is in ${APP_DIR}; the company's docs are in ${DOCS_DIR}. Before you write anything about how itsFurnished works (screens, their order and names, what each asks for, limits, what's free or paid, what's required to publish, what happens after), open the code and check it. Good places to start:
- The listing flow, in order, with each screen's heading and help link: src/app/(frontend)/components/features/host-listing/listing-screens.ts (and the wizard folders beside it).
- Field limits: src/app/(frontend)/components/features/host-listing/listing-limits.ts.
- How the site describes itsFurnished (the words Stephen uses): src/app/(frontend)/components/features/homepage/ and src/app/(frontend)/components/features/hosting/.

The code wins over the research, the outline, and the current text. Describe the product the way the app presents it, in its screens' and buttons' own words. Never invent a count, grouping, order, or name the app doesn't have. If you can't confirm a claim in the code, leave it out.`

/** Stephen's brand voice and vocabulary, read fresh from the company docs. */
function voice(): string {
  let brand = ''
  try {
    const text = readFileSync(BRAND_FILE, 'utf8')
    brand = [section(text, '### Brand Adjectives'), section(text, '### The Tension That Makes It Human'), section(text, '## Vocabulary')].filter(Boolean).join('\n\n')
  } catch {}
  return `## Voice and vocabulary (from Stephen's brand guide)\n\n${brand}\n\nCall itsFurnished a platform, never a marketplace. Use Stephen's words over generic industry ones.`
}

/** The ranked rules, the kind rules, the brand voice, and the lessons learned from Stephen, read fresh each call. */
function rules(): string {
  const writing = readFileSync(join(process.cwd(), 'WRITING.md'), 'utf8')
  const lessons = readLessons().trim()
  return join2(
    section(writing, '## Rules'),
    section(writing, '## Kind rules').replace('## Kind rules', '## Extra rules for some kinds of article (apply the ones that fit this article)'),
    voice(),
    lessons && `## Lessons from Stephen's own edits (these win over every rule above)\n\n${lessons}`,
  )
}

function research(article: Article): string {
  const items = article.notes.research
  if (!items.length) return 'Research: (none yet)'
  return `Research (the only allowed source of outside facts; cite by number):\n${items
    .map((item, i) => `[${i + 1}] ${item.by === 'me' ? "Stephen's research" : "Claude's research"}: ${item.title || item.url}\nURL: ${item.url || '(none)'}\n${item.notes}`)
    .join('\n\n')}`
}

/** What exists so far: each new piece is written from everything before it. */
function context(article: Article, { outline = false, body = false } = {}): string {
  return join2(
    `What the article is about (Stephen's description):\n${article.notes.description || '(not written yet)'}`,
    `Title: ${article.fields.title || '(not written yet)'}`,
    `Subtitle: ${article.fields.excerpt || '(not written yet)'}`,
    outline && article.notes.outline ? `Outline:\n${article.notes.outline}` : '',
    body && article.body ? `The article:\n${article.body}` : '',
  )
}

function articleList(article: Article): string {
  return `Articles already on the blog (link to these instead of covering their topics; don't duplicate them):\n${articleIndex()
    .filter((other) => other.slug !== article.slug)
    .map((other) => `- /blog/${other.slug}: ${other.title}${other.draft ? ' (draft)' : ''}`)
    .join('\n')}`
}

const STEP_NAMES: Record<Step, string> = {
  description: 'description',
  title: 'title',
  subtitle: 'subtitle',
  meta: 'search result description',
  outline: 'outline',
  article: 'article',
}

/** Stephen's edits to Claude's last version: the direction the regenerated version must follow. */
function yourEdits(step: Step, current: string, edits: string): string {
  if (!current.trim()) return ''
  if (!edits) return `The current ${STEP_NAMES[step]}:\n<<<CURRENT\n${current}\nCURRENT>>>\nWrite a better version.`
  return `The current ${STEP_NAMES[step]}, which Stephen edited after you last wrote it:
<<<CURRENT
${current}
CURRENT>>>

His edits to your last version (- what he removed, + what he wrote):
${edits}

His edits show where he wants it to go. Keep every edit he made, and carry the same direction into everything else you write.`
}

function exampleOutlines(article: Article): string {
  const found = examples(article.slug).filter((example) => example.notes.outline.trim())
  if (!found.length) return ''
  return `Outlines of articles Stephen approved (match their structure and brevity, not their topic):\n\n${found.map((example) => `<<<EXAMPLE: ${example.fields.title}\n${example.notes.outline}\nEXAMPLE>>>`).join('\n\n')}`
}

function exampleArticles(article: Article): string {
  const found = examples(article.slug)
  if (!found.length) return ''
  return `Articles Stephen approved (match their length, organization, and voice, not their topic):\n\n${found.map((example) => `<<<EXAMPLE: ${example.fields.title}\n${example.body}\nEXAMPLE>>>`).join('\n\n')}`
}

const PLAIN_REPLY = (what: string) => `Reply with the ${what} only: no quotes, no explanation.`

export function descriptionPrompt(article: Article, edits: string): string {
  const current = article.notes.description
  return join2(
    ROLE,
    articleList(article),
    current.trim()
      ? yourEdits('description', current, edits)
      : `Stephen hasn't decided what this article is about. Propose the single most useful article to write next: research what hosts and guests of furnished monthly rentals search for and ask (web search), find questions the blog doesn't answer yet, and prefer one that brings itsFurnished hosts or guests. Pick one; don't list options.`,
    research(article),
    PRODUCT_FACTS,
    `Write what the article is about, in 2 to 4 plain sentences: the one question it answers, who it's for, and what they'll be able to do after reading.`,
    PLAIN_REPLY('description'),
  )
}

export function titlePrompt(article: Article, edits: string): string {
  return join2(
    ROLE,
    context(article, { outline: true }),
    research(article),
    yourEdits('title', String(article.fields.title ?? ''), edits),
    rules(),
    `Write the article's title: the question it answers, phrased the way a reader would search it, with the primary search phrase in it. Plain words, under 70 characters.`,
    PLAIN_REPLY('title'),
  )
}

export function subtitlePrompt(article: Article, edits: string): string {
  return join2(
    ROLE,
    context(article, { outline: true }),
    yourEdits('subtitle', String(article.fields.excerpt ?? ''), edits),
    rules(),
    `Write the article's subtitle: the line under the title and on the article's card. One plain sentence, under 140 characters, that tells the reader what they'll get. It works with the title above it, so don't repeat the title's words.`,
    PLAIN_REPLY('subtitle'),
  )
}

/** Where the search result description shows, and what that asks of it. */
const META_RULES = `The search result description (metaDescription) is what Google shows under the title in search results, and what AI assistants and link previews quote, often without the title. So it must stand alone: someone who sees only this sentence should know what the article is about, who it is for, and what they will get. Name the topic in plain words with the primary search phrase in it; don't restate the title or list steps. One or two complete sentences, between 140 and 155 characters, no quotes, no clickbait.`

export function metaPrompt(article: Article, edits: string): string {
  return join2(
    ROLE,
    context(article, { outline: !article.body, body: true }),
    yourEdits('meta', String(article.fields.metaDescription ?? ''), edits),
    rules(),
    `Write the article's search result description.\n\n${META_RULES}`,
    PLAIN_REPLY('description'),
  )
}

export function researchPrompt(article: Article, focus: string): string {
  const known = article.notes.research.map((item) => item.url).filter(Boolean)
  return join2(
    ROLE,
    context(article, { outline: true }),
    focus ? `Focus this round on: ${focus}` : '',
    `Research this article.

If it is about the itsFurnished product itself (how a screen, step, setting, or feature works), the app's code is the primary source: it is in ${APP_DIR} (pages and components under src/app, product notes in ${DOCS_DIR}/notes). Read the code that implements it and report what the product actually does, in user-facing words, never code names. Cite each code finding with its path relative to ${APP_DIR} as the "url".

For everything else, search the web: what people ask about the topic ("People also ask"-style questions), what the top results cover and miss, and the facts the article needs. Prefer primary sources: statutes, government pages, public datasets, and each company's own pages for claims about that company. Never use pages behind a login or lead form.

Already collected (don't repeat these): ${known.length ? known.join(', ') : 'nothing yet'}

Return 5 to 10 findings. Each finding is one source and what it says that the article can use: specific facts, figures, and dates, stated as what the source says, in 1 to 4 plain sentences. Open each page or file you cite and confirm the finding is in it.

Reply with only a JSON array, no other text:
[{"title": "Source name: page title", "url": "https://...", "notes": "What it says."}]`,
  )
}

const OUTLINE_SHAPE = `The outline shows the article's structure at a glance, in as few words as possible: one bullet for the opening answer, then a \`##\` heading per section, worded as it will appear in the article, each with one or two bullets of a few words (under about 8) saying what goes there. Cite research numbers ([1], [2]) only where a fact depends on them. Only what's needed to answer the article's one question; link other articles for the rest. A \`## Sources\` heading (no bullets) only if the article will cite research, and a \`## Frequently asked questions\` heading with short questions only if real searches ask follow-ups the sections won't answer.

Reply with the outline only, in markdown: \`##\` headings and one level of \`-\` bullets. No other text.`

export function outlinePrompt(article: Article, edits: string): string {
  return join2(
    ROLE,
    context(article),
    research(article),
    articleList(article),
    exampleOutlines(article),
    yourEdits('outline', article.notes.outline, edits),
    PRODUCT_FACTS,
    rules(),
    `Write the article's outline.\n\n${OUTLINE_SHAPE}`,
  )
}

const BODY_FORMAT = `Use only this markdown: \`##\` and \`###\` headings, \`-\` bullets, \`1.\` steps, tables (header row, \`| --- |\` divider, rows), \`>\` quotes, **bold**, [links](url), and paragraphs separated by a blank line. No images, no \`#\` heading (the title shows above the body), no italics, no nested lists. An FAQ is \`## Frequently asked questions\` with \`### Question\` and one short answer paragraph each, always last.`

export function articlePrompt(article: Article, edits: string): string {
  return join2(
    ROLE,
    context(article),
    `The outline Stephen approved (follow its sections and order; it's a plan, not a source of facts, so check product facts against the code):\n${article.notes.outline}`,
    research(article),
    articleList(article),
    exampleArticles(article),
    yourEdits('article', article.body, edits),
    PRODUCT_FACTS,
    rules(),
    `Write the article body. If a sentence doesn't help the reader act on the answer, leave it out.\n\n${BODY_FORMAT}\n\nReply with the article body only, in markdown, starting with its first sentence: no front matter, no title, no other text.`,
  )
}

/** A change to the whole outline or article, when no passage is selected. */
export function changePrompt(step: 'outline' | 'article', article: Article, command: string, edits: string): string {
  const current = step === 'outline' ? article.notes.outline : article.body
  return join2(
    ROLE,
    context(article, { outline: step === 'article' }),
    research(article),
    yourEdits(step, current, edits),
    `Stephen's request: ${command}\n\nMake that change and only that change. Keep everything else exactly as it is, including every edit he made.`,
    PRODUCT_FACTS,
    rules(),
    step === 'outline' ? OUTLINE_SHAPE : `${BODY_FORMAT}\n\nReply with the complete article body only, in markdown: no front matter, no title, no other text.`,
  )
}

/** Rewrites only the passage Stephen selected, in light of his edits. */
export function passagePrompt(step: 'outline' | 'article', article: Article, selected: string, command: string, edits: string): string {
  const current = step === 'outline' ? article.notes.outline : article.body
  return join2(
    ROLE,
    context(article, { outline: step === 'article' }),
    research(article),
    yourEdits(step, current, edits),
    `Stephen selected this part of the ${step} (as plain text, without markdown):\n<<<SELECTED\n${selected}\nSELECTED>>>`,
    command ? `His request for it: ${command}` : 'He wants that part rewritten, following the direction of his edits.',
    `Rewrite only the selected part. Keep the rest of the ${step} exactly as it is.`,
    PRODUCT_FACTS,
    rules(),
    step === 'outline' ? OUTLINE_SHAPE.replace(/\n\nReply with[\s\S]*$/, '') : BODY_FORMAT,
    `Reply with only a JSON object, no other text:
{"find": "the selected part exactly as it appears in the markdown above, character for character, including its markdown (whole lines)", "replace": "the new markdown for that part"}`,
  )
}

/** Grammar only: what's wrong, never a rewrite. The quote must be findable in the rendered article. */
export function proofreadPrompt(article: Article): string {
  return join2(
    'You are a careful proofreader for the itsFurnished blog.',
    `The article (markdown):\n<<<ARTICLE\n${article.body}\nARTICLE>>>`,
    `Proofread it for grammar only: spelling, typos, punctuation, verb and pronoun agreement, missing or doubled words, wrong word (its/it's, then/than), capitalization, consistent tense, the serial (Oxford) comma in lists of three or more, and the brand name spelled "itsFurnished". Don't flag style, tone, word choice, or sentence length unless it's actually ungrammatical. Don't flag markdown.

For each issue give:
- "quote": the exact words with the problem, copied character for character from the article as a reader sees it, with no markdown symbols (no **, #, -, or [link](url) syntax; for a link, quote its visible text). 3 to 12 words, enough to be unique in the article, all from one sentence.
- "issue": what's wrong, in under 10 words.
- "fix": the corrected version of the quote.

Reply with only a JSON array, no other text; [] if there are no issues:
[{"quote": "...", "issue": "...", "fix": "..."}]`,
  )
}

function describeEvent(event: TasteEvent): string {
  if (event.type === 'written') return `Stephen wrote this ${STEP_NAMES[event.step]} himself (${event.slug}):\n${event.text}`
  if (event.type === 'edit') return `Stephen edited Claude's ${STEP_NAMES[event.step]} (${event.slug}). What he removed (-) and wrote (+):\n${event.diff}`
  return `Stephen asked Claude to change the ${STEP_NAMES[event.step]} (${event.slug})${event.passage ? `, this part: "${event.passage.slice(0, 300)}"` : ''}: "${event.command}"`
}

export function learnPrompt(lessons: string, events: TasteEvent[]): string {
  const writing = readFileSync(join(process.cwd(), 'WRITING.md'), 'utf8')
  return join2(
    'You maintain the style notes that teach an AI writer how Stephen, the founder of itsFurnished, writes blog articles.',
    `The standing rules (don't repeat these as lessons unless his edits show one needs sharpening):\n${section(writing, '## Rules')}`,
    `The current lessons:\n${lessons.trim() || '(none yet)'}`,
    `New signals from Stephen's work since the lessons were last updated (his own writing and his edits show his style; his requests show what he wants):\n\n${events.map(describeEvent).join('\n\n')}`,
    `Update the lessons from these signals. A lesson is a short, concrete note about how Stephen writes or what he wants: word choices, tone, length, structure, what he cuts, what he adds. Generalize beyond the one article, and add a tiny before → after example when it helps. Merge with existing lessons: sharpen or replace one when a signal refines it, drop one a newer signal contradicts, never duplicate. Ignore edits that only fix one article's facts. Keep the 40 most useful lessons at most, most important first.

Reply with only the full updated lessons as a markdown bullet list, no heading and no other text.`,
  )
}
