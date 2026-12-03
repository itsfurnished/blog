import type { NextConfig } from 'next'

const config: NextConfig = {
  // Pins the project root so a lockfile higher up is not mistaken for it.
  turbopack: { root: __dirname },
  // The floating Next.js badge covers the page corner; errors still show.
  devIndicators: false,
}

export default config
