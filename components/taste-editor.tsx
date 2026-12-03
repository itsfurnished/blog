'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { learnNow, saveLessons } from '@/app/actions'

export function TasteEditor({ initialLessons, stats }: { initialLessons: string; stats: { events: number; unlearned: number } }) {
  const router = useRouter()
  const [lessons, setLessons] = useState(initialLessons)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'learning'>('idle')
  const [error, setError] = useState('')
  const dirty = lessons !== initialLessons

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">Lessons</h2>
        <p className="text-sm text-quiet">
          {stats.events} signals logged{stats.unlearned ? `, ${stats.unlearned} not learned yet` : ''}
        </p>
      </div>
      <textarea
        className="field-sizing-content min-h-64 w-full rounded-xl border-2 border-line bg-white px-4 py-3 font-mono text-sm leading-relaxed outline-none focus:border-action"
        placeholder="No lessons yet. Generate, edit, and approve an article, and they appear here."
        value={lessons}
        onChange={(e) => {
          setLessons(e.target.value)
          setState('idle')
        }}
      />
      <div className="flex items-center gap-3">
        <button
          className="rounded-xl bg-action px-4 py-2.5 text-base font-semibold text-white hover:bg-action-deep disabled:opacity-40"
          disabled={!dirty || state === 'saving'}
          onClick={async () => {
            setState('saving')
            await saveLessons(lessons)
            setState('saved')
            router.refresh()
          }}
        >
          {state === 'saving' ? 'Saving…' : 'Save lessons'}
        </button>
        <button
          className="rounded-xl bg-tint-deep px-4 py-2.5 text-base font-semibold text-action hover:bg-tint disabled:opacity-40"
          disabled={!stats.unlearned || dirty || state === 'learning'}
          onClick={async () => {
            setState('learning')
            setError('')
            const result = await learnNow()
            if (result.error) setError(result.error)
            setState('idle')
            location.reload()
          }}
        >
          {state === 'learning' ? 'Learning…' : 'Learn from new signals now'}
        </button>
        {state === 'saved' && <span className="text-sm text-mint-ink">Saved</span>}
      </div>
      {error && <p className="rounded-xl bg-coral-tint px-4 py-3 text-base text-coral-ink">{error}</p>}
    </section>
  )
}
