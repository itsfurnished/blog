'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  approve,
  changeText,
  generateArticle,
  generateField,
  generateOutline,
  generateResearch,
  proofread,
  rename,
  saveBody,
  saveFields,
  saveNotes,
  undo,
  undoOutline,
  type ProofreadIssue,
  type Result,
  type Snapshot,
} from '@/app/actions'
import type { Notes, ResearchItem } from '@/lib/articles'
import { imageSrc } from '@/lib/image'
import { htmlToMarkdown, markdownToHtml } from '@/lib/markdown'

const DRAFT_DATE = 'YYYY-MM-DD'
type Tab = 'research' | 'outline' | 'article'

const field = 'w-full rounded-xl border-2 border-line bg-white px-3.5 py-2.5 text-base outline-none focus:border-action'
const primary = 'rounded-xl bg-action px-4 py-2.5 text-base font-semibold text-white hover:bg-action-deep disabled:opacity-40'
const secondary = 'rounded-xl bg-tint-deep px-4 py-2.5 text-base font-semibold text-action hover:bg-tint disabled:opacity-40'
const label = 'mb-2 block text-base font-semibold'
/** The side panel: its own column on wide screens so it never covers the page, pinned to the bottom while scrolling. */
const aside = 'sticky bottom-4 z-20 max-h-[calc(100vh-2rem)] self-end overflow-y-auto rounded-2xl shadow-lg xl:col-start-1 xl:row-start-1'
/** The outline and article column: the site's article text column is 848px wide on desktop. */
const column = 'min-w-0 xl:col-start-2 xl:row-start-1 xl:w-[calc(53rem+5rem+4px)]'

/** One pending save: what changed and where it goes. */
type Save = { kind: 'notes'; patch: Partial<Notes> } | { kind: 'field'; key: string; value: string | string[] } | { kind: 'body'; body: string }
const backupKey = (slug: string, key: string) => `blog-studio:${slug}:${key}`
const send = (slug: string, save: Save) =>
  save.kind === 'notes' ? saveNotes(slug, save.patch) : save.kind === 'field' ? saveFields(slug, { [save.key]: save.value }) : saveBody(slug, save.body)

const text = (value: unknown) => (Array.isArray(value) ? value.join(', ') : String(value ?? ''))

export function Editor({ initial }: { initial: Snapshot }) {
  const router = useRouter()
  const [article, setArticle] = useState(initial)
  const [tab, setTab] = useState<Tab>(initial.notes.approved.outline || initial.body ? 'article' : initial.notes.outline ? 'outline' : 'research')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [bodyVersion, setBodyVersion] = useState(0)
  /** The text Stephen last selected in the outline or article: what "Rewrite selection" changes. */
  const [selection, setSelection] = useState('')
  /** Grammar issues from the last proofread: highlighted in the article, never applied. */
  const [issues, setIssues] = useState<ProofreadIssue[] | null>(null)
  const [found, setFound] = useState<boolean[]>([])
  const [activeIssue, setActiveIssue] = useState<number | null>(null)
  const quotes = useMemo(() => issues?.map((issue) => issue.quote), [issues])
  const slug = useRef(initial.slug)

  /**
   * Edits never get lost: each one is kept in this browser (localStorage) the moment it's typed,
   * saved to disk a moment later, retried until the save works, and only then dropped from the
   * browser. Anything still unsaved when the page closes is restored on the next visit.
   */
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const pending = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>())
  const later = (key: string, save: Save) => {
    const backup = backupKey(slug.current, key)
    const stored = JSON.stringify(save)
    try {
      localStorage.setItem(backup, stored)
    } catch {}
    clearTimeout(pending.current.get(key)?.timer)
    const run = () => {
      pending.current.delete(key)
      queue.current = queue.current.then(async () => {
        try {
          await send(slug.current, save)
          if (localStorage.getItem(backup) === stored) localStorage.removeItem(backup)
        } catch {
          setError('Couldn’t save your last edit, so it’s kept in this browser and retrying every few seconds.')
          // Retry unless a newer edit to the same thing is already waiting.
          if (!pending.current.has(key)) pending.current.set(key, { timer: setTimeout(() => pending.current.get(key)?.run(), 3000), run })
        }
      })
    }
    pending.current.set(key, { timer: setTimeout(run, 600), run })
  }
  const flush = async () => {
    for (const { timer, run } of [...pending.current.values()]) {
      clearTimeout(timer)
      run()
    }
    await queue.current
  }

  // Restore edits a closed tab or crash never got to save.
  useEffect(() => {
    const prefix = backupKey(slug.current, '')
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(prefix))
    for (const backup of keys) {
      const save = JSON.parse(localStorage.getItem(backup) ?? 'null') as Save | null
      if (!save) continue
      if (save.kind === 'notes') setArticle((a) => ({ ...a, notes: { ...a.notes, ...save.patch } }))
      if (save.kind === 'field') setArticle((a) => ({ ...a, fields: { ...a.fields, [save.key]: save.value } }))
      if (save.kind === 'body') setArticle((a) => ({ ...a, body: save.body }))
      later(backup.slice(prefix.length), save)
    }
    if (keys.length) setBodyVersion((v) => v + 1)
    // Leaving the page (closing, switching apps, going back to the list) saves right away.
    const leave = () => void flush()
    const hidden = () => document.visibilityState === 'hidden' && leave()
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', hidden)
      leave()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current.size || busy) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  const setNotes = (patch: Partial<Notes>) => {
    setArticle((a) => ({ ...a, notes: { ...a.notes, ...patch } }))
    later(`notes:${Object.keys(patch).join()}`, { kind: 'notes', patch })
  }
  const setField = (key: string, value: string | string[]) => {
    setArticle((a) => ({ ...a, fields: { ...a.fields, [key]: value } }))
    later(`field:${key}`, { kind: 'field', key, value })
  }
  const setResearch = (research: ResearchItem[]) => {
    setArticle((a) => ({ ...a, notes: { ...a.notes, research } }))
    later('notes:research', { kind: 'notes', patch: { research } })
  }

  /** Runs one Claude step after every edit has saved, then shows what it wrote. */
  const ask = async (name: string, step: () => Promise<Result>) => {
    setError('')
    setBusy(name)
    try {
      await flush()
      const result = await step()
      if (result.error) setError(result.error)
      if (result.article) {
        setArticle(result.article)
        setSelection('')
        // Editors render once per version, so show what Claude wrote by remounting them.
        setBodyVersion((v) => v + 1)
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(null)
    }
  }

  const runProofread = async () => {
    setError('')
    setBusy('proofread')
    try {
      await flush()
      const result = await proofread(slug.current)
      if (result.error) setError(result.error)
      setIssues(result.issues ?? null)
      setActiveIssue(null)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(null)
    }
  }

  const renameTo = async (next: string) => {
    await flush()
    const result = await rename(slug.current, next)
    if (result.error) return setError(result.error)
    if (result.article && result.article.slug !== slug.current) {
      slug.current = result.article.slug
      setArticle(result.article)
      router.replace(`/a/${result.article.slug}`)
    }
  }

  const published = article.fields.publishedDate !== DRAFT_DATE
  const generateButton = (step: 'description' | 'title' | 'subtitle', has: boolean) => (
    <button
      className={`${secondary} shrink-0`}
      disabled={!!busy}
      onClick={() => ask(step, () => generateField(slug.current, step))}
      title={has ? 'Writes a new version that builds on your edits' : undefined}
    >
      {busy === step ? 'Writing…' : has ? 'Regenerate' : 'Generate'}
    </button>
  )

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4 text-base">
        <Link href="/" className="font-semibold text-soft hover:text-ink">
          ← Articles
        </Link>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${published ? 'bg-mint-tint text-mint-ink' : 'bg-sun-tint text-sun-ink'}`}>
          {published ? `Published ${article.fields.publishedDate}` : 'Draft'}
        </span>
      </div>

      <section className="mb-10 space-y-6">
        <div>
          <label className={label} htmlFor="description">
            What is this article about?
          </label>
          <div className="flex items-start gap-3">
            <textarea
              id="description"
              rows={3}
              className={`${field} field-sizing-content min-h-24 resize-none`}
              placeholder="The question it answers and who it's for. Leave it empty and click Generate for an idea."
              value={article.notes.description}
              onChange={(e) => setNotes({ description: e.target.value })}
            />
            {generateButton('description', !!article.notes.description.trim())}
          </div>
        </div>
        <div>
          <label className={label} htmlFor="title">
            Title
          </label>
          <div className="flex gap-3">
            <input id="title" className={`${field} text-lg font-semibold`} value={text(article.fields.title)} onChange={(e) => setField('title', e.target.value)} />
            {generateButton('title', !!text(article.fields.title).trim())}
          </div>
        </div>
        <div>
          <label className={label} htmlFor="subtitle">
            Subtitle
          </label>
          <div className="flex items-start gap-3">
            <textarea
              id="subtitle"
              rows={2}
              className={`${field} field-sizing-content resize-none`}
              placeholder="The line under the title, also shown on the article's card."
              value={text(article.fields.excerpt)}
              onChange={(e) => setField('excerpt', e.target.value)}
            />
            {generateButton('subtitle', !!text(article.fields.excerpt).trim())}
          </div>
        </div>
      </section>

      <div className="mb-8 flex gap-1 border-b-2 border-line">
        {(['research', 'outline', 'article'] as const).map((name, i) => {
          const done = name === 'research' ? article.notes.research.length > 0 : !!article.notes.approved[name]
          return (
            <button
              key={name}
              onClick={() => {
                setTab(name)
                setSelection('')
              }}
              className={`-mb-0.5 flex items-center gap-2 border-b-2 px-4 py-2.5 text-base font-semibold capitalize ${tab === name ? 'border-coral text-ink' : 'border-transparent text-quiet hover:text-ink'}`}
            >
              <span className={`grid size-6 place-items-center rounded-full text-sm ${done ? 'bg-mint-tint text-mint-ink' : 'bg-tint text-quiet'}`}>{done ? '✓' : i + 1}</span>
              {name}
              {name === 'research' && article.notes.research.length > 0 && <span className="text-quiet">{article.notes.research.length}</span>}
            </button>
          )
        })}
      </div>

      {busy && <Working key={busy} name={busy} />}
      {error && <p className="mb-6 rounded-xl bg-coral-tint px-4 py-3 text-base text-coral-ink">{error}</p>}

      {tab === 'research' && (
        <Research
          items={article.notes.research}
          onChange={setResearch}
          busy={!!busy}
          onGenerate={(focus) => ask('research', () => generateResearch(slug.current, focus))}
        />
      )}

      {tab === 'outline' && (
        <div className="grid gap-8 xl:grid-cols-[minmax(16rem,1fr)_auto]">
          <div className={`${column} rounded-3xl border-2 border-line bg-white px-6 py-8 sm:px-10`}>
            <Body
              key={`${article.slug}-outline-${bodyVersion}`}
              markdown={article.notes.outline}
              placeholder="The outline appears here. Generate it, or click and start typing."
              onChange={(outline) => setNotes({ outline })}
              onSelect={setSelection}
            />
          </div>
          <aside className={aside}>
            <Assistant
              step="outline"
              busy={busy}
              error={error}
              hasBody={!!article.notes.outline.trim()}
              selection={selection}
              onClearSelection={() => setSelection('')}
              undoable={article.outlineUndoable}
              onGenerate={() => (!article.notes.outline.trim() || window.confirm('Write a whole new outline? It builds on your edits, and Undo brings this version back.')) && ask('outline', () => generateOutline(slug.current))}
              onChange={(command) => ask('change', () => changeText(slug.current, 'outline', command, selection))}
              onUndo={() => ask('undo', () => undoOutline(slug.current))}
              approval={{
                approved: !!article.notes.approved.outline,
                label: 'Approve outline',
                help: 'The article is written from the approved outline.',
                onApprove: () => ask('approve', () => approve(slug.current, 'outline')),
              }}
            />
          </aside>
        </div>
      )}

      {tab === 'article' && (
        <div className="grid gap-8 xl:grid-cols-[minmax(16rem,1fr)_auto]">
          <div className={`${column} space-y-6`}>
            <Details article={article} published={published} setField={setField} renameTo={renameTo} busy={busy} onGenerateMeta={() => ask('meta', () => generateField(slug.current, 'meta'))} />

            <article className="rounded-3xl border-2 border-line bg-white px-6 py-10 sm:px-10">
              <div className="mx-auto max-w-[53rem]">
                <h1 className="text-4xl font-bold tracking-tight">{text(article.fields.title) || 'Untitled'}</h1>
                {text(article.fields.excerpt) && <p className="mt-4 text-xl leading-relaxed text-soft">{text(article.fields.excerpt)}</p>}
                {text(article.fields.imageUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageSrc(text(article.fields.imageUrl))} alt="" className="mt-10 aspect-video w-full rounded-2xl object-cover" />
                )}
                <div className="mt-10">
                  <Body
                    key={`${article.slug}-${bodyVersion}`}
                    markdown={article.body}
                    placeholder="The article appears here. Generate it, or click and start typing."
                    onChange={(body) => {
                      setArticle((a) => ({ ...a, body }))
                      later('body', { kind: 'body', body })
                    }}
                    onSelect={setSelection}
                    highlights={quotes}
                    active={activeIssue}
                    onFound={setFound}
                  />
                </div>
              </div>
            </article>
          </div>

          <aside className={aside}>
            <Assistant
              step="article"
              busy={busy}
              error={error}
              hasBody={!!article.body.trim()}
              selection={selection}
              onClearSelection={() => setSelection('')}
              undoable={article.undoable}
              locked={article.notes.approved.outline ? undefined : 'Approve the outline first.'}
              onGenerate={() => (!article.body.trim() || window.confirm('Write a whole new article? It builds on your edits, and Undo brings this version back.')) && ask('article', () => generateArticle(slug.current))}
              onChange={(command) => ask('change', () => changeText(slug.current, 'article', command, selection))}
              onUndo={() => ask('undo', () => undo(slug.current))}
              approval={{
                approved: !!article.notes.approved.article,
                label: 'Approve article',
                help: 'Approved articles become examples Claude writes toward.',
                onApprove: () => ask('approve', () => approve(slug.current, 'article')),
              }}
            >
              <Proofread
                issues={issues}
                found={found}
                active={activeIssue}
                busy={busy}
                hasBody={!!article.body.trim()}
                onRun={runProofread}
                onPick={setActiveIssue}
                onClear={() => {
                  setIssues(null)
                  setActiveIssue(null)
                }}
              />
            </Assistant>
          </aside>
        </div>
      )}
    </div>
  )
}

function Working({ name }: { name: string }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  const what: Record<string, string> = {
    description: 'Writing what the article is about (an idea from scratch can take a few minutes)',
    title: 'Writing a title',
    subtitle: 'Writing a subtitle',
    meta: 'Writing the search result description',
    research: 'Researching the web (usually 2–5 minutes)',
    outline: 'Writing the outline (it checks the app’s code, so 1–2 minutes)',
    article: 'Writing the article (usually 1–3 minutes)',
    change: 'Making the change',
    proofread: 'Proofreading for grammar',
    approve: 'Approving and learning from your edits',
    undo: 'Restoring',
  }
  return (
    <p className="mb-6 flex items-center gap-3 rounded-xl bg-sky-tint px-4 py-3 text-base text-sky-ink">
      <span className="size-2.5 animate-pulse rounded-full bg-sky-ink" />
      {what[name] ?? 'Working'}… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </p>
  )
}

type Approval = { approved: boolean; label: string; help: string; onApprove: () => void }

/** The side panel: approve, rewrite the selected part (or ask for a change), regenerate, undo. */
function Assistant({ step, busy, error, hasBody, selection, onClearSelection, undoable, locked, approval, children, onGenerate, onChange, onUndo }: {
  step: 'outline' | 'article'
  busy: string | null
  error: string | null | undefined
  hasBody: boolean
  selection: string
  onClearSelection: () => void
  undoable: number
  /** Why Generate is unavailable, when the outline isn't approved yet. */
  locked?: string
  approval: Approval
  children?: ReactNode
  onGenerate: () => void
  onChange: (command: string) => void
  onUndo: () => void
}) {
  const [value, setValue] = useState('')
  const canRun = !busy && hasBody && (!!selection || !!value.trim())
  const run = () => {
    if (!canRun) return
    onChange(value.trim())
    setValue('')
  }
  const id = useId()
  return (
    <div className="space-y-4 rounded-2xl border-2 border-line bg-white p-4">
      <div className="space-y-2">
        <button
          className={`w-full ${approval.approved ? 'rounded-xl bg-mint-tint px-4 py-2.5 text-base font-semibold text-mint-ink' : primary}`}
          disabled={!!busy || !hasBody || approval.approved}
          onClick={approval.onApprove}
        >
          {busy === 'approve' ? 'Approving…' : approval.approved ? '✓ Approved' : approval.label}
        </button>
        <p className="text-sm text-quiet">{approval.help}</p>
      </div>

      {children}

      <div className="space-y-3 border-t-2 border-line pt-4">
        <label className="block text-base font-semibold" htmlFor={id}>
          {selection ? 'Rewrite the selected part' : `Change the ${step}`}
        </label>
        {selection ? (
          <div className="flex items-start gap-2 rounded-xl bg-tint p-3">
            <p className="line-clamp-5 flex-1 text-sm whitespace-pre-line text-soft">{selection}</p>
            <button className="text-sm font-semibold text-quiet hover:text-ink" onClick={onClearSelection} title="Clear the selection">
              ✕
            </button>
          </div>
        ) : (
          <p className="text-sm text-quiet">Select text in the {step} to rewrite just that part.</p>
        )}
        <textarea
          id={id}
          className={`${field} min-h-28 resize-y`}
          placeholder={!hasBody ? `Generate the ${step} first` : selection ? 'Optional: how to change it' : `What to change, e.g. “${step === 'outline' ? 'merge the last two sections' : 'shorten the intro'}”`}
          value={value}
          disabled={!hasBody}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && run()}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-quiet">⌘ Enter to send</span>
          <button className={secondary} disabled={!canRun} onClick={run}>
            {busy === 'change' ? 'Working…' : selection ? 'Rewrite selection' : 'Update'}
          </button>
        </div>
        <p className="text-sm text-quiet">Claude sees every edit you’ve made and follows their direction.</p>
      </div>

      {busy && <p className="text-sm text-sky-ink">Working… this refreshes when it’s done.</p>}
      {!busy && error && <p className="text-sm text-coral-ink">{error}</p>}

      <div className="flex gap-2 border-t-2 border-line pt-4">
        <button className={`${secondary} flex-1`} disabled={!!busy || !!locked} onClick={onGenerate} title={locked}>
          {busy === step ? 'Writing…' : hasBody ? `Regenerate ${step}` : `Generate ${step}`}
        </button>
        <button className={secondary} disabled={!!busy || !undoable} onClick={onUndo} title="Restore the version from before the last Claude change">
          Undo{undoable ? ` (${undoable})` : ''}
        </button>
      </div>
      {locked && <p className="text-sm text-quiet">{locked}</p>}
    </div>
  )
}

/** Grammar issues, highlighted in the article; nothing changes until Stephen fixes it himself. */
function Proofread({ issues, found, active, busy, hasBody, onRun, onPick, onClear }: {
  issues: ProofreadIssue[] | null
  found: boolean[]
  active: number | null
  busy: string | null
  hasBody: boolean
  onRun: () => void
  onPick: (index: number) => void
  onClear: () => void
}) {
  return (
    <div className="space-y-3 border-t-2 border-line pt-4">
      <button className={`${secondary} w-full`} disabled={!!busy || !hasBody} onClick={onRun}>
        {busy === 'proofread' ? 'Proofreading…' : issues ? 'Proofread again' : 'Proofread for grammar'}
      </button>
      {issues && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{issues.length ? `${issues.length} to check, highlighted in the article` : 'No grammar issues found'}</p>
            <button className="text-sm font-semibold text-quiet hover:text-ink" onClick={onClear}>
              Clear
            </button>
          </div>
          <ul className="space-y-2">
            {issues.map((issue, i) => (
              <li key={i}>
                <button
                  className={`w-full rounded-xl border-2 p-3 text-left text-sm ${active === i ? 'border-coral bg-coral-tint' : 'border-line hover:bg-tint'} ${found[i] === false ? 'opacity-50' : ''}`}
                  onClick={() => onPick(i)}
                  title={found[i] === false ? 'This text is no longer in the article' : 'Show it in the article'}
                >
                  <span className="block font-semibold text-ink">{issue.issue}</span>
                  <span className="mt-1 block text-soft">“{issue.quote}”</span>
                  <span className="mt-1 block text-mint-ink">→ {issue.fix}</span>
                  {found[i] === false && <span className="mt-1 block text-quiet">Fixed or no longer in the text</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Command({ placeholder, button, disabled, onRun, clearOnRun = false }: { placeholder: string; button: string; disabled: boolean; onRun: (value: string) => void; clearOnRun?: boolean }) {
  const [value, setValue] = useState('')
  const run = () => {
    if (disabled || (clearOnRun && !value.trim())) return
    onRun(value.trim())
    if (clearOnRun) setValue('')
  }
  return (
    <div className="flex gap-3">
      <input className={field} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} />
      <button className={clearOnRun ? secondary : primary} disabled={disabled || (clearOnRun && !value.trim())} onClick={run}>
        {button}
      </button>
    </div>
  )
}

function Research({ items, onChange, busy, onGenerate }: { items: ResearchItem[]; onChange: (items: ResearchItem[]) => void; busy: boolean; onGenerate: (focus: string) => void }) {
  const [url, setUrl] = useState('')
  const [notes, setNotes] = useState('')
  const mine = items.filter((item) => item.by === 'me')
  const claudes = items.filter((item) => item.by === 'claude')

  const add = () => {
    if (!url.trim() && !notes.trim()) return
    onChange([...items, { id: crypto.randomUUID(), by: 'me', title: '', url: url.trim(), notes: notes.trim(), addedAt: new Date().toISOString() }])
    setUrl('')
    setNotes('')
  }
  const update = (id: string, patch: Partial<ResearchItem>) => onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  const remove = (id: string) => onChange(items.filter((item) => item.id !== id))

  return (
    <div className="grid gap-12 lg:grid-cols-2">
      <section>
        <h2 className="mb-4 text-xl font-bold">My research</h2>
        <div className="mb-6 space-y-3 rounded-2xl bg-tint p-4">
          <input className={field} placeholder="Link" value={url} onChange={(e) => setUrl(e.target.value)} />
          <textarea className={field} rows={5} placeholder="Paste what you found useful" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className={primary} disabled={!url.trim() && !notes.trim()} onClick={add}>
            Add
          </button>
        </div>
        <Items items={[...mine].reverse()} update={update} remove={remove} />
      </section>
      <section>
        <h2 className="mb-4 text-xl font-bold">Claude&apos;s research</h2>
        <div className="mb-6">
          <Command placeholder="Optional focus, e.g. “Nevada rules and sources”" button="Generate research" disabled={busy} onRun={onGenerate} />
        </div>
        <Items items={claudes} update={update} remove={remove} />
      </section>
    </div>
  )
}

function Items({ items, update, remove }: { items: ResearchItem[]; update: (id: string, patch: Partial<ResearchItem>) => void; remove: (id: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  if (!items.length) return <p className="text-base text-quiet">Nothing yet.</p>
  return (
    <ul className="space-y-6">
      {items.map((item) =>
        editing === item.id ? (
          <li key={item.id} className="space-y-2">
            <input className={field} placeholder="Title" value={item.title} onChange={(e) => update(item.id, { title: e.target.value })} />
            <input className={field} placeholder="Link" value={item.url} onChange={(e) => update(item.id, { url: e.target.value })} />
            <textarea className={field} rows={6} value={item.notes} onChange={(e) => update(item.id, { notes: e.target.value })} />
            <button className={secondary} onClick={() => setEditing(null)}>
              Done
            </button>
          </li>
        ) : (
          <li key={item.id} className="group">
            {item.title && <p className="font-semibold">{item.title}</p>}
            {item.url && !/^https?:\/\//.test(item.url) && <p className="truncate font-mono text-sm text-quiet">{item.url}</p>}
            {/^https?:\/\//.test(item.url) && (
              <a href={item.url} target="_blank" rel="noreferrer" className="block truncate text-base text-sky-ink underline underline-offset-2">
                {item.url}
              </a>
            )}
            <p className="mt-1.5 whitespace-pre-wrap text-base leading-relaxed text-soft">{item.notes}</p>
            <div className="mt-2 flex gap-4 text-sm font-semibold text-quiet">
              <button className="hover:text-ink" onClick={() => setEditing(item.id)}>
                Edit
              </button>
              <button className="hover:text-coral-ink" onClick={() => window.confirm('Remove this research?') && remove(item.id)}>
                Remove
              </button>
            </div>
          </li>
        ),
      )}
    </ul>
  )
}

function Details({ article, published, setField, renameTo, busy, onGenerateMeta }: { article: Snapshot; published: boolean; setField: (key: string, value: string | string[]) => void; renameTo: (slug: string) => void; busy: string | null; onGenerateMeta: () => void }) {
  const meta = text(article.fields.metaDescription)
  const [slugDraft, setSlugDraft] = useState(article.slug)
  useEffect(() => setSlugDraft(article.slug), [article.slug])
  const row = (name: string, help: ReactNode, children: ReactNode, hint?: string) => (
    <div>
      <span className="flex justify-between gap-3 text-base font-semibold">
        {name}
        {hint && <span className="shrink-0 font-normal text-quiet">{hint}</span>}
      </span>
      <p className="mt-1 mb-2.5 text-sm leading-relaxed text-soft">{help}</p>
      {children}
    </div>
  )
  return (
    <details className="rounded-2xl bg-tint p-5">
      <summary className="cursor-pointer text-base font-semibold">
        Search and sharing details
        <span className="ml-2 font-normal text-quiet">how the article looks in Google, AI assistants, and shared links</span>
      </summary>
      <div className="mt-6 grid gap-x-6 gap-y-8 md:grid-cols-2">
        {row(
          'Search result description',
          'The short summary Google shows under the title in search results. AI assistants and link previews (texts, social posts) quote it too. Readers on the blog never see it.',
          <div className="flex items-start gap-3">
            <textarea rows={3} className={`${field} field-sizing-content resize-none`} value={meta} onChange={(e) => setField('metaDescription', e.target.value)} />
            <button className={secondary} disabled={!!busy} onClick={onGenerateMeta}>
              {busy === 'meta' ? 'Generating…' : meta ? 'Regenerate' : 'Generate'}
            </button>
          </div>,
          `${meta.length} / about 150 characters`,
        )}
        {row(
          'Topics',
          'Not shown to readers. Tells search engines what the article is about. Three to five short topics, separated by commas.',
          <input className={field} placeholder="hosting, monthly rent, pricing" value={text(article.fields.tags)} onChange={(e) => setField('tags', e.target.value.split(',').map((t) => t.trim()).filter(Boolean))} />,
        )}
        {row(
          'Cover image',
          <>
            The picture at the top of the article, on its card on the blog page, and in shared links. Use a wide image (16:9). For a picture saved in the app, put the file in <code className="font-mono">app/public/images/blog/</code> and type <code className="font-mono">/images/blog/</code> plus its file name. A full web link to an image also works.
          </>,
          <input className={field} placeholder="/images/blog/file-name.webp" value={text(article.fields.imageUrl)} onChange={(e) => setField('imageUrl', e.target.value)} />,
        )}
        {row(
          'Cover image description',
          'A sentence describing the picture for people who use screen readers, and for search engines. Not shown on the page. If left blank, the title is used.',
          <input className={field} placeholder="A bright living room with a sofa and plants" value={text(article.fields.imageAlt)} onChange={(e) => setField('imageAlt', e.target.value)} />,
        )}
        {row(
          'Web address',
          <>
            The end of the article&apos;s link: <span className="font-semibold text-ink">itsfurnished.com/blog/{slugDraft || '…'}</span>. Lowercase words joined by hyphens.{' '}
            {published ? 'It can’t change now that the article is published, so links people saved keep working.' : 'It locks once the article is published, so links people saved keep working.'}
          </>,
          <input className={field} disabled={published} value={slugDraft} onChange={(e) => setSlugDraft(e.target.value)} onBlur={() => slugDraft !== article.slug && renameTo(slugDraft)} />,
        )}
      </div>
      {!published && article.slug.startsWith('untitled-') && text(article.fields.title) && (
        <button className={`${secondary} mt-4`} onClick={() => renameTo(text(article.fields.title))}>
          Make the web address from the title
        </button>
      )}
    </details>
  )
}

/** Formatted text typed into directly (the article, the outline); every edit saves back as markdown. */
/** Quotes and smart punctuation compare equal, one character for one, so offsets still line up. */
const normalize = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0/g, ' ')

/** The DOM range of a quote inside the editor, across bold and link boundaries. */
function findRange(root: HTMLElement, quote: string): Range | null {
  const nodes: { node: Text; start: number }[] = []
  let full = ''
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    nodes.push({ node, start: full.length })
    full += node.data
  }
  const at = normalize(full).indexOf(normalize(quote))
  if (at === -1) return null
  const locate = (offset: number) => {
    const hit = nodes.findLast((entry) => entry.start <= offset) ?? nodes[0]
    return { node: hit.node, offset: Math.min(offset - hit.start, hit.node.data.length) }
  }
  const start = locate(at)
  const end = locate(at + quote.length)
  const range = document.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  return range
}

function Body({ markdown, placeholder, onChange, onSelect, highlights, active, onFound }: {
  markdown: string
  placeholder: string
  onChange: (markdown: string) => void
  onSelect?: (text: string) => void
  /** Text to highlight without changing it (proofreading). */
  highlights?: string[]
  active?: number | null
  onFound?: (found: boolean[]) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const ranges = useRef<(Range | null)[]>([])

  /** Paints the highlights over the text; the DOM itself is never touched. */
  const paint = () => {
    const root = ref.current
    if (!root || typeof CSS === 'undefined' || !('highlights' in CSS)) return
    ranges.current = (highlights ?? []).map((quote) => findRange(root, quote))
    const live = ranges.current.filter((range): range is Range => !!range)
    CSS.highlights.set('proofread', new Highlight(...live))
    const current = active != null ? ranges.current[active] : null
    CSS.highlights.set('proofread-active', current ? new Highlight(current) : new Highlight())
    onFound?.(ranges.current.map(Boolean))
  }
  useEffect(() => {
    paint()
    return () => {
      if (typeof CSS !== 'undefined' && 'highlights' in CSS) {
        CSS.highlights.delete('proofread')
        CSS.highlights.delete('proofread-active')
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlights, active])
  useEffect(() => {
    const range = active != null ? ranges.current[active] : null
    if (!range) return
    const rect = range.getBoundingClientRect()
    window.scrollTo({ top: window.scrollY + rect.top - window.innerHeight / 3, behavior: 'smooth' })
  }, [active])
  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p')
    if (ref.current) ref.current.innerHTML = markdownToHtml(markdown)
    // Rendered once per version; later edits live in the DOM until Claude rewrites it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changed = () => {
    if (!ref.current) return
    onChange(htmlToMarkdown(ref.current))
    // Fixing an issue removes its quote from the text, so its highlight goes away as you type.
    if (highlights?.length) paint()
  }
  /** Reports the selected text (or '' after a plain click), so the side panel can rewrite just that part. */
  const selected = () => {
    const selection = window.getSelection()
    if (!onSelect || !selection || !ref.current?.contains(selection.anchorNode)) return
    onSelect(selection.isCollapsed ? '' : selection.toString().trim())
  }
  const command = (name: string, value?: string) => {
    ref.current?.focus()
    document.execCommand(name, false, value)
    changed()
  }
  const link = () => {
    const href = window.prompt('Link URL')
    if (href) command('createLink', href)
  }
  const tools: [string, () => void][] = [
    ['H2', () => command('formatBlock', 'h2')],
    ['H3', () => command('formatBlock', 'h3')],
    ['Text', () => command('formatBlock', 'p')],
    ['Bold', () => command('bold')],
    ['Link', link],
    ['• List', () => command('insertUnorderedList')],
    ['1. List', () => command('insertOrderedList')],
    ['Quote', () => command('formatBlock', 'blockquote')],
  ]

  return (
    <>
      <div className="sticky top-2 z-10 mb-6 flex flex-wrap gap-1 rounded-xl bg-white/95 p-1 shadow-lg ring-2 ring-line backdrop-blur">
        {tools.map(([name, run]) => (
          <button key={name} onMouseDown={(e) => e.preventDefault()} onClick={run} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-soft hover:bg-tint hover:text-ink">
            {name}
          </button>
        ))}
      </div>
      <div
        ref={ref}
        className="article-body"
        data-placeholder={placeholder}
        contentEditable
        suppressContentEditableWarning
        onInput={changed}
        onMouseUp={selected}
        onKeyUp={(e) => e.shiftKey && selected()}
        onPaste={(e) => {
          // Pasted text arrives plain so outside styles never leak into the article.
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }}
      />
    </>
  )
}
