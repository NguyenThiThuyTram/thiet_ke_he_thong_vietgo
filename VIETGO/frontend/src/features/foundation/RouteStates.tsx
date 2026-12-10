import { Link } from 'react-router-dom'

export function RouteError() {
  return <main className="p-8"><h1 className="text-2xl font-bold">Không thể mở trang</h1><p className="my-4">Vui lòng tải lại ứng dụng.</p><a href="/">Về trang nền tảng</a></main>
}

export function NotFoundPage() {
  return <section><h1 className="text-3xl font-bold">Không tìm thấy trang</h1><p className="my-4 text-muted-foreground">Đường dẫn này chưa được thiết lập.</p><Link to="/" className="text-brand-dark underline">Về trang nền tảng</Link></section>
}
