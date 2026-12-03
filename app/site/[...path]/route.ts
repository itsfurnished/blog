import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { APP_DIR } from '@/lib/articles'

const PUBLIC = join(APP_DIR, 'public')
const TYPES: Record<string, string> = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.avif': 'image/avif' }

/** Serves the app's public images so site-relative covers show here too. */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const file = normalize(join(PUBLIC, ...(await params).path))
  if (!file.startsWith(PUBLIC) || !TYPES[extname(file)]) return new Response('Not found', { status: 404 })
  try {
    return new Response(await readFile(file), { headers: { 'content-type': TYPES[extname(file)] } })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
