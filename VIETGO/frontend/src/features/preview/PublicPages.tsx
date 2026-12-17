import { ArrowRight, CheckCircle2, ClipboardCheck, Eye, FileText, Lock, PackagePlus, Repeat2, Scale, ShieldCheck, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const heroStats = [
  { value: '6', label: 'khối vận hành', detail: 'báo giá, tạo đơn, tracking, COD, RepeatBox, khiếu nại' },
  { value: '63 / 34', label: 'tỉnh thành', detail: 'hỗ trợ cả địa giới cũ và mới trong một luồng chọn' },
  { value: 'GHN & GHTK', label: 'đa hãng', detail: 'so sánh cước và vận hành tập trung trên một tài khoản' },
]

const workflowSteps = [
  {
    step: '01',
    title: 'Chuẩn bị đơn hàng',
    detail: 'Shop nhập thông tin người gửi, người nhận, kiện hàng hoặc tái sử dụng mẫu định kỳ RepeatBox.',
    icon: FileText,
  },
  {
    step: '02',
    title: 'Lấy cước',
    detail: 'Kiểm tra phí, tuyến đường và so sánh phương án GHN / GHTK trước khi chốt vận chuyển.',
    icon: Scale,
  },
  {
    step: '03',
    title: 'Tạo vận đơn',
    detail: 'Gửi yêu cầu tạo đơn đến hãng phù hợp qua một luồng thao tác an toàn, chống tạo đơn trùng.',
    icon: PackagePlus,
  },
  {
    step: '04',
    title: 'Gửi định kỳ & Bản nháp',
    detail: 'Lên lịch gửi hàng tuần/tháng với RepeatBox, rà soát bản nháp trước khi lấy báo giá mới.',
    icon: Repeat2,
  },
  {
    step: '05',
    title: 'Theo dõi & Khiếu nại',
    detail: 'Cập nhật trạng thái giao hàng tập trung theo chi tiết vận đơn và tạo ticket kèm chứng từ khi cần.',
    icon: Eye,
  },
  {
    step: '06',
    title: 'Đối soát COD',
    detail: 'Theo dõi dữ liệu giao hàng, phí vận chuyển và tiền thu hộ COD minh bạch sau vận hành.',
    icon: Wallet,
  },
]

const comparisons = [
  { item: 'Tạo đơn', fragmented: 'Thao tác trên từng hệ thống', vietgo: 'Một luồng tạo vận đơn thống nhất' },
  { item: 'Lấy cước', fragmented: 'Khó so sánh trước khi gửi', vietgo: 'So sánh GHN & GHTK trong cùng màn hình' },
  { item: 'Tracking', fragmented: 'Tra cứu rời rạc theo từng hãng', vietgo: 'Theo dõi tập trung ngay trong chi tiết đơn' },
  { item: 'Đơn định kỳ', fragmented: 'Nhập lại thông tin thủ công', vietgo: 'Tự sinh bản nháp kỳ gửi với RepeatBox' },
  { item: 'Khiếu nại', fragmented: 'Gửi hỗ trợ phân tán, khó lưu chứng từ', vietgo: 'Tạo ticket và lưu chứng từ gắn với mã vận đơn' },
  { item: 'Dữ liệu COD', fragmented: 'Phân tán theo từng carrier', vietgo: 'Có dữ liệu và trạng thái rõ ràng để kiểm tra' },
  { item: 'Tích hợp kỹ thuật', fragmented: 'Mỗi hãng một chuẩn dữ liệu', vietgo: 'Chuẩn hóa qua API VietGo' },
]

const commitments = [
  {
    icon: ShieldCheck,
    title: 'Dữ liệu trung thực, không suy diễn',
    text: 'Chỉ hiển thị giá, thời gian dự kiến và trạng thái COD khi có phản hồi xác thực từ hãng; không tự điền giá hay trạng thái giả.',
  },
  {
    icon: ClipboardCheck,
    title: 'Chống tạo đơn trùng với bookingKey',
    text: 'Mỗi lần xác nhận đặt đơn gắn một mã định danh duy nhất, giữ an toàn kể cả khi tải lại trang hoặc gặp sự cố mạng.',
  },
  {
    icon: Lock,
    title: 'Bảo mật tài khoản và chứng từ',
    text: 'Phân tách rõ quyền Shop và Quản trị viên; token hãng và chứng từ khiếu nại được bảo vệ tại máy chủ, không lộ ra trình duyệt.',
  },
]

export function LandingPage() {
  return (
    <>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-brand-dark">
            <span className="size-2 rounded-full bg-brand" />
            TÍNH NĂNG VIETGO
          </div>
          <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl xl:text-6xl">
            Một nền tảng cho luồng <span className="text-brand-dark">vận chuyển mỗi ngày</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-muted-foreground">
            VietGo giúp shop tạo vận đơn, lấy cước, theo dõi giao hàng, quản lý COD, gửi định kỳ RepeatBox và xử lý khiếu nại đa hãng trong một nơi.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/dang-nhap">Bắt đầu cùng VietGo <ArrowRight size={16} aria-hidden="true" /></Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/dang-ky">Đăng ký tài khoản</Link>
            </Button>
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-7">
          <div className="mb-5 rounded-2xl border border-border bg-background p-5">
            <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-dark">Trung tâm điều phối</p>
                <h2 className="mt-1 text-lg font-bold">Hành trình vận chuyển VietGo</h2>
              </div>
              <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">Tập trung</span>
            </div>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
              {['So sánh cước', 'Tạo vận đơn', 'Tracking & COD'].map((item, idx) => (
                <div key={item} className="rounded-xl border border-border bg-surface p-3">
                  <p className="text-[11px] font-bold text-brand-dark">0{idx + 1}</p>
                  <p className="mt-1 text-xs font-semibold text-foreground">{item}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {heroStats.map(stat => (
              <div key={stat.label} className="rounded-2xl border border-border bg-background p-4">
                <p className="text-xl font-bold text-brand-dark">{stat.value}</p>
                <p className="mt-1 text-xs font-semibold text-foreground">{stat.label}</p>
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{stat.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto grid max-w-7xl items-start gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:py-20">
          <div className="space-y-5 lg:sticky lg:top-24">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-dark">QUY TRÌNH</p>
            <h2 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              Luồng xử lý từ đơn hàng đến dữ liệu COD
            </h2>
            <p className="text-sm leading-7 text-muted-foreground">
              VietGo sắp xếp các bước vận chuyển theo đúng nhịp làm việc hằng ngày, từ nhận thông tin đơn, so sánh cước, tạo vận đơn đến đối soát dữ liệu sau giao.
            </p>
            <div className="rounded-2xl border border-border bg-background p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <CheckCircle2 size={18} className="shrink-0 text-brand-dark" aria-hidden="true" />
                <span>Liên kết xuyên suốt từ báo giá đến khiếu nại</span>
              </div>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">
                Mọi thao tác theo dõi hành trình, tra cứu COD và tạo ticket hỗ trợ đều gắn trực tiếp với từng mã vận đơn trong Quản lý vận đơn.
              </p>
            </div>
          </div>

          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background shadow-sm">
            {workflowSteps.map(({ step, title, detail, icon: Icon }) => (
              <div key={step} className="flex items-start gap-4 p-5 sm:gap-6 sm:p-6">
                <span className="w-8 shrink-0 pt-0.5 text-lg font-bold text-brand-dark">{step}</span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-foreground">{title}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{detail}</p>
                </div>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-brand-dark">
                  <Icon size={18} aria-hidden="true" />
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
        <div className="mb-10 grid gap-4 md:grid-cols-[0.4fr_1fr] md:items-end">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-dark">SO SÁNH</p>
          <div>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Khác biệt khi gom vận chuyển về một nền tảng
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">
              Bảng dưới tập trung vào thay đổi trong thao tác vận hành, không phóng đại thành cam kết kết quả tuyệt đối.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-foreground text-surface">
                <th className="px-6 py-4 font-semibold">Hạng mục</th>
                <th className="px-6 py-4 font-semibold">Vận hành rời rạc</th>
                <th className="px-6 py-4 font-semibold">Qua VietGo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {comparisons.map(row => (
                <tr key={row.item}>
                  <td className="px-6 py-4 font-semibold text-foreground">{row.item}</td>
                  <td className="px-6 py-4 text-muted-foreground">{row.fragmented}</td>
                  <td className="px-6 py-4 font-medium text-foreground">{row.vietgo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-t border-border bg-surface">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-dark">CAM KẾT CỦA VIETGO</p>
              <h2 className="mt-3 max-w-xl text-3xl font-bold tracking-tight">
                Minh bạch dữ liệu, vận hành ổn định và đồng hành cùng shop
              </h2>
            </div>
            <Button asChild>
              <Link to="/dang-nhap">Bắt đầu cùng VietGo <ArrowRight size={16} aria-hidden="true" /></Link>
            </Button>
          </div>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {commitments.map(({ icon: Icon, title, text }) => (
              <article key={title} className="rounded-2xl border border-border bg-background p-6">
                <div className="mb-5 inline-flex rounded-xl bg-accent p-3 text-accent-foreground">
                  <Icon size={22} aria-hidden="true" />
                </div>
                <h3 className="font-bold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

export function PublicInfo({ type }: { type: 'about' | 'features' | 'login' | 'register' }) {
  const content = {
    about: ['Giới thiệu VietGo', 'VietGo hướng tới một trải nghiệm quản lý vận chuyển đa hãng rõ ràng và thuận tiện cho người gửi hàng.'],
    features: ['Tính năng VietGo', 'So sánh báo giá, quản lý vận đơn, theo dõi vận chuyển, RepeatBox, thông tin COD và khiếu nại trong một không gian.'],
    login: ['Đăng nhập', 'Đăng nhập để quản lý đơn hàng và vận chuyển cùng VietGo.'],
    register: ['Đăng ký', 'Tạo tài khoản để bắt đầu sử dụng VietGo.'],
  }[type]

  return (
    <div className="mx-auto max-w-4xl px-5 py-20 sm:px-8">
      <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-brand-dark">VIETGO</p>
      <h1 className="text-4xl font-bold tracking-tight">{content[0]}</h1>
      <p className="mt-5 max-w-2xl text-base leading-8 text-muted-foreground">{content[1]}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild><Link to="/dang-nhap">Bắt đầu cùng VietGo</Link></Button>
        <Button asChild variant="outline"><Link to="/">Về trang chủ</Link></Button>
      </div>
    </div>
  )
}
