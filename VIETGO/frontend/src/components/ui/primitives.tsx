import { AlertCircle, CheckCircle2, Info, LoaderCircle, Search, TriangleAlert } from 'lucide-react'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/utils/cn'
import { Button } from './button'

const control = 'w-full rounded-lg border border-input bg-surface px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive'

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cn('mb-1.5 block text-sm font-semibold text-foreground', className)} {...props} />
}
export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(control, className)} {...props} />
}
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'min-h-24 resize-y', className)} {...props} />
}
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(control, className)} {...props} />
}
export function Combobox({ options, ...props }: ComponentProps<'input'> & { options: string[] }) {
  const id = useId()
  return <><Input list={id} {...props} /><datalist id={id}>{options.map((option) => <option key={option} value={option} />)}</datalist></>
}
export function Checkbox({ className, ...props }: ComponentProps<'input'>) {
  return <input type="checkbox" className={cn('size-4 rounded border-input accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50', className)} {...props} />
}
export function RadioGroup({ legend, name, options, value, onChange }: { legend: string; name: string; options: { value: string; label: string; disabled?: boolean }[]; value: string; onChange: (value: string) => void }) {
  return <fieldset><legend className="mb-2 text-sm font-semibold">{legend}</legend><div className="flex flex-wrap gap-4">{options.map((option) => <label key={option.value} className="flex items-center gap-2 text-sm"><input type="radio" name={name} value={option.value} checked={value === option.value} disabled={option.disabled} onChange={() => onChange(option.value)} className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />{option.label}</label>)}</div></fieldset>
}
export function Switch({ checked, onCheckedChange, label, disabled }: { checked: boolean; onCheckedChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onCheckedChange(!checked)} className={cn('relative h-6 w-11 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50', checked ? 'bg-primary' : 'bg-muted-foreground')}><span className={cn('absolute top-1 size-4 rounded-full bg-surface transition-transform', checked ? 'left-1 translate-x-5' : 'left-1')} /></button>
}
export function Badge({ className, tone = 'neutral', ...props }: ComponentProps<'span'> & { tone?: 'neutral' | 'success' | 'warning' | 'error' | 'info' }) {
  const colors = { neutral: 'bg-muted text-foreground', success: 'bg-success-light text-success-foreground', warning: 'bg-warning-light text-warning-foreground', error: 'bg-error-light text-error-foreground', info: 'bg-info-light text-info-foreground' }
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', colors[tone], className)} {...props} />
}
export const StatusBadge = Badge
export function Separator({ className, ...props }: ComponentProps<'hr'>) { return <hr className={cn('border-0 border-t border-border', className)} {...props} /> }
export function Avatar({ name, className }: { name: string; className?: string }) {
  return <span role="img" aria-label={name} className={cn('inline-flex size-10 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground', className)}>{name.trim().split(/\s+/).slice(-2).map((part) => part[0]?.toUpperCase()).join('')}</span>
}
export function Card({ className, ...props }: ComponentProps<'div'>) { return <div className={cn('rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm', className)} {...props} /> }
export function StatCard({ label, value, description, icon }: { label: string; value: ReactNode; description?: string; icon?: ReactNode }) {
  return <Card><div className="flex items-start justify-between gap-3"><div><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p>{description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}</div>{icon && <span aria-hidden="true" className="rounded-lg bg-accent p-2 text-accent-foreground">{icon}</span>}</div></Card>
}
export function Alert({ title, children, tone = 'info' }: { title: string; children?: ReactNode; tone?: 'info' | 'success' | 'warning' | 'error' }) {
  const Icon = { info: Info, success: CheckCircle2, warning: TriangleAlert, error: AlertCircle }[tone]
  const color = { info: 'border-info-foreground bg-info-light text-info-foreground', success: 'border-success-foreground bg-success-light text-success-foreground', warning: 'border-warning-foreground bg-warning-light text-warning-foreground', error: 'border-error-foreground bg-error-light text-error-foreground' }[tone]
  return <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-lg border p-4 text-sm', color)}><Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><div><strong>{title}</strong>{children && <div className="mt-1">{children}</div>}</div></div>
}
export function Spinner({ label = 'Đang tải', className }: { label?: string; className?: string }) { return <span role="status" className={cn('inline-flex items-center gap-2 text-sm', className)}><LoaderCircle className="size-4 animate-spin" aria-hidden="true" /><span>{label}</span></span> }
export function Skeleton({ className, ...props }: ComponentProps<'div'>) { return <div aria-hidden="true" className={cn('animate-pulse rounded bg-muted', className)} {...props} /> }
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) { return <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-10 text-center"><p className="font-semibold">{title}</p>{description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}{action && <div className="mt-4">{action}</div>}</div> }
export function ErrorState({ title = 'Không thể tải dữ liệu', description, onRetry }: { title?: string; description?: string; onRetry?: () => void }) { return <EmptyState title={title} description={description} action={onRetry && <Button variant="outline" onClick={onRetry}>Thử lại</Button>} /> }
export function SearchInput({ label = 'Tìm kiếm', className, ...props }: ComponentProps<'input'> & { label?: string }) {
  return <div className={cn('relative', className)}><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" aria-label={label} className="pl-9" {...props} /></div>
}
export function DataTable({ headers, rows, caption }: { headers: string[]; rows: ReactNode[][]; caption: string }) {
  return <div role="region" aria-label={caption} tabIndex={0} className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-max text-left text-sm"><caption className="sr-only">{caption}</caption><thead className="bg-muted"><tr>{headers.map((header) => <th scope="col" key={header} className="px-4 py-3 font-semibold">{header}</th>)}</tr></thead><tbody className="divide-y divide-border">{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className="px-4 py-3">{cell}</td>)}</tr>)}</tbody></table></div>
}
export function TableToolbar({ children }: { children: ReactNode }) { return <div className="flex flex-wrap items-center gap-3">{children}</div> }
export function FilterControls({ children }: { children: ReactNode }) { return <div className="flex flex-wrap items-center gap-2">{children}</div> }
export function Pagination({ page, totalPages, onPageChange }: { page: number; totalPages: number; onPageChange: (page: number) => void }) {
  return <nav aria-label="Phân trang" className="flex items-center gap-3"><Button variant="outline" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Trước</Button><span className="text-sm">Trang {page} / {totalPages}</span><Button variant="outline" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Sau</Button></nav>
}
export function Tabs({ items, initialValue }: { items: { value: string; label: string; content: ReactNode }[]; initialValue?: string }) {
  const [active, setActive] = useState(initialValue ?? items[0]?.value)
  const id = useId()
  return <div><div role="tablist" aria-label="Nội dung" className="flex gap-1 overflow-x-auto border-b border-border">{items.map((item, index) => <button key={item.value} type="button" role="tab" id={`${id}-tab-${index}`} aria-selected={active === item.value} aria-controls={`${id}-panel-${index}`} tabIndex={active === item.value ? 0 : -1} onClick={() => setActive(item.value)} onKeyDown={(event) => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length; const nextItem = items[next]; if (nextItem) setActive(nextItem.value); document.getElementById(`${id}-tab-${next}`)?.focus() } }} className={cn('shrink-0 border-b-2 px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring', active === item.value ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}>{item.label}</button>)}</div>{items.map((item, index) => <div key={item.value} role="tabpanel" id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`} hidden={active !== item.value} tabIndex={0} className="py-4 focus-visible:outline-2 focus-visible:outline-ring">{item.content}</div>)}</div>
}
export function IconButton({ label, children, ...props }: ComponentProps<typeof Button> & { label: string }) { return <Button aria-label={label} {...props}>{children}</Button> }
