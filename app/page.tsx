import Link from 'next/link'
import { newArticle, recordHandEdits } from './actions'
import { listArticles, type ArticleSummary } from '@/lib/articles'
import { imageSrc } from '@/lib/image'

const formatDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

const PILL = 'rounded-full px-2.5 py-0.5 text-sm font-medium'

/** Where the final article stands: approved, waiting, or not written yet. */
function Status({ article }: { article: ArticleSummary }) {
  if (article.approvedAt) return <span className={`${PILL} bg-mint-tint text-mint-ink`}>✓ Approved {formatDate(article.approvedAt.slice(0, 10))}</span>
  if (article.words > 0) return <span className={`${PILL} bg-coral-tint text-coral-ink`}>Needs approval</span>
  return <span className={`${PILL} bg-tint-deep text-soft`}>{article.outlineApproved ? 'Outline approved' : 'Not written'}</span>
}

function Rows({ articles }: { articles: ArticleSummary[] }) {
  return (
    <ul className="space-y-2">
      {articles.map((article) => (
        <li key={article.slug}>
          <Link href={`/a/${article.slug}`} className="flex items-center gap-5 rounded-2xl p-2 hover:bg-tint">
            <div className="aspect-video w-40 shrink-0 overflow-hidden rounded-xl bg-tint-deep">
              {article.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageSrc(article.imageUrl)} alt="" className="size-full object-cover" />
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{article.title || 'Untitled'}</p>
              <p className="mt-1 text-base text-quiet">
                {formatDate(article.date)} · {article.words.toLocaleString()} words · {article.sources} {article.sources === 1 ? 'source' : 'sources'} · edited{' '}
                {formatDate(article.editedAt.slice(0, 10))}
              </p>
              <p className="mt-2 flex items-center gap-2">
                <Status article={article} />
                {article.featured && <span className={`${PILL} bg-sky-tint text-sky-ink`}>Featured</span>}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default async function Home() {
  // Leaving an article lands here, so its last hand edits are learned from right away.
  await recordHandEdits()
  const { drafts, published } = await listArticles()
  const all = [...drafts, ...published]
  const approved = all.filter((article) => article.approvedAt).length
  return (
    <>
      <div className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Articles</h1>
          <p className="mt-1 text-base text-quiet">
            {approved} of {all.length} approved · {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'} · {published.length} on the blog
          </p>
        </div>
        <form action={newArticle}>
          <button className="rounded-xl bg-action px-5 py-2.5 font-semibold text-white hover:bg-action-deep">New article</button>
        </form>
      </div>
      {drafts.length > 0 && (
        <section className="mb-12">
          <h2 className="mb-3 text-xl font-bold">Drafts</h2>
          <Rows articles={drafts} />
        </section>
      )}
      <section>
        <h2 className="mb-1 text-xl font-bold">On the blog</h2>
        <p className="mb-4 text-base text-quiet">In the order the blog page shows them.</p>
        <Rows articles={published} />
      </section>
    </>
  )
}
