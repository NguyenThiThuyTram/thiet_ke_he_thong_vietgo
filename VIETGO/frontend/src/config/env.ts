export function readEnvironment(values: { VITE_API_BASE_URL?: string; VITE_GHN_SANDBOX_BOOKING_ENABLED?: string }) {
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
  return {
    apiBaseUrl: url.toString().replace(/\/$/, ''),
    ghnSandboxBookingEnabled: values.VITE_GHN_SANDBOX_BOOKING_ENABLED === 'true',
  } as const
}

export const env = readEnvironment({
  VITE_API_BASE_URL: import.meta.env.VITE_USE_SAME_ORIGIN_API === 'true'
    ? window.location.origin + '/api/v1' : import.meta.env.VITE_API_BASE_URL,
  VITE_GHN_SANDBOX_BOOKING_ENABLED: import.meta.env.VITE_GHN_SANDBOX_BOOKING_ENABLED,
})
