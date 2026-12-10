import type { ReactNode } from 'react'

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-4"><div>{eyebrow && <div className="mb-2">{eyebrow}</div>}<h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>{description && <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>}</div>{action}</div>
}

export function Breadcrumb({ section, current }: { section: string; current: string }) {
  return <nav aria-label="Đường dẫn" className="min-w-0"><p className="hidden text-xs text-muted-foreground sm:block">{section} <span aria-hidden="true">/</span></p><p aria-current="page" className="truncate text-sm font-semibold">{current}</p></nav>
}
