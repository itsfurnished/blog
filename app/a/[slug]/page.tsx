import { notFound } from 'next/navigation'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ARTICLES_DIR, historyCount, readArticle } from '@/lib/articles'
import { Editor } from '@/components/editor'
import { recordHandEdits } from '@/app/actions'

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9-]+$/.test(slug) || !existsSync(join(ARTICLES_DIR, slug))) notFound()
  // Hand edits made since the last visit are learned from even if Claude never rewrites that field.
  await recordHandEdits(slug)
  return <Editor initial={{ ...readArticle(slug), undoable: historyCount(slug), outlineUndoable: historyCount(slug, 'outline') }} />
}
