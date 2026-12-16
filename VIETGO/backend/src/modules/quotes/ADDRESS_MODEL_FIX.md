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
