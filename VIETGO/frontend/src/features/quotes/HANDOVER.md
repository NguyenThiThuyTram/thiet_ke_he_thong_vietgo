# Frontend Quotes — UC-01

Bàn giao đầy đủ, truy vết D01–D08, kết quả và blocker tại `../../../../backend/src/modules/quotes/HANDOVER.md` (tính từ thư mục feature).

Chạy trong `VIETGO/frontend`:

```powershell
npm.cmd ci
npm.cmd test -- src/features/quotes
npm.cmd exec eslint -- src/features/quotes --max-warnings 0
npm.cmd run typecheck
npm.cmd run build
npm.cmd run dev
```

Preview độc lập: `http://127.0.0.1:5173/src/features/quotes/preview.html`. Mặc định mock có nhãn, không phải giá hãng thật. Preview chỉ hiển thị dữ liệu callback được nhận, không tạo đơn. Khi dùng `VITE_API_MODE=api`, backend phải được tích hợp và token provider từ Auth phải hoạt động; không fallback sang mock khi lỗi.

Nhóm trưởng import `QuotesPage` từ `@/features/quotes/QuotesPage` trong router, thay placeholder của child route `tao-van-don` thuộc PortalLayout. Giữ QueryClientProvider/layout hiện có. Không cần CSS hoặc package mới. Route chính xác sau tích hợp: `/app/tao-van-don`.

Props:

```tsx
<QuotesPage
  initialInput={repeatBoxDraftWithOptionalOccurrenceId}
  onSelectRate={(selection) => {
    // selection: { quoteId, rateId, rate, input, isMock }
    // Chuyển sang phần review/xác nhận của Booking; chưa gọi booking tại Quotes.
  }}
/>
```

`initialInput` được đọc lúc mount; khi chuyển sang kỳ RepeatBox khác cần remount với `key={occurrenceId}`. Giữ occurrenceId trong initialInput khi quote từ RepeatBox. Form gửi lại nguyên snapshot đã validate; sửa đầu vào sau quote khóa nút chọn, bắt buộc quote lại. Callback chỉ được gọi khi rate còn hạn ngay lúc click, có total và isAvailable=true. Handoff không thay kiểm tra quyền/hiệu lực phía backend Booking. Nếu isMock=true, Booking phải giữ luồng Demo và không book thật.

`useQuote(quoteId)` hỗ trợ GET và `getQuote` kiểm tra Zod runtime. QuotesPage tạo báo giá mới trong phiên, chưa có yêu cầu khôi phục quote qua URL. Mock GET chỉ đọc quote đã tạo trong cùng phiên module.

Hiện không có nguồn địa chỉ dùng chung; form cho nhập provinceCode/wardCode đã xác minh, không bịa danh mục. Sau review: 18/18 unit/component/service test, lint feature/typecheck/build đạt. `presentation.ts` Việt hóa trạng thái và thông báo, giữ DTO enum gốc. Validation chặn whitespace-only nhưng không trim snapshot. Kết quả lịch sử 11 test/12 browser scenario giữ nguyên ở [evidence](./evidence/README.md); kết quả/ảnh mới ở `evidence/review-feedback/`. Backend đã qua PostgreSQL/HTTP thật; carrier live vẫn chưa sẵn sàng. Commit cơ sở 0f8ab61 đã push; chưa mở PR, chưa merge.

Browser script không thêm dependency vào package/lockfile. Cài Playwright trong thư mục tạm, dùng Chrome có sẵn:

```powershell
npm.cmd install --prefix "$env:TEMP\vietgo-quotes-browser-tools" --no-save --package-lock=false --ignore-scripts playwright
$env:QUOTES_PLAYWRIGHT_PATH="$env:TEMP\vietgo-quotes-browser-tools\node_modules\playwright"
$env:QUOTES_PREVIEW_URL='http://127.0.0.1:5178/src/features/quotes/preview.html'
node src/features/quotes/browser.acceptance.mjs
```

Khởi động Vite tại cổng 5178 trước (`npm.cmd run dev -- --port 5178 --strictPort`) nếu chưa chạy. Browser scenario chỉ intercept module service trong page **mock mode** để tái tạo partial/loading/expiry/error; form, React Query, UI/DOM và browser đều thực. Case default mock và Booking callback dùng service mock hiện có, không intercept. Không dùng ảnh này để tuyên bố báo giá từ GHN/GHTK thật.

Để giữ nguyên bằng chứng lịch sử khi chạy review: đặt `$env:QUOTES_EVIDENCE_DIR=Join-Path (Get-Location) 'src/features/quotes/evidence/review-feedback'` trước khi chạy browser script. Node hiện vẫn 24.13.0; xem hướng dẫn runtime trong HANDOVER backend, chưa đáp ứng README `>=24.14.1 <25`.
