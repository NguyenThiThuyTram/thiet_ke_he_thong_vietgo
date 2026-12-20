import { useSearchParams } from 'react-router-dom'

export function useMonitoring(fields: string[]) {
  const [params, setParams] = useSearchParams()
  const number = Number(params.get('page'))
  const page = Number.isSafeInteger(number) && number > 0 && number <= Math.floor(Number.MAX_SAFE_INTEGER / 100) ? number : 1
  const filters = new URLSearchParams()
  for (const name of fields) {
    const value = params.get(name)?.trim()
    if (value) filters.set(name, value)
  }
  function update(name: string, value: string) {
    const next = new URLSearchParams(filters)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: name === 'q' })
  }
  return { page, filters: filters.toString(), value: (name: string) => params.get(name) ?? '',
    update, clear: () => setParams({}), setPage: (n: number) => update('page', String(n)) }
}
