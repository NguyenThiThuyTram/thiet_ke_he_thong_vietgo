# Sửa phân giải địa chỉ cũ/mới — 16/12/2026

Branch `fix/quotes-address-models`, từ main `31e1a47`. Chỉ sửa GHTK resolver/crosswalk và test/tài liệu Quotes. Không sửa Booking, GHN payload, schema, migration, OpenAPI, guard, frontend hoặc file cấu hình/token của nhóm.

## Kết quả thực hiện

GHTK trước đây từ chối mọi response hai cấp khi người dùng chọn hệ cũ. Bổ sung đối chiếu hành chính có nguồn, chỉ chấp nhận khi hãng nhận diện được chi tiết, tỉnh khớp và phường trả về đúng đích đã xác minh. Giữ nguyên input/snapshot người dùng, dùng tên hành chính được hãng trả về để tính phí; không thay format DTO. Không fuzzy-match, không đổi delivery=false thành true, không gán giá hoặc ETA.

Phạm vi dữ liệu là **10 phường cũ sáp nhập toàn bộ**, không phải hỗ trợ toàn quốc:

| Tỉnh / huyện cũ | Phường cũ → đích mới | Nguồn |
| --- | --- | --- |
| Hồ Chí Minh / Thành Phố Thủ Đức | Bình Thọ, Linh Chiểu, Trường Thọ → Thủ Đức | NQ1685/2025, Điều1 khoản68 |
| Hồ Chí Minh / Thành Phố Thủ Đức | Linh Trung, Linh Xuân → Linh Xuân | NQ1685/2025, Điều1 khoản70 |
| Hồ Chí Minh / Quận Thủ Đức trước2021 | Chỉ năm phường trên, theo lịch sử thành lập thành phố | Thêm NQ1111/2020, Điều1 |
| Đà Nẵng / Quận Hải Châu | Thanh Bình, Thuận Phước, Thạch Thang, Phước Ninh, Hải Châu → Hải Châu | NQ1659/2025, Điều1 khoản1 |

Các phường bị chia một phần như Linh Tây, Linh Đông, Tràng Tiền vẫn chưa xác minh; không chọn một đích mới tùy ý. Không dùng bảng một chiều này để suy ngược phường mới sang một phường cũ cho GHN. Không xác nhận vị trí vật lý/số nhà bằng một response parse.

Nguồn:

- NQ1685: https://imgnvsk.vnanet.vn/mediaupload/file/2025/07/03/tp-hcm.pdf
- NQ1111: https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2020/12/32796/33933-1-202115-161111-nq-ubtvqh14.pdf
- NQ1659: https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1659-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-da-nang-nam-2025-119250616202714604.htm
- GHTK parse-address: https://pro-docs.ghtk.vn/4_api_services/#49-api-get-parse-address

## Kiểm chứng

- `evidence/address-model-baseline.json`: 9 bộ baseline gọi adapter thật, không mock, không phải toàn bộ UI/HTTP/database integration. Thông số500g/20×15×10cm, khai giá200.000, COD0/SHOP.
- `evidence/address-model-after.json`: chạy lại cùng9 bộ, adapter mới/cold resolver cache mỗi bộ, GHN Sandbox Shop246323 + GHTK Production. Có namespace cũ Quận/Thành Phố Thủ Đức được test riêng. Input hành chính cũ/mới chỉ là ứng viên so sánh, không mặc định cùng vị trí vật lý; trường hợp Tràng Tiền không được dùng làm chứng cứ đổi toàn phường sang Hoàn Kiếm.
- `evidence/address-model-http-postgres.json`: Auth/JWT thật với tài khoản synthetic, POST201/GET200, hai rate hợp lệ cùng quote3: GHN20.900/GHTK23.210VND, hai attempt SUCCESS/isMock=false, khớp GET và PostgreSQL, expiry<=15phút, shipmentsDelta0. Không xuất contact/password/bearer. Đây là HTTP/DB thật, không phải ảnh Chrome.
- `evidence/address-model-fix-tests.txt`: **34/34** test liên quan resolver/adapter/carrier đạt; test double được dùng cho sai locality, thiếu detail, split wards, cache, deadline, delivery=false. Backend typecheck và build exit0. Frontend không sửa; không chạy test/frontend build hoặc toàn bộ repository.
- `evidence/address-model-validation.json`: tổng hợp kiểm tra và giới hạn, có quét secret diff trước push.

Kết quả code cuối: GHTK8/9 SUCCESS (4 mới,4 cũ),1 bộ Tràng Tiền chưa xác minh; GHN5/5 cũ SUCCESS,4/4 mới TIMEOUT. Không biến ca chưa xác minh thành thành công. Crosswalk không phụ thuộc token, ID GHN hay tuyến/giá cố định.

Công cụ tái hiện có trên Git, bắt buộc opt-in; chạy tại backend với cấu hình local đúng profile:

```powershell
$env:DOTENV_CONFIG_PATH = (Resolve-Path ..\.env.local).Path
node --import tsx src/modules/quotes/catalog/address-model-live.mts --run-live
```

Tối đa60 request đọc/báo giá, không retry;9 bộ nối tiếp, hai hãng song song, resolver cache mới mỗi bộ. Output đã lọc trong `%TEMP%/vietgo-address-model-live-results.json`. Công cụ không sửa source/database hoặc gọi Booking. Đây là probe trực tiếp adapter, không dùng thay kiểm chứng UI/HTTP/DB.

## Blocker GHN chưa sửa được

4/4 bộ địa chỉ mới vẫn timeout ở available-services khoảng9,5giây. Đã đối chiếu payload với tài liệu https://developer.ghn.vn/vi/docs/master-data/get-service : cờ hệ mới, ward_id_v2 và address_v2 đúng trường công bố. Probe bỏ address_v2 ở dịch vụ không giải quyết được; gọi fee trực tiếp với ward-only, đầy đủ street, rồi hai địa chỉ trường công khai có số nhà đều TIMEOUT trong9500ms. Không dùng kết quả probe thiếu trường làm rate, không bỏ discovery để giả lập thành công.

Do cả nhánh fee mới cũng timeout, chưa có căn cứ sửa payload hoặc chọn mã cũ thay thế. Cần Trâm/GHN kiểm tra xử lý địa chỉ mới trên Shop246323/token Sandbox ở phía hãng. Giữ deadline9500ms và contract10s; lỗi GHN không làm mất rate GHTK. Chưa tuyên bố đã khắc phục GHN địa chỉ mới hoặc nghiệm thu toàn bộ tuyến/production flow.

Runtime đang chạy source branch này trên localhost5173/3000; tsx reload code. Khi Trâm review/merge, chỉ cần cập nhật source/restart backend, không bổ sung secret/crosswalk ngoài Git hoặc chạy migration. PR không tự merge, không push main, không tạo vận đơn ở bất kỳ môi trường nào.

## UC-01 ngày 20/12/2026 • main 6c17be2 • fix/uc01-hybrid-address-debug

Kết quả đã ghi nhận trên Chrome, API và PostgreSQL vietgo_demo. GHN Sandbox Shop 246323 và GHTK Production. Hai catalog khớp 15.302 mã phường, mã tỉnh và tên phường. Đây là số bản ghi của hai hệ địa giới, không bảo đảm mọi tuyến có dịch vụ.

### Demo trên /app/tao-van-don

Chọn **Cũ** ở cả hai đầu. Nhập tên và điện thoại kiểm thử hợp lệ. Kiện 500 g, 12 × 12 × 12 cm, khai giá 30.000 đ, COD 50.000 đ, người gửi trả phí. Chỉ bấm **Lấy báo giá mới**. Giá dưới đây là cước hãng tại lần thử, chưa tính phí VietGo.

| Quote | Gửi (tỉnh, quận/huyện, phường, chi tiết) | Nhận | GHN | GHTK |
|---|---|---|---:|---:|
| 13 | Hồ Chí Minh, Thành Phố Thủ Đức, Phường Linh Trung, Đại học Nông Lâm, Khu phố 6 | Hồ Chí Minh, Thành Phố Thủ Đức, Phường Linh Chiểu, Đường Võ Văn Ngân | 20.900 | 23.100 |
| 14 | Đà Nẵng, Quận Hải Châu, Phường Hải Châu, 2 Trần Phú | Hồ Chí Minh, Thành Phố Thủ Đức, Phường Linh Chiểu, Đường Võ Văn Ngân | 53.900 | 28.350 |

### Chẩn đoán và giới hạn

Đọc trạng thái quote 9 và 11 từ DB. Khi tái hiện dùng địa điểm công khai cùng phường và cùng thông số kiện, không gửi lại địa chỉ riêng. Không có log HTTP gốc để khẳng định chi tiết phản hồi lịch sử.

- Quote 11 → 12. GHTK trả địa giới hai cấp ở cả hai đầu. Bộ quy tắc thiếu Bến Nghé (Quận 1) → Sài Gòn và Võ Thị Sáu (Quận 3) → Xuân Hòa. [Nghị quyết 1685, Điều 1 khoản 1 và 6](https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1685-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-ho-chi-minh-nam-2025-119250616211341304.htm) xác nhận chuyển toàn bộ hai phường. Chỉ chấp nhận đúng tỉnh, quận cũ, phường cũ, phường mới và chi tiết được hãng nhận diện. Không đảo chiều hay áp dụng cho phường chia tách. Sau sửa, tuyến đối chứng vượt qua CARRIER_MAPPING_MISSING nhưng trả NO_SERVICE. GHN vẫn 20.900 đ.
- Quote 9 → 15. Sài Gòn → Bến Thành, GHN Sandbox trả HTTP 400 tại available-services với lỗi “chuyển đổi địa chỉ thất bại” và “invalid character 'o' in literal null”. Payload gồm shop_id và các trường is_new_from_address, from_ward_id_v2, from_address_v2 cùng bộ tương ứng phía to theo [hướng dẫn GHN](https://developer.ghn.vn/vi/docs/master-data/get-service). Chưa tới bước fee. Chưa xác định nguyên nhân nội bộ hãng. Không đổi payload, môi trường hay deadline 9,5 giây. GHTK trả delivery=false nên không tạo rate dù có số phí.
- Quote 16. Xã Củ Chi → Phường Thủ Đức, GHN lỗi nhưng vẫn hiển thị GHTK 23.100 đ. Quote 14 chứng minh cờ ghnUnavailable trong catalog không đủ để kết luận hãng từ chối tuyến.

### Đọc code theo luồng

1. frontend/src/features/quotes/AddressSelector.tsx, AddressSelector dòng 170, nhãn dòng 258. Giữ nguyên mã chọn. QuotesPage.tsx, submit dòng 72 gửi POST /api/v1/quotes.
2. backend/src/modules/quotes/quotes.controller.ts dòng 25–28 chuyển user và DTO cho QuotesService. Trong quotes.service.ts, create dòng 20 lưu yêu cầu, dòng 73 gọi hai hãng song song qua call dòng 112, dòng 84–94 lưu kết quả từng hãng. get dòng 122 kiểm tra chủ sở hữu và hiệu lực khi đọc lại, cũng dùng cho GET /api/v1/quotes/:quoteId.
3. backend/src/integrations/carriers/ghtk/ghtk.adapter.ts, getRates dòng 51 và 61 gọi resolveAddress dòng 32 cho hai đầu song song. Khi cần, GET /open/api/v1/address/parse-address. Trong ghtk-address-resolver.ts, resolveGhtkAddress dòng 15 và 23–35 gọi verifiedLegacyTarget trong ghtk-legacy-crosswalk.ts dòng 17, quy tắc dòng 7–9 và 24–27. Sau xác minh, GET /services/shipment/fee dòng 83, kiểm tra delivery dòng 88.
4. GHN gọi POST /shiip/public-api/v2/shipping-order/available-services, sau đó /fee và /leadtime dưới cùng tiền tố khi phù hợp. Không gọi tạo đơn. Không thay Booking, snapshot hay cấu trúc rate. Kiểm tra hồi quy Booking ở mức test, chưa nghiệm thu tạo đơn E2E.

### SQL kiểm tra trên DB demo

ID chỉ áp dụng cho lần chạy này. LEFT JOIN giữ cả lần thử không có giá. Dùng thời điểm hiện tại để kiểm tra riêng hạn 15 phút.

```sql
SELECT a.rate_request_id, a.carrier_id, a.request_status, a.error_code,
       a.is_mock, r.total_fee, r.expires_at - r.quoted_at AS validity,
       r.expires_at > now() AS within_time
FROM quote_attempts a LEFT JOIN rates r USING (quote_attempt_id)
WHERE a.rate_request_id IN (9,11,12,13,14,15,16)
ORDER BY 1,2;
```

Đợt kiểm thử trước khi cập nhật tài liệu đạt 78/78 backend, 45/45 frontend, typecheck và build hai phía. Test hồi quy dùng test double. Quote 12–16 qua Chrome và API hãng thật có is_mock=false, sáu rate đều có hạn 15 phút.

### Bổ sung 20/12 • thử lại GHN Sandbox có điều kiện

Shop 246323, POST available-services, Content-Type application/json, Token giữ kín, header ShopId và body shop_id số nguyên. Mỗi đầu cũ dùng from_district/to_district (3695), mỗi đầu mới dùng is_new_{from|to}_address boolean true, {from|to}_ward_id_v2 số nguyên và {from|to}_address_v2 chuỗi đầy đủ. Cùng tài khoản, cũ/cũ trả 200 và hai dịch vụ. Đổi riêng đầu nhận, cả hai đầu hoặc riêng đầu gửi đều trả 400 như trên. Mẫu Vũng Tàu của GHN thay bằng shop đang dùng cũng trả 400. GET v3/master-data/ward/all-by-province-id xác nhận 1003574 và 1003580. GET master-data/ward xác nhận 90737 và 90742 thuộc 3695.

GhnAdapter.getRates (ghn.adapter.ts dòng 157–182) vẫn gọi trực tiếp trước. Chỉ khi Sandbox trả đúng HTTP 400 và lỗi phân giải đã ghi nhận, sandboxConversionFailure và legacyQuoteAddress (ghn-quote-address.ts dòng 22 và 9) cho phép thử lại một lần trong cùng 9,5 giây. Yêu cầu chi tiết có hậu tố phường cũ, quận/huyện cũ, một bản ghi Sandbox duy nhất và quy tắc sáp nhập toàn bộ khớp phường mới. Căn cứ Điều 1 khoản 70 và 68 Nghị quyết 1685 ở trên. Không suy ngược từ tên phường mới. Chỉ dùng mã cũ để tra dịch vụ, cước và ETA. Không thay dữ liệu gửi sang Booking hay địa chỉ lưu trên rate_requests. Không xác minh vị trí số nhà.

Dùng kiện như quote 13, chọn Hồ Chí Minh. Đầu cũ theo quote 13. Đầu mới nhập đúng như sau.

- Gửi, Phường Linh Xuân — Đại học Nông Lâm, Khu phố 6, Phường Linh Trung, Thành Phố Thủ Đức
- Nhận, Phường Thủ Đức — Đường Võ Văn Ngân, Phường Linh Chiểu, Thành Phố Thủ Đức

Chrome POST 201 và PostgreSQL. Đổi danh sách ID trong SQL trên thành (23,24,25,26). Quote 23 cũ/cũ, 24 mới/mới, 25 cũ/mới, 26 mới/cũ. Mỗi quote có hai SUCCESS, GHN 20.900 đ, GHTK 23.100 đ, is_mock=false, hạn 15 phút. Đây là báo giá theo mã cũ tương ứng khi GHN lỗi, chưa chứng minh GHN hỗ trợ trực tiếp toàn bộ địa giới mới. Không tạo đơn. Regression bổ sung 41 backend và 40 frontend đạt, build cả hai đạt.
