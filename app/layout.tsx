import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import Link from 'next/link'
import './globals.css'

export const metadata: Metadata = { title: 'Blog Studio' }
export const dynamic = 'force-dynamic'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <nav className="mx-auto flex max-w-[100rem] items-center px-6 lg:px-10 pt-7 pb-10">
          <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <svg viewBox="0 0 24 24" aria-hidden className="size-7">
              <path d="M5 19l1-4L16 5l3 3L9 18z" fill="var(--color-coral)" />
              <path d="M4 21h16" stroke="var(--color-action)" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            Blog Studio
          </Link>
          <Link href="/taste" className="ml-auto text-base font-semibold text-soft hover:text-ink">
            What it has learned
          </Link>
        </nav>
        <main className="mx-auto max-w-[100rem] px-6 pb-24 lg:px-10">{children}</main>
      </body>
    </html>
  )
}
