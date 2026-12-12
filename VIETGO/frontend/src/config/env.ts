export type ApiMode = 'mock' | 'api'

// D08 is still being finalized; configuration names are provisional.
export function readEnvironment(values: { VITE_API_MODE?: string; VITE_API_BASE_URL?: string }) {
  const apiMode = values.VITE_API_MODE ?? 'mock'
  if (apiMode !== 'mock' && apiMode !== 'api') {
    throw new Error('VITE_API_MODE must be "mock" or "api".')
  }

  const apiBaseUrl = values.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1'
  let url: URL
  try {
    url = new URL(apiBaseUrl)
  } catch {
    throw new Error('VITE_API_BASE_URL must be an absolute HTTP(S) URL.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('VITE_API_BASE_URL must be an HTTP(S) URL without credentials, query, or fragment.')
  }
  return { apiMode, apiBaseUrl: url.toString().replace(/\/$/, '') } as const
}

export const env = { ...readEnvironment({
  VITE_API_MODE: import.meta.env.VITE_API_MODE,
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
}), carrierDemo: import.meta.env.VITE_CARRIER_DEMO === '1' }
