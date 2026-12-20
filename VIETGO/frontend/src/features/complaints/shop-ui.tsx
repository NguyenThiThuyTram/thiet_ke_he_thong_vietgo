import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export function ShopScreen({ children }: { children: ReactNode }) {
  const screen = useRef<HTMLDivElement>(null)
  useEffect(() => {
    screen.current?.focus({ preventScroll: true })
    screen.current?.scrollIntoView?.({ block: 'start' })
  }, [])
  return <div ref={screen} tabIndex={-1} role="group" aria-label="Khiếu nại" className="min-w-0 scroll-mt-24 space-y-5 outline-none">{children}</div>
}

export function BackToComplaints({ cancel = false }: { cancel?: boolean }) {
  const [params] = useSearchParams()
  const search = new URLSearchParams(params)
  search.delete('shipmentId')
  return <Link to={{ pathname: '/app/khieu-nai', search: search.toString() }}
    className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-semibold text-brand-dark hover:underline focus-visible:outline-2 focus-visible:outline-ring">
    {cancel ? 'Hủy' : <><ArrowLeft size={17} aria-hidden="true" />Quay lại khiếu nại</>}
  </Link>
}
