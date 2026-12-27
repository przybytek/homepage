'use client'

import { useEffect } from 'react'

// Counts one visit per browser tab session: moving between pages doesn't
// count again. Sends no cookie or identifier; the server keeps only counts.
const HIT_URL = '/api/hit'
const SESSION_FLAG = 'visit-counted'
const PRODUCTION_HOSTS = ['przybytek.com', 'www.przybytek.com']
// CloudFront signs the request to the Lambda (origin access control), and for
// a POST the signature needs the body's SHA-256: this is the empty body's.
const EMPTY_BODY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

export default function VisitBeacon() {
  useEffect(() => {
    // Local dev and previews don't count.
    if (!PRODUCTION_HOSTS.includes(window.location.hostname)) return
    try {
      if (sessionStorage.getItem(SESSION_FLAG)) return
      sessionStorage.setItem(SESSION_FLAG, '1')
    } catch {
      // Storage blocked: count anyway; at worst a page change counts twice.
    }
    fetch(HIT_URL, {
      method: 'POST',
      headers: { 'x-amz-content-sha256': EMPTY_BODY_SHA256 },
      keepalive: true,
    }).catch(() => {})
  }, [])

  return null
}
