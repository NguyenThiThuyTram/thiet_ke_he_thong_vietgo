import { Link } from 'react-router-dom'

/** Original supplied asset: do not recolor or distort without brand approval. */
export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return <Link to="/" aria-label={compact ? 'VietGo — trang chủ' : undefined} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-surface">
    <img src="/brand/vietgo-logo.png" alt="" className={compact ? 'h-12 w-12 object-contain' : 'h-16 w-16 object-contain'} />
    {!compact && <span className="text-lg font-bold tracking-tight text-foreground">VietGo<span className="block text-[10px] font-medium tracking-normal text-muted-foreground">Kết nối vận chuyển</span></span>}
  </Link>
}
