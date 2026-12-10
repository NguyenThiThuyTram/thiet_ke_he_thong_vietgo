import { X } from 'lucide-react'
import { cloneElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/utils/cn'
import { Button } from './button'
import { IconButton } from './primitives'

/** Native modal dialog supplies focus containment, Escape handling and focus restoration. */
export function Dialog({ open, onOpenChange, title, children, footer, side = false }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; children: ReactNode; footer?: ReactNode; side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return <dialog ref={ref} aria-labelledby={titleId} onClose={() => onOpenChange(false)} style={side ? { maxHeight: '100dvh' } : undefined} className={cn('m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-border bg-surface p-0 text-foreground shadow-xl', side && 'ml-auto mr-0 h-dvh w-[min(24rem,90vw)] rounded-none')}>
    <div className="flex items-start justify-between gap-4 border-b border-border p-5"><h2 id={titleId} className="text-lg font-bold">{title}</h2><IconButton label="Đóng" variant="ghost" className="-mr-2 -mt-2 p-2" onClick={() => onOpenChange(false)}><X size={18} aria-hidden="true" /></IconButton></div>
    <div className="p-5">{children}</div>{footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border p-5">{footer}</div>}
  </dialog>
}
export function Drawer(props: Omit<Parameters<typeof Dialog>[0], 'side'>) { return <Dialog {...props} side /> }
export function ConfirmationDialog({ open, onOpenChange, title, description, onConfirm, confirmLabel = 'Xác nhận' }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; onConfirm: () => void; confirmLabel?: string }) {
  return <Dialog open={open} onOpenChange={onOpenChange} title={title} footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Hủy</Button><Button onClick={() => { onConfirm(); onOpenChange(false) }}>{confirmLabel}</Button></>}><p className="text-sm text-muted-foreground">{description}</p></Dialog>
}
/** Details/summary exposes an accessible keyboard-operated disclosure without dependencies. */
export function Popover({ trigger, children, className }: { trigger: ReactNode; children: ReactNode; className?: string }) {
  const details = useRef<HTMLDetailsElement>(null)
  return <details ref={details} className={cn('relative inline-block', className)} onKeyDown={(event) => { if (event.key === 'Escape' && details.current?.open) { details.current.open = false; details.current.querySelector('summary')?.focus() } }}><summary className="cursor-pointer list-none rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">{trigger}</summary><div className="absolute right-0 z-30 mt-2 min-w-48 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg">{children}</div></details>
}
export function DropdownMenu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) { return <Popover trigger={trigger}><div className="grid gap-1">{children}</div></Popover> }
export function Tooltip({ text, children }: { text: string; children: ReactElement<{ 'aria-describedby'?: string; tabIndex?: number }> }) {
  const id = useId()
  const [dismissed, setDismissed] = useState(false)
  const needsTabIndex = typeof children.type === 'string' && !['button', 'a', 'input', 'select', 'textarea'].includes(children.type)
  const describedBy = [children.props['aria-describedby'], id].filter(Boolean).join(' ')
  const trigger = cloneElement(children, { 'aria-describedby': describedBy, ...(needsTabIndex && children.props.tabIndex === undefined ? { tabIndex: 0 } : {}) })
  return <span className="group relative inline-flex" onMouseEnter={() => setDismissed(false)} onFocus={() => setDismissed(false)} onKeyDown={(event) => { if (event.key === 'Escape') setDismissed(true) }}>{trigger}<span id={id} role="tooltip" className={cn('pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-max max-w-56 -translate-x-1/2 rounded bg-secondary px-2 py-1 text-xs text-secondary-foreground', !dismissed && 'group-hover:block group-focus-within:block')}>{text}</span></span>
}
export function Toast({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return <div role="status" aria-live="polite" className="flex items-center gap-4 rounded-lg border border-border bg-surface p-4 text-sm shadow-lg"><span>{message}</span>{onDismiss && <IconButton label="Đóng thông báo" variant="ghost" className="ml-auto p-1" onClick={onDismiss}><X size={16} aria-hidden="true" /></IconButton>}</div>
}
