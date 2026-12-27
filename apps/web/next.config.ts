import type { NextConfig } from 'next'

// Static export: `next build` writes plain HTML/CSS/JS to `out/`, which is
// served from S3 through CloudFront. No server runs the site.
const nextConfig: NextConfig = {
  output: 'export',
  images: {
    // The image optimizer needs a server; there is none.
    unoptimized: true,
  },
}

export default nextConfig
