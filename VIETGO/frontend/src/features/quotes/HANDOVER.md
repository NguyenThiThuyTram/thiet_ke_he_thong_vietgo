> B?n b?n giao cu?i: [FINAL_HANDOVER](../../../../backend/src/modules/quotes/FINAL_HANDOVER.md). Production quote4: GHN21001/GHTK23210, callback c? hai, kh?ng Booking; 23/23 frontend, 16/16 Chrome mock, typecheck/build/lint ??t. Phi?n localhost h?t12:26:24 ng?y12/12/2026 UTC+7. Nh?ng m?c c? d??i ??y l? l?ch s?.

# Frontend Quotes — UC-01

Cập nhật hai hãng12/12: cùng quoteId3, GHN21001VND/rate3 vàGHTK23210VND/rate4 khả dụng trên route chính. Browser đã chọn từng hãng, callback cuốiGHTK, không gọiBooking; [ảnh](./evidence/production-live/two-carriers/selected-ghtk-live.png). [Báo cáo đầy đủ](../../../../backend/src/modules/quotes/GHTK_LIVE_VERIFICATION.md). Localhost5181, phiênUSER kiểmthử hết11:56:29 ngày12/12; vẫnguards/ownership, khôngAuthE2E. 23/23frontend/typecheck/lint đạt. Các trạng thái một hãng/thiếu tổng bên dưới là lịch sử.

Production12/12: main route5181→Backend3022 đã lấy báo giá thật và lưuDB bằng phiênUSER localhost15phút được người dùng cho phép, vẫnJWT/RolesGuard/ownership, tokenmemory, không Auth E2E. Tuyến ThủĐức→ĐồngKhởi/TrấnBiên: quoteId2/rateId2, GHN31501VND/GHTKNO_SERVICE, chọnGHN qua callback không tạoBooking. [Ảnh mới](./evidence/production-live/dong-khoi/requested-live-result.png); [báo cáo backend](../../../../backend/src/modules/quotes/PRODUCTION_LIVE_RUN.md). Frontend23/23 và lint/typecheck/build đạt. Phiên ngắn hạn chỉnạp khiViteDEV+URLlocalhost được cấu hình; production không bật cơ chế này. Mốc chưa cócredential bên dưới là lịch sử.

Branch tích hợp12/12: `feature/quotes-live-integration` đã nối QuotesRoute vào `/app/tao-van-don`, chặn mock mode tại route chính, dùng apiClient hiện có; catalog địa chỉ tĩnh cùng origin tùy chọn, không truyền secret carrier xuống frontend. Selection callback giữ nguyên; BookingFlow/Auth session chưa ghép. Đã sửa optional numeric null khi nạp snapshot. Frontend19/19, typecheck/build/lint feature+router đạt trên Node24.24.0; browser16 mock +4 main-route/API401 thật. Xem [LIVE_SETUP.md](../../../../backend/src/modules/quotes/LIVE_SETUP.md), [ảnh mới](./evidence/live-integration/main-mobile.png). Chưa có giá live, chưa commit/push; các ghi chú chưa nối router bên dưới thuộc lịch sử trước triển khai.

Cập nhật 12/12/2026: PR #6 đã mở tại `8fdc9b7401f2d75cbbdfc5e386cbb4e10aae73e5`, chưa merge. Chưa nối router/Auth/Booking dùng chung; ảnh và16 browser scenarios lịch sử là mock mode. Chưa có ảnh live hoặc E2E từ đăng nhập. Xem [LIVE_INTEGRATION.md](../../../../backend/src/modules/quotes/LIVE_INTEGRATION.md) và readiness log; đang chờ quyền tích hợp, credential và mapping, chưa sửa source frontend.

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
