import Link from 'next/link'
import { approved, readLessons, tasteStats } from '@/lib/taste'
import { TasteEditor } from '@/components/taste-editor'

export default function TastePage() {
  const examples = approved().map((article) => ({ slug: article.slug, title: String(article.fields.title ?? article.slug) }))
  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">What Blog Studio has learned</h1>
        <p className="mt-3 text-lg text-soft">
          Everything Claude writes gets these lessons, and they win over the rules in WRITING.md. They come from your edits to what Claude wrote and the changes you ask
          for. They update when you approve an outline or article, and on their own as edits pile up. Edit or delete any of them here.
        </p>
      </div>
      <TasteEditor initialLessons={readLessons()} stats={tasteStats()} />
      <section>
        <h2 className="text-xl font-semibold">Examples Claude writes toward</h2>
        <p className="mt-2 text-base text-soft">Approved articles. Claude gets the two newest when it writes an outline or article.</p>
        {examples.length ? (
          <ul className="mt-4 space-y-2">
            {examples.map((example) => (
              <li key={example.slug}>
                <Link href={`/a/${example.slug}`} className="text-base font-semibold text-action hover:underline">
                  {example.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-base text-quiet">None yet. Approve an article you&apos;re happy with on its Article tab.</p>
        )}
      </section>
    </div>
  )
}
