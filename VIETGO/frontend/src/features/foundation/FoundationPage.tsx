import { ArrowRight, Blocks, Check, CodeXml, Route, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { Portal } from '@/app/access'

const portals: Record<Portal, { title: string; description: string }> = {
  public: { title: 'Một nền tảng. Sẵn sàng kết nối.', description: 'Nền móng kỹ thuật cho trải nghiệm vận chuyển đa hãng VietGo — được tổ chức rõ ràng để phát triển từng bước.' },
  shop: { title: 'Nền tảng Shop Portal', description: 'Đã thiết lập điểm vào cho người gửi hàng. Màn hình báo giá, vận đơn, tracking và COD sẽ được triển khai trong Milestone 03.' },
  admin: { title: 'Nền tảng Admin / CSKH', description: 'Điểm vào chung cho quản trị và hỗ trợ khách hàng. Cấu hình quyền giữ USER / ADMIN; chức năng quản trị được triển khai trong Milestone 04.' },
}

const foundations = [
  { Icon: CodeXml, title: 'React + TypeScript', description: 'Vite · Kiểu dữ liệu nghiêm ngặt' },
  { Icon: Route, title: 'Routing theo khu vực', description: 'Public · Shop · Admin / CSKH' },
  { Icon: ShieldCheck, title: 'Ranh giới tích hợp rõ ràng', description: 'Không token · Không API carrier' },
]

export function FoundationPage({ portal = 'public' }: { portal?: Portal }) {
  const content = portals[portal]
  return (
    <>
      <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-brand-dark"><span className="size-2 rounded-full bg-brand" />PROJECT FOUNDATION · M01</div>
      <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
        <section>
          <p className="mb-4 text-sm font-semibold text-muted-foreground">VIETGO / {portal.toUpperCase()}</p>
          <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight md:text-5xl">{content.title}</h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-muted-foreground">{content.description}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild><Link to={portal === 'shop' ? '/' : '/app'}>{portal === 'shop' ? 'Về Public' : 'Mở nền tảng Shop'}<ArrowRight size={16} aria-hidden="true" /></Link></Button>
            <Button variant="outline" asChild><Link to="/admin">Admin / CSKH</Link></Button>
          </div>
          <p className="mt-5 text-xs leading-6 text-muted-foreground">Trang kiểm tra kỹ thuật. Các portal đang công khai để nghiệm thu routing; chưa áp dụng bảo mật.</p>
        </section>
        <section aria-label="Các thành phần nền tảng" className="rounded-2xl border border-border bg-surface p-7 shadow-sm">
          <div className="mb-7 flex items-center justify-between border-b border-border pb-5"><span className="font-semibold">Cấu trúc đã sẵn sàng</span><Blocks className="text-brand-dark" size={22} aria-hidden="true" /></div>
          {foundations.map(({ Icon, title, description }) => (
            <div key={title} className="mb-6 flex gap-4 last:mb-0">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"><Icon size={19} aria-hidden="true" /></div>
              <div><h2 className="text-sm font-semibold">{title}</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p></div>
              <Check size={16} className="ml-auto shrink-0 text-brand-dark" aria-hidden="true" />
            </div>
          ))}
        </section>
      </div>
      <section className="mt-16 grid gap-5 border-t border-border pt-8 sm:grid-cols-3" aria-label="Định hướng dự án">
        {[['01', 'Nhận diện nhất quán', 'Tiffany Blue · Be Vietnam Pro · Tokens dùng chung'], ['02', 'Kiến trúc theo feature', 'Tách UI, cấu hình ứng dụng và biên tích hợp'], ['03', 'Phát triển có kiểm chứng', 'Lint · Typecheck · Test · Production build']].map(([number, title, text]) => <div key={number}><p className="mb-3 text-xs font-semibold text-brand-dark">{number}</p><h2 className="text-sm font-semibold">{title}</h2><p className="mt-2 text-xs leading-6 text-muted-foreground">{text}</p></div>)}
      </section>
    </>
  )
}
