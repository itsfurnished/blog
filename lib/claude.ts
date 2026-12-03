import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { APP_DIR } from './articles'

type Options = {
  model: 'sonnet' | 'opus'
  /** Web search plus reading the app's code and docs. */
  research?: boolean
  /** Reading the app's code and docs (no web), so product facts are checked at the source. */
  code?: boolean
}

/** The itsFurnished repo's docs (brand voice, product notes), beside the app. */
const DOCS_DIR = join(APP_DIR, '../docs')

/** Runs one headless `claude -p` call on the user's own Claude login and returns its final text. */
export function askClaude(prompt: string, { model, research = false, code = false }: Options): Promise<string> {
  const args = ['-p', '--model', model, '--output-format', 'json', '--no-session-persistence', '--setting-sources', 'project']
  if (research) {
    args.push('--tools', 'WebSearch', 'WebFetch', 'Read', 'Grep', 'Glob', '--allowedTools', 'WebSearch', 'WebFetch', 'Read', 'Grep', 'Glob', '--add-dir', APP_DIR, DOCS_DIR)
  } else if (code) {
    args.push('--tools', 'Read', 'Grep', 'Glob', '--allowedTools', 'Read', 'Grep', 'Glob', '--add-dir', APP_DIR, DOCS_DIR)
  } else {
    args.push('--tools', '')
  }

  // A studio started from inside a Claude Code session must still be allowed to start its own.
  const env = { ...process.env }
  delete env.CLAUDECODE

  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd: process.cwd(), env })
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill(), 15 * 60 * 1000)
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('error', (error) => reject(new Error(`Could not start claude: ${error.message}`)))
    child.on('close', (code) => {
      clearTimeout(timer)
      try {
        const parsed = JSON.parse(out)
        if (parsed.is_error) return reject(new Error(String(parsed.result || 'Claude returned an error.')))
        console.log(`[claude ${model}] $${Number(parsed.total_cost_usd ?? 0).toFixed(3)}`)
        resolve(String(parsed.result ?? '').trim())
      } catch {
        reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 500)}`))
      }
    })
    child.stdin.end(prompt)
  })
}

/** The first JSON value in a reply, fenced or not. */
export function parseJson<T>(text: string): T {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const raw = fenced ? fenced[1] : text
  const start = raw.search(/[[{]/)
  const end = Math.max(raw.lastIndexOf(']'), raw.lastIndexOf('}'))
  return JSON.parse(raw.slice(start, end + 1))
}
