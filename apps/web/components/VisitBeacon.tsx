'use client'

import { useEffect } from 'react'

// Counts one visit per browser tab session: moving between pages doesn't
// count again. Sends no cookie or identifier; the server keeps only counts.
const HIT_URL = '/api/hit?site=home'
const SESSION_FLAG = 'visit-counted'
const PRODUCTION_HOSTS = ['przybytek.com', 'www.przybytek.com']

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
    // A GET with no body, so CloudFront can sign it without a body hash.
    fetch(HIT_URL, { cache: 'no-store', keepalive: true }).catch(() => {})
  }, [])

  return null
}
