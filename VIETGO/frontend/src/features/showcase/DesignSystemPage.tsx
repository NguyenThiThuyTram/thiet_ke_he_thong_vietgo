import { useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { AddressDisplay, BookingStatusBadge, CarrierBadge, CarrierComparisonCard, CarrierLogo, CODInformationCard, ComplaintStatusBadge, PackageInformationCard, ShipmentStatusBadge, ShipmentSummaryCard, ShippingFeeBreakdown, TrackingTimeline } from '@/components/domain'
import { Alert, Avatar, Badge, Button, Card, Checkbox, Combobox, ConfirmationDialog, DataTable, Dialog, Drawer, DropdownMenu, EmptyState, ErrorState, FilterControls, IconButton, Input, Label, Pagination, Popover, RadioGroup, SearchInput, Select, Separator, Skeleton, Spinner, StatCard, Switch, TableToolbar, Tabs, Textarea, Toast, Tooltip } from '@/components/ui'
import { IntegrationDemo } from '@/features/integration-demo/IntegrationDemo'

const colors = [
  ['Primary', '#0ABAB5', 'bg-brand'], ['Primary hover', '#07817E', 'bg-brand-hover'], ['Primary dark', '#066B68', 'bg-brand-dark'],
  ['Primary light', '#E0F7F6', 'bg-brand-light'], ['Deep Navy', '#0F172A', 'bg-secondary'], ['Brand Black', '#1C1C1C', 'bg-brand-black'],
  ['Background', '#F8FAFC', 'bg-background'], ['Surface', '#FFFFFF', 'bg-surface'], ['Border', '#E2E8F0', 'bg-border'],
  ['Muted Text', '#64748B', 'bg-muted-foreground'], ['Success', '#16A34A', 'bg-success'], ['Warning', '#D97706', 'bg-warning'],
  ['Error', '#DC2626', 'bg-destructive'], ['Information', '#2563EB', 'bg-information'],
]
function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="space-y-5 border-t border-border pt-8"><div><h2 className="text-xl font-bold">{title}</h2>{description && <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>}</div>{children}</section>
}
const trigger = 'inline-flex cursor-pointer items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-accent'

export function DesignSystemPage() {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [toast, setToast] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [radio, setRadio] = useState('shop')
  const [page, setPage] = useState(1)

  return <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
    <header><p className="text-sm font-semibold text-primary">VIETGO · THƯ VIỆN GIAO DIỆN</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Design System</h1><p className="mt-3 max-w-3xl leading-7 text-muted-foreground">Bộ thành phần dùng chung cho giao diện VietGo. Nội dung trên trang chỉ là dữ liệu minh họa, chưa kết nối dịch vụ hoặc nghiệp vụ thực tế.</p></header>

    <IntegrationDemo />

    <Section title="Nhận diện & màu sắc" description="Các token được dùng chung trong giao diện. Màu primary dark dành cho nút có chữ trắng.">
      <Card><BrandLogo /><p className="mt-3 text-sm text-muted-foreground">Nhận diện thương hiệu VietGo</p></Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{colors.map(([name, hex, bg]) => <div key={name} className="overflow-hidden rounded-xl border border-border bg-surface"><div aria-hidden="true" className={`h-16 ${bg}`} /><div className="p-3"><p className="text-sm font-semibold">{name}</p><p className="mt-1 text-xs text-muted-foreground">{hex}</p></div></div>)}</div>
    </Section>

    <Section title="Kiểu chữ & khoảng cách" description="Be Vietnam Pro · hệ thống khoảng cách theo thang Tailwind.">
      <div className="grid gap-4 md:grid-cols-2"><Card className="space-y-3"><p className="text-3xl font-bold">Tiêu đề lớn</p><p className="text-xl font-semibold">Tiêu đề khu vực</p><p className="text-base">Vận chuyển thuận tiện, quản lý rõ ràng.</p><p className="text-sm text-muted-foreground">Nội dung phụ và chú thích.</p></Card><Card><p className="mb-4 font-semibold">Spacing</p><div className="space-y-3">{[4, 8, 16, 24, 32].map((size) => <div key={size} className="flex items-center gap-3 text-sm"><span className="w-12 text-muted-foreground">{size}px</span><span className="h-3 rounded bg-brand-dark" style={{ width: size * 3 }} /></div>)}</div></Card></div>
    </Section>

    <Section title="Nút & trạng thái" description="Các nút có trạng thái focus, vô hiệu hóa và đang tải.">
      <div className="flex flex-wrap items-center gap-3"><Button>Chính</Button><Button variant="secondary">Phụ</Button><Button variant="outline">Viền</Button><Button variant="ghost">Tối giản</Button><Button variant="destructive">Xóa</Button><Button disabled>Vô hiệu</Button><Button loading>Đang xử lý</Button><IconButton label="Làm mới ví dụ" variant="outline"><RefreshCw size={16} aria-hidden="true" /></IconButton></div>
      <div className="flex flex-wrap items-center gap-2"><Badge>Thông thường</Badge><Badge tone="success">Thành công</Badge><Badge tone="warning">Cần chú ý</Badge><Badge tone="error">Lỗi</Badge><Badge tone="info">Thông tin</Badge><Avatar name="Người dùng Demo" /></div>
    </Section>

    <Section title="Điều khiển biểu mẫu" description="Mỗi trường đều có nhãn và hỗ trợ thao tác bằng bàn phím.">
      <div className="grid gap-5 rounded-xl border border-border bg-surface p-5 md:grid-cols-2">
        <div><Label htmlFor="example-input">Tên gợi nhớ</Label><Input id="example-input" placeholder="Nhập tên" /></div>
        <div><Label htmlFor="example-select">Loại dịch vụ</Label><Select id="example-select" defaultValue="standard"><option value="standard">Tiêu chuẩn</option><option value="other">Khác</option></Select></div>
        <div><Label htmlFor="example-combo">Tỉnh / thành phố</Label><Combobox id="example-combo" options={['Hà Nội', 'Đà Nẵng', 'TP. Hồ Chí Minh']} placeholder="Chọn hoặc nhập" /></div>
        <div><Label htmlFor="example-error">Trường có lỗi</Label><Input id="example-error" aria-invalid="true" aria-describedby="example-error-message" placeholder="Cần bổ sung" /><p id="example-error-message" className="mt-1 text-xs text-destructive">Vui lòng nhập thông tin.</p></div>
        <div className="md:col-span-2"><Label htmlFor="example-textarea">Ghi chú</Label><Textarea id="example-textarea" placeholder="Nhập ghi chú minh họa" /></div>
        <label className="flex items-center gap-2 text-sm"><Checkbox /> Đồng ý với lựa chọn minh họa</label>
        <div className="flex items-center gap-3 text-sm"><Switch checked={enabled} onCheckedChange={setEnabled} label="Bật thông báo minh họa" /><span>Thông báo minh họa: {enabled ? 'Bật' : 'Tắt'}</span></div>
        <RadioGroup legend="Kiểu tài khoản minh họa" name="showcase-role" value={radio} onChange={setRadio} options={[{ value: 'shop', label: 'Shop' }, { value: 'admin', label: 'Admin' }]} />
      </div>
    </Section>

    <Section title="Card, bảng & điều hướng dữ liệu" description="Bảng có vùng cuộn riêng trên màn hình nhỏ.">
      <div className="grid gap-4 sm:grid-cols-2"><StatCard label="Vận đơn minh họa" value="12" description="Dữ liệu demo" /><Card><h3 className="font-semibold">Card nội dung</h3><p className="mt-2 text-sm text-muted-foreground">Khung chứa thông tin và thao tác liên quan.</p></Card></div>
      <TableToolbar><SearchInput label="Tìm trong bảng minh họa" placeholder="Tìm mã vận đơn" /><FilterControls><Label htmlFor="example-filter" className="sr-only">Lọc bảng minh họa</Label><Select id="example-filter" defaultValue="all"><option value="all">Tất cả trạng thái</option><option value="delivery">Đang giao</option></Select></FilterControls></TableToolbar>
      <DataTable caption="Bảng vận đơn minh họa" headers={['Mã vận đơn', 'Hãng', 'Trạng thái']} rows={[[`DEMO-00${page}`, 'Hãng mẫu', <ShipmentStatusBadge status="IN_TRANSIT" />]]} /><Pagination page={page} totalPages={3} onPageChange={setPage} />
      <Tabs items={[{ value: 'overview', label: 'Tổng quan', content: 'Thông tin tổng quan minh họa.' }, { value: 'details', label: 'Chi tiết', content: 'Nội dung chi tiết minh họa.' }]} />
    </Section>

    <Section title="Phản hồi & lớp phủ" description="Mở các ví dụ để kiểm tra tương tác, đóng bằng Escape và điều hướng bàn phím.">
      <div className="grid gap-3 md:grid-cols-2"><Alert title="Thông tin" tone="info">Thông báo mang tính hướng dẫn.</Alert><Alert title="Cần chú ý" tone="warning">Vui lòng kiểm tra lại thông tin.</Alert><Alert title="Thành công" tone="success">Thao tác minh họa đã hoàn tất.</Alert><Alert title="Có lỗi" tone="error">Không thể hoàn tất thao tác minh họa.</Alert></div>
      <div className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => setDialogOpen(true)}>Mở dialog</Button><Button variant="outline" onClick={() => setDrawerOpen(true)}>Mở drawer</Button><Button variant="outline" onClick={() => setConfirmationOpen(true)}>Xác nhận</Button><Button variant="outline" onClick={() => setToast(true)}>Hiện toast</Button><Popover trigger={<span className={trigger}>Popover</span>}><p className="text-sm">Nội dung popover minh họa.</p></Popover><DropdownMenu trigger={<span className={trigger}>Menu</span>}><button type="button" className="rounded p-2 text-left text-sm hover:bg-muted" onClick={() => setToast(true)}>Hiện thông báo</button></DropdownMenu><Tooltip text="Gợi ý có thể xem bằng bàn phím"><span className="rounded border border-border px-3 py-2 text-sm">Gợi ý</span></Tooltip></div>
      {toast && <Toast message="Đây là thông báo minh họa." onDismiss={() => setToast(false)} />}
      <div className="grid gap-4 md:grid-cols-2"><Card><Spinner /><Skeleton className="mt-4 h-4 w-3/4" /><Skeleton className="mt-2 h-4 w-1/2" /></Card><EmptyState title="Chưa có dữ liệu" description="Nội dung sẽ xuất hiện khi có dữ liệu." /><ErrorState description="Đây là trạng thái lỗi minh họa." onRetry={() => setToast(true)} /></div>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title="Dialog minh họa" footer={<Button onClick={() => setDialogOpen(false)}>Đã hiểu</Button>}><p className="text-sm">Nội dung ví dụ trong hộp thoại.</p></Dialog>
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} title="Drawer minh họa"><p className="text-sm">Nội dung ví dụ trong ngăn bên.</p></Drawer>
      <ConfirmationDialog open={confirmationOpen} onOpenChange={setConfirmationOpen} title="Xác nhận thao tác?" description="Đây là một ví dụ, không thay đổi dữ liệu." onConfirm={() => setToast(true)} />
    </Section>

    <Section title="Thành phần nghiệp vụ" description="Chỉ hiển thị dữ liệu qua props; dữ liệu minh họa không đại diện trạng thái vận hành thực tế.">
      <div className="flex flex-wrap items-center gap-3"><CarrierLogo name="Hãng mẫu" /><CarrierBadge name="Hãng mẫu" /><ShipmentStatusBadge status="IN_TRANSIT" /><BookingStatusBadge status="UNKNOWN" /><ComplaintStatusBadge status="IN_REVIEW" /></div>
      <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
        <CarrierComparisonCard carrier="Hãng mẫu" service="Dịch vụ tiêu chuẩn" fee={28000} eta={null} />
        <ShippingFeeBreakdown lines={[{ label: 'Cước vận chuyển', amount: 28000 }, { label: 'Phụ phí', amount: null }]} total={null} />
        <ShipmentSummaryCard reference="DEMO-001" carrier="Hãng mẫu" status="IN_TRANSIT" />
        <CODInformationCard amount={150000} status={null} source={null} updatedAt={null} />
        <AddressDisplay title="Địa chỉ nhận" name="Khách hàng demo" phone="000 000 0000" address="Địa chỉ minh họa, Hà Nội" />
        <PackageInformationCard weight="500 g" dimensions="20 × 15 × 10 cm" items={['Sản phẩm mẫu', 'Phụ kiện mẫu']} />
        <Card><h3 className="mb-4 font-semibold">Lịch sử vận chuyển</h3><TrackingTimeline events={[{ id: '1', title: 'Đang vận chuyển', time: '09:30 · 01/01/2026', source: 'Demo' }, { id: '2', title: 'Đã lấy hàng', time: '08:00 · 01/01/2026', source: 'Demo' }]} /></Card>
      </div>
      <Separator /><p className="text-sm text-muted-foreground">Giả định một kiện hàng mỗi yêu cầu và trạng thái khiếu nại D02 đang chờ nhóm xác nhận chính thức.</p>
    </Section>
  </div>
}
