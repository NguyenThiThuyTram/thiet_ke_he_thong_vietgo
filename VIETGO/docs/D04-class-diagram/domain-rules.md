
# D04 — Class Diagram & Domain Rules | VietGo

## 1. Mục tiêu và phạm vi

Tài liệu mô tả mô hình lớp, trách nhiệm của các thành phần,
quan hệ UML và các quy tắc thiết kế nghiệp vụ của hệ thống VietGo.

Class Diagram được xây dựng trên cơ sở yêu cầu D01, đặc tả
Use Case D02 và thiết kế cơ sở dữ liệu D03.

Phạm vi nghiệp vụ:

| Use Case | Chức năng | Phạm vi |
|---|---|---|
| UC-01 | Báo giá và so sánh vận chuyển | P0 |
| UC-02 | Xác nhận và tạo vận đơn | P0 |
| UC-03 | Theo dõi trạng thái vận chuyển | P0 |
| UC-04 | Xem thông tin COD | P0 |
| UC-05 | Lập lịch gửi hàng định kỳ RepeatBox | P1 |
| UC-06 | Tiếp nhận và xử lý khiếu nại vận chuyển | P1 |

VietGo là nền tảng tích hợp vận chuyển GHN và GHTK,
không trực tiếp thực hiện giao hàng, thu hộ, đối soát
hoặc bồi thường thay hãng vận chuyển.

## 2. Tổ chức Class Diagram

Mô hình gồm 39 thành phần, bao gồm 28 class,
1 interface và 10 enum, được tổ chức thành 6 package.
Sơ đồ thể hiện 39 quan hệ UML.

### 2.1. Domain P0 — Thực thể nghiệp vụ

| Class | Trách nhiệm |
|---|---|
| User | Quản lý thông tin người dùng, vai trò và quyền truy cập |
| RateRequest | Biểu diễn yêu cầu báo giá vận chuyển |
| Parcel | Quản lý trọng lượng, kích thước và giá trị kiện hàng |
| ParcelItem | Biểu diễn mặt hàng trong kiện hàng |
| QuoteAttempt | Ghi nhận từng lần gọi API báo giá |
| Rate | Lưu phương án vận chuyển, chi phí và ETA |
| Carrier | Quản lý thông tin hãng vận chuyển |
| CarrierService | Quản lý dịch vụ của từng hãng |
| Shipment | Quản lý vận đơn, booking, tracking và COD |
| BookingAttempt | Ghi nhận từng lần thử tạo vận đơn |
| TrackingEvent | Lưu sự kiện và lịch sử vận chuyển |
| ShipmentStatus | Danh mục trạng thái vận chuyển chuẩn hóa |

### 2.2. Application Services P0

| Class | Trách nhiệm |
|---|---|
| QuoteService | Điều phối lấy và chuẩn hóa báo giá |
| ShipmentService | Điều phối tạo vận đơn và xác minh kết quả booking |
| TrackingService | Tra cứu trạng thái và lịch sử vận chuyển |

Application Services điều phối nghiệp vụ và sử dụng
CarrierAdapter để giảm phụ thuộc trực tiếp vào API
riêng của từng hãng vận chuyển.

### 2.3. Carrier Integration P0

| Thành phần | Trách nhiệm |
|---|---|
| CarrierAdapter | Interface định nghĩa hợp đồng tích hợp chung |
| GHNAdapter | Hiện thực tích hợp vận chuyển GHN |
| GHTKAdapter | Hiện thực tích hợp vận chuyển GHTK |
| BookingResult | DTO biểu diễn kết quả tạo vận đơn |

GHNAdapter và GHTKAdapter hiện thực CarrierAdapter
với các chữ ký phương thức thống nhất.

### 2.4. RepeatBox P1

| Class | Trách nhiệm |
|---|---|
| ShipmentTemplate | Lưu mẫu gửi hàng |
| RepeatPlan | Quản lý kế hoạch gửi hàng định kỳ |
| RepeatOccurrence | Biểu diễn từng kỳ gửi và bản nháp tương ứng |
| RepeatBoxService | Điều phối tạo bản nháp và xử lý các kỳ gửi |

RepeatBox chỉ tạo bản nháp nội bộ.
Việc tạo vận đơn với hãng vận chuyển phải được
người dùng xác nhận thông qua UC-02.

### 2.5. Value Types / Enums

| Enum | Giá trị |
|---|---|
| UserRole | USER, ADMIN |
| BookingStatus | PENDING, SUCCESS, FAILED, UNKNOWN |
| RepeatFrequency | WEEKLY, MONTHLY |
| RepeatPlanStatus | ACTIVE, PAUSED, ENDED |
| RepeatOccurrenceStatus | DRAFT_READY, SKIPPED, SHIPMENT_CREATED |
| ComplaintStatus | OPEN, IN_REVIEW, WAITING_CUSTOMER, WAITING_CARRIER, RESOLVED, REJECTED, CLOSED |
| ForwardingStatus | NOT_SENT, PENDING, SENT, UNKNOWN, FAILED |
| ForwardingMethod | GHN_API, GHTK_MANUAL |
| ComplaintCategory | DELAYED, LOST, DAMAGED, OTHER |
| ComplaintActorType | CUSTOMER, ADMIN, SYSTEM, CARRIER |

Các enum biểu diễn tập giá trị nghiệp vụ hợp lệ
trong mô hình đối tượng. Khi lưu xuống cơ sở dữ liệu,
giá trị được ánh xạ theo kiểu dữ liệu và ràng buộc
đã định nghĩa trong schema.dbml của D03.

### 2.6. Complaint Module P1 — UC-06

| Class | Trách nhiệm |
|---|---|
| Complaint | Quản lý thông tin và vòng đời phiếu khiếu nại |
| ComplaintEvidence | Quản lý chứng từ đính kèm |
| ComplaintHistory | Ghi nhận lịch sử xử lý và phản hồi |
| ComplaintService | Điều phối nghiệp vụ khiếu nại |
| ComplaintRepository | Lưu trữ và truy xuất dữ liệu khiếu nại |
| CarrierSupportGateway | Điều phối chuyển tiếp yêu cầu đến hãng |

Complaint Module sử dụng chung mô hình dữ liệu
cho GHN và GHTK nhưng phân biệt phương thức
chuyển tiếp theo từng hãng.

## 3. Domain Rules — Quy tắc thiết kế nghiệp vụ

### 3.1. Quy ước định danh

Các quy tắc thiết kế trong D04 sử dụng tiền tố D04-DR
(Domain Rule) để không trùng với mã Business Requirement
BR của D01.

Các mã BR, UR, FR, NFR, AC và SI trong bảng truy vết
được giữ nguyên theo tài liệu yêu cầu chính thức.

### 3.2. UC-01 — Báo giá và so sánh vận chuyển

**D04-DR-01 — Quyền sở hữu yêu cầu báo giá**

Mỗi RateRequest thuộc về đúng một User.
Người dùng chỉ được truy xuất yêu cầu báo giá
thuộc quyền truy cập hợp lệ của mình.

**D04-DR-02 — Kiểm tra kiện hàng**

Mỗi RateRequest có tối đa một Parcel.
Parcel có thể chứa nhiều ParcelItem.

Trọng lượng và số lượng mặt hàng phải hợp lệ.
Kích thước và giá trị khai báo được kiểm tra
khi người dùng cung cấp.

**D04-DR-03 — Ghi nhận lần gọi báo giá**

Mỗi QuoteAttempt thuộc một RateRequest
và tham chiếu đến một Carrier.

Kết quả gọi GHN và GHTK được ghi nhận độc lập.
Lỗi của một hãng không được làm mất kết quả
hợp lệ của hãng còn lại.

Dữ liệu thử nghiệm phải được phân biệt bằng isMock.

**D04-DR-04 — Tính nhất quán của báo giá**

Mỗi Rate thuộc một QuoteAttempt và một CarrierService.

carrierId của Rate phải nhất quán với hãng của
QuoteAttempt và CarrierService theo các khóa ngoại
ghép được định nghĩa trong D03.

**D04-DR-05 — Chi phí và ETA**

Chi phí vận chuyển và ETA được lấy từ dữ liệu
hợp lệ của hãng.

Không tự suy đoán chi phí hoặc thời gian giao hàng
khi hãng không cung cấp dữ liệu.

feeDataStatus phân biệt COMPLETE, PARTIAL và UNAVAILABLE.

**D04-DR-06 — Lựa chọn báo giá**

Chỉ cho phép lựa chọn Rate đáp ứng điều kiện khả dụng,
hiệu lực và dữ liệu cần thiết cho việc tạo vận đơn.

### 3.3. UC-02 — Xác nhận và tạo vận đơn

**D04-DR-07 — Chống tạo vận đơn trùng**

Mỗi lần xác nhận tạo vận đơn sử dụng bookingKey
duy nhất để nhận diện yêu cầu nghiệp vụ.

Không tạo nhiều vận đơn cho cùng một lần xác nhận.

**D04-DR-08 — Quan hệ Rate và Shipment**

Mỗi Shipment phải tham chiếu đúng một Rate.

Một Rate được tham chiếu bởi tối đa một Shipment
theo ràng buộc unique của rate_id trong D03.

Hãng vận chuyển của Shipment phải nhất quán
với hãng của Rate được chọn.

**D04-DR-09 — Trạng thái booking**

BookingStatus gồm:

| Trạng thái | Ý nghĩa |
|---|---|
| PENDING | Đang xử lý yêu cầu tạo vận đơn |
| SUCCESS | Đã xác nhận tạo vận đơn thành công |
| FAILED | Đã xác định yêu cầu thất bại |
| UNKNOWN | Chưa xác định được kết quả |

Không chuyển sang SUCCESS khi chưa có căn cứ xác nhận.

**D04-DR-10 — Xử lý timeout**

Khi timeout, mất kết nối hoặc nhận phản hồi
không đủ căn cứ, bookingStatus được chuyển thành UNKNOWN.

VietGo phải xác minh kết quả với hãng trước khi
quyết định thực hiện lại yêu cầu.

Không tự động retry mù đối với trạng thái UNKNOWN.

**D04-DR-11 — Lịch sử booking**

Mỗi lần gọi API tạo vận đơn được ghi nhận
thông qua BookingAttempt.

Thông tin gồm số lần thử, trạng thái,
tham chiếu hãng, mã lỗi và thời điểm xử lý.

### 3.4. UC-03 — Theo dõi trạng thái vận chuyển

**D04-DR-12 — Quyền truy cập vận đơn**

Người dùng chỉ được xem vận đơn và lịch sử
vận chuyển thuộc quyền truy cập hợp lệ.

**D04-DR-13 — Chuẩn hóa trạng thái**

Shipment.shipmentStatus tham chiếu đến
ShipmentStatus.statusCode.

TrackingEvent.normalizedStatus tham chiếu
đến cùng danh mục trạng thái chuẩn hóa.

Hai thuộc tính có thể để trống nếu chưa
xác định được trạng thái chuẩn hóa.

**D04-DR-14 — Bảo toàn dữ liệu hãng**

TrackingEvent phải lưu carrierStatus gốc.

Không tự suy đoán trạng thái mới khi gặp mã
trạng thái chưa được ánh xạ.

TrackingEvent.eventTime: DateTime? có thể nhận null
khi hãng không cung cấp thời điểm xảy ra sự kiện.
receivedAt: DateTime là thời điểm hệ thống tiếp nhận,
không được dùng để giả định eventTime bị thiếu.

**D04-DR-15 — Chống trùng sự kiện tracking**

Sự kiện tracking cần được nhận diện thông qua
carrierEventId khi có và eventFingerprint theo D03.

Việc đồng bộ lại không được làm phát sinh
các bản ghi sự kiện trùng lặp.

**D04-DR-16 — Độc lập trạng thái**

BookingStatus và trạng thái vận chuyển là
hai khái niệm nghiệp vụ độc lập.

Tạo vận đơn thành công không đồng nghĩa
với giao hàng thành công.

### 3.5. UC-04 — Thông tin COD

**D04-DR-17 — Dữ liệu COD**

Shipment quản lý các thuộc tính:

- codAmount
- codDataStatus
- codStatus
- codCarrierStatus
- codSource
- codUpdatedAt

codAmount biểu diễn số tiền yêu cầu thu hộ,
được lưu dưới dạng số nguyên VND.

**D04-DR-18 — Tình trạng dữ liệu COD**

codDataStatus gồm:

| Giá trị | Ý nghĩa |
|---|---|
| NOT_APPLICABLE | Không áp dụng COD |
| PENDING | Đang chờ dữ liệu |
| AVAILABLE | Có dữ liệu COD từ nguồn phù hợp |
| UNSUPPORTED | Hãng không hỗ trợ dữ liệu cần thiết |
| ERROR | Xảy ra lỗi khi truy xuất dữ liệu |

**D04-DR-19 — Giới hạn nghiệp vụ COD**

Không tự xác nhận COD đã thu hoặc đã đối soát
khi chưa nhận được dữ liệu xác thực.

VietGo không trực tiếp thực hiện thu hộ,
chuyển tiền hoặc đối soát COD thay hãng.

### 3.6. UC-05 — RepeatBox P1

**D04-DR-20 — Quyền sở hữu mẫu và kế hoạch**

ShipmentTemplate và RepeatPlan phải thuộc
người dùng có quyền sở hữu hợp lệ.

RepeatPlan.userId phải nhất quán với
ShipmentTemplate.userId theo D03.

**D04-DR-21 — Quản lý lịch gửi**

RepeatPlan hỗ trợ tần suất WEEKLY hoặc MONTHLY.

dayOfWeek và dayOfMonth được sử dụng
tương ứng với loại tần suất và phải được kiểm tra hợp lệ.

RepeatPlanStatus gồm ACTIVE, PAUSED và ENDED.

**D04-DR-22 — Chống tạo kỳ gửi trùng**

Mỗi RepeatOccurrence thuộc đúng một RepeatPlan.

Cặp repeatPlanId và scheduledFor phải duy nhất
để tránh tạo nhiều bản nháp cho cùng một kỳ.

**D04-DR-23 — Không tự động booking**

Scheduler chỉ tạo bản nháp nội bộ.

Không tự gọi API tạo vận đơn của GHN hoặc GHTK
khi đến lịch gửi định kỳ.

**D04-DR-24 — Báo giá mới và xác nhận**

Khi muốn tạo vận đơn từ bản nháp,
người dùng phải kiểm tra thông tin, lấy báo giá mới
thông qua UC-01 và xác nhận thông qua UC-02.

Không sử dụng lại báo giá hết hiệu lực.

**D04-DR-25 — Liên kết vận đơn thành công**

RepeatOccurrence chỉ được liên kết với Shipment
khi booking đã được xác nhận SUCCESS.

Không gắn Shipment vào kỳ gửi nếu kết quả
booking còn UNKNOWN.

### 3.7. UC-06 — Tiếp nhận và xử lý khiếu nại

**D04-DR-26 — Quyền tạo và xem khiếu nại**

Người gửi phải đăng nhập và có quyền sở hữu
vận đơn trước khi tạo khiếu nại.

Complaint.shipmentId phải tham chiếu đến
Shipment tồn tại.

Complaint.createdByUserId phải nhất quán
với người sở hữu vận đơn.

Một vận đơn có thể phát sinh nhiều khiếu nại khác nhau.

**D04-DR-27 — Kiểm tra thông tin khiếu nại**

ComplaintService kiểm tra vận đơn, loại vấn đề,
mô tả và chứng từ nếu có.

ComplaintCategory gồm:

- DELAYED: Giao hàng chậm.
- LOST: Thất lạc hàng hóa.
- DAMAGED: Hàng hóa bị hư hỏng.
- OTHER: Vấn đề khác.

subject có thể được tạo từ category nếu
người gửi không cung cấp tiêu đề riêng.

**D04-DR-28 — Định danh và chống trùng ticket**

Mỗi Complaint có complaintId nội bộ
và complaintCode duy nhất.

idempotencyKey phải duy nhất cho mỗi
yêu cầu tạo khiếu nại nghiệp vụ.

Nếu nhận lại yêu cầu trùng, hệ thống trả về
ticket hiện hữu hoặc từ chối yêu cầu gửi lặp.

Không tạo nhiều ticket cho cùng một lần gửi.

**D04-DR-29 — Khởi tạo khiếu nại**

Khi yêu cầu hợp lệ, hệ thống lưu Complaint
với trạng thái OPEN và forwardingStatus là NOT_SENT.

Sự kiện khởi tạo phải được lưu vào ComplaintHistory.

Không trả kết quả tạo thành công khi ticket
hoặc lịch sử chưa được lưu hợp lệ.

**D04-DR-30 — Phân công xử lý**

Complaint.assignedToUserId có thể để trống
khi ticket chưa được phân công.

Người được phân công phải có vai trò ADMIN,
bao gồm quyền thực hiện nghiệp vụ CSKH
theo phân quyền của hệ thống.

**D04-DR-31 — Trạng thái xử lý khiếu nại**

ComplaintStatus sử dụng đúng bộ trạng thái
được thống nhất trong D02 UC-06.

| Trạng thái | Ý nghĩa |
|---|---|
| OPEN | Khiếu nại mới được tạo |
| IN_REVIEW | CSKH đang tiếp nhận và xem xét |
| WAITING_CUSTOMER | Chờ người gửi bổ sung thông tin hoặc chứng từ |
| WAITING_CARRIER | Chờ hãng vận chuyển phản hồi |
| RESOLVED | Khiếu nại đã được giải quyết |
| REJECTED | Khiếu nại có kết quả từ chối |
| CLOSED | Đã xác nhận hoàn tất và đóng khiếu nại |

Luồng xử lý thông thường:

OPEN → IN_REVIEW → WAITING_CARRIER
→ RESOLVED hoặc REJECTED → CLOSED.

Khi thiếu thông tin, ticket có thể chuyển sang
WAITING_CUSTOMER. Sau khi nhận dữ liệu bổ sung,
CSKH tiếp tục xem xét và xử lý.

Việc cập nhật trạng thái phải tuân theo
điều kiện nghiệp vụ, quyền truy cập và kết quả thực tế.

**D04-DR-32 — Trạng thái chuyển tiếp độc lập**

ForwardingStatus mô tả tình trạng chuyển yêu cầu
khiếu nại sang hãng vận chuyển.

| Trạng thái | Ý nghĩa |
|---|---|
| NOT_SENT | Chưa chuyển yêu cầu |
| PENDING | Đang thực hiện chuyển yêu cầu |
| SENT | Đã có căn cứ xác nhận chuyển tiếp hợp lệ |
| UNKNOWN | Chưa xác định được kết quả chuyển tiếp |
| FAILED | Đã xác định chuyển tiếp thất bại |

ComplaintStatus và ForwardingStatus phải
được quản lý độc lập.

SENT không đồng nghĩa với RESOLVED.

Việc đã chuyển yêu cầu đến hãng không có nghĩa
hãng đã giải quyết khiếu nại.

**D04-DR-33 — Phương thức chuyển tiếp**

ForwardingMethod gồm:

- GHN_API: Phương thức tích hợp Ticket API GHN.
- GHTK_MANUAL: Chuyển tiếp thủ công qua CSKH.

Phương thức dự kiến được xác định dựa trên
hãng vận chuyển của Shipment.

Phương thức thực tế, trường hợp ngoại lệ
và kênh hỗ trợ thay thế phải được ghi nhận
trong ComplaintHistory.

**D04-DR-34 — Tích hợp khiếu nại GHN**

CarrierSupportGateway hỗ trợ tạo ticket
và tra cứu chi tiết ticket GHN.

Việc tích hợp chỉ được thực hiện khi có
token và quyền API phù hợp.

carrierTicketId chỉ được cập nhật khi nhận được
mã ticket hợp lệ từ GHN.

Nếu chưa được cấp quyền API, giữ lại ticket
VietGo và chuyển CSKH xử lý qua kênh phù hợp.

**D04-DR-35 — Xử lý khiếu nại GHTK**

CSKH chuyển tiếp yêu cầu qua kênh hỗ trợ
chính thức của GHTK.

Hệ thống ghi nhận kênh liên hệ, thời gian,
nội dung trao đổi và mã tham chiếu nếu có.

Không giả định endpoint API khiếu nại GHTK
khi chưa có tài liệu xác minh.

Không tự tạo carrierTicketId cho GHTK.

**D04-DR-36 — Xử lý lỗi chuyển tiếp**

Nếu xác định chuyển tiếp thất bại,
forwardingStatus được cập nhật FAILED.

Nếu timeout hoặc chưa xác định được kết quả,
forwardingStatus được cập nhật UNKNOWN.

Không đánh dấu SENT khi chưa có căn cứ.

Không tự động gửi lại yêu cầu UNKNOWN
trước khi tra cứu hoặc xác minh kết quả.

Việc chuyển tiếp lỗi không làm mất ticket VietGo.

**D04-DR-37 — Quản lý chứng từ**

Một Complaint có thể chứa nhiều ComplaintEvidence.

Mỗi chứng từ phải liên kết với đúng Complaint
và người tải lên có quyền hợp lệ.

Hệ thống kiểm tra:

- Tên tệp và MIME type.
- Kích thước tệp.
- Định dạng được phép.
- Quyền truy cập chứng từ.

storageKey là khóa lưu trữ riêng tư và duy nhất,
không phải URL công khai.

checksumSha256 được lưu khi có.

**D04-DR-38 — Lịch sử xử lý khiếu nại**

ComplaintHistory ghi nhận các sự kiện
trong suốt vòng đời khiếu nại.

Thông tin gồm:

- actorUserId: Người thực hiện, nếu có.
- actorType: Loại tác nhân.
- eventType: Loại sự kiện.
- fromStatus: Trạng thái trước.
- toStatus: Trạng thái sau.
- message: Nội dung ghi nhận.
- eventMetadata: Dữ liệu bổ sung.
- occurredAt: Thời điểm xảy ra.

actorUserId có thể để trống đối với sự kiện
hệ thống hoặc callback hãng đã được xác minh.

fromStatus và toStatus có thể để trống
đối với sự kiện không thay đổi trạng thái.

Không lưu token hoặc thông tin bí mật
của hãng trong eventMetadata.

**D04-DR-39 — Chống trùng callback và phản hồi**

Callback GHN hoặc phản hồi từ hãng
phải được kiểm tra nguồn và tính hợp lệ.

Các sự kiện lặp phải được xử lý chống trùng
trước khi lưu lịch sử và cập nhật trạng thái.

Việc lưu lịch sử và cập nhật dữ liệu liên quan
cần bảo đảm tính nhất quán.

**D04-DR-40 — Giải quyết và đóng khiếu nại**

CSKH chỉ cập nhật RESOLVED hoặc REJECTED
khi có kết quả xử lý phù hợp.

Khi xác nhận hoàn tất, ticket được chuyển CLOSED.

Các mốc resolvedAt và closedAt được cập nhật
theo sự kiện xử lý tương ứng.

Không xóa lịch sử chỉ vì ticket đã đóng.

**D04-DR-41 — Độc lập với trạng thái vận chuyển**

ComplaintStatus, ForwardingStatus,
BookingStatus, ShipmentStatus và trạng thái COD
là các khái niệm nghiệp vụ riêng biệt.

Không tự đóng khiếu nại khi vận đơn DELIVERED.

Không tự thay đổi trạng thái vận đơn hoặc COD
chỉ vì khiếu nại đã được giải quyết.

**D04-DR-42 — Giới hạn và bảo mật**

VietGo không tự động bồi thường,
không trực tiếp xử lý tài chính khiếu nại
và không cam kết kết quả thay hãng vận chuyển.

Mọi thao tác tạo, xem, phân công, chuyển tiếp,
bổ sung chứng từ và cập nhật trạng thái
phải được kiểm tra quyền ở backend.

## 4. UML Relationships

### 4.1. Association

Association biểu diễn mối liên hệ giữa các thực thể.

| Class A | Class B | Multiplicity A – B | Tên quan hệ |
|---|---|---|---|
| User | RateRequest | 1 – 0..* | creates |
| Carrier | CarrierService | 1 – 0..* | provides |
| CarrierService | Rate | 1 – 0..* | offered in |
| User | Shipment | 1 – 0..* | owns |
| Rate | Shipment | 1 – 0..1 | selected for |
| User | ShipmentTemplate | 1 – 0..* | owns |
| ShipmentTemplate | RepeatPlan | 1 – 0..* | used by |
| User | RepeatPlan | 1 – 0..* | creates |
| User | Complaint | 1 – 0..* | submits |
| Shipment | Complaint | 1 – 0..* | has complaints |
| User | Complaint | 0..1 – 0..* | handles |
| User | ComplaintEvidence | 1 – 0..* | uploads |
| User | ComplaintHistory | 0..1 – 0..* | performs |

Quan hệ submits và handles giữa User và Complaint
biểu diễn hai vai trò khác nhau:

- submits: Người gửi tạo khiếu nại.
- handles: Người được phân công xử lý khiếu nại.

Một Complaint phải có người tạo nhưng có thể
chưa được phân công người xử lý.

### 4.2. Composition

Composition biểu diễn quan hệ sở hữu thành phần.

| Class chủ | Class thành phần | Multiplicity | Tên quan hệ |
|---|---|---|---|
| RateRequest | Parcel | 1 – 0..1 | has |
| Parcel | ParcelItem | 1 – 0..* | contains |
| RateRequest | QuoteAttempt | 1 – 0..* | logs |
| QuoteAttempt | Rate | 1 – 0..* | returns |
| Shipment | BookingAttempt | 1 – 0..* | records |
| Shipment | TrackingEvent | 1 – 0..* | has history |
| RepeatPlan | RepeatOccurrence | 1 – 0..* | schedules |
| Complaint | ComplaintEvidence | 1 – 0..* | has evidence |
| Complaint | ComplaintHistory | 1 – 0..* | records history |

Hình thoi đen được đặt tại class chủ.

Composition trong mô hình đối tượng không đồng nghĩa
với việc tự động xóa dữ liệu lịch sử hoặc chứng từ
trong cơ sở dữ liệu.

Việc lưu giữ và xóa dữ liệu phải tuân theo
chính sách lưu trữ và ràng buộc của hệ thống.

### 4.3. Directed Association

| Class nguồn | Class đích | Multiplicity nguồn – đích | Tên quan hệ |
|---|---|---|---|
| QuoteAttempt | Carrier | 0..* – 1 | for |
| Shipment | ShipmentStatus | 0..* – 0..1 | current status |
| TrackingEvent | ShipmentStatus | 0..* – 0..1 | mapped to |
| RepeatOccurrence | Shipment | 0..1 – 0..1 | links after success |
| RepeatOccurrence | RateRequest | 0..* – 0..1 | re-quotes via |

Mỗi RepeatOccurrence có thể tham chiếu
tối đa một RateRequest tại một thời điểm.

Một RateRequest có thể được tham chiếu bởi
nhiều RepeatOccurrence theo cardinality của D03.

Mỗi RepeatOccurrence có thể liên kết tối đa
một Shipment và chỉ sau khi booking thành công.

### 4.4. Dependency

Dependency biểu diễn sự phụ thuộc giữa các
thành phần xử lý nghiệp vụ.

| Class nguồn | Class đích | Tên quan hệ |
|---|---|---|
| QuoteService | CarrierAdapter | uses |
| ShipmentService | CarrierAdapter | uses |
| TrackingService | CarrierAdapter | uses |
| RepeatBoxService | RepeatPlan | manages |
| RepeatBoxService | RepeatOccurrence | creates |
| CarrierAdapter | BookingResult | returns |
| ComplaintService | Complaint | manages |
| ComplaintService | ComplaintRepository | uses |
| ComplaintService | CarrierSupportGateway | forwards via |
| ComplaintRepository | Complaint | persists |

Dependency được biểu diễn bằng đường nét đứt
với đầu mũi tên mở hướng đến thành phần được sử dụng.

Không gắn multiplicity cho quan hệ Dependency.

### 4.5. Realization

| Class triển khai | Interface |
|---|---|
| GHNAdapter | CarrierAdapter |
| GHTKAdapter | CarrierAdapter |

Realization được biểu diễn bằng đường nét đứt
và tam giác rỗng hướng đến interface.

### 4.6. Quy tắc multiplicity

| Ký hiệu | Ý nghĩa |
|---|---|
| 1 | Đúng một đối tượng |
| 0..1 | Không có hoặc có tối đa một đối tượng |
| 0..* | Không có hoặc có nhiều đối tượng |

Multiplicity của các Association và Composition
được đối chiếu với khóa ngoại, tính nullable
và ràng buộc unique trong schema.dbml.

## 5. Thiết kế tích hợp CarrierAdapter

### 5.1. Hợp đồng phương thức

CarrierAdapter, GHNAdapter và GHTKAdapter
sử dụng các chữ ký phương thức thống nhất:

| Phương thức | Kiểu trả về | Trách nhiệm |
|---|---|---|
| getRates(request: RateRequest) | List<Rate> | Lấy báo giá |
| createBooking(s: Shipment) | BookingResult | Tạo vận đơn |
| findBooking(reference: String) | BookingResult? | Xác minh kết quả booking |
| getTracking(code: String) | List<TrackingEvent> | Lấy dữ liệu tracking |

Các phương thức trên là hợp đồng tích hợp nội bộ
của VietGo, không phải tên endpoint trực tiếp của hãng.

Khả năng thực thi phụ thuộc vào API,
quyền truy cập và dữ liệu mà hãng cung cấp.

Đối với findBooking, nếu không đủ khả năng
xác minh kết quả qua API, hệ thống phải giữ
trạng thái UNKNOWN và sử dụng phương án
xác minh phù hợp; không tự kết luận FAILED.

### 5.2. BookingResult

BookingResult bao gồm:

- status: BookingStatus.
- carrierTrackingCode: String?
- carrierReference: String?

DTO được sử dụng để chuẩn hóa kết quả tạo vận đơn
từ các hãng vận chuyển.

### 5.3. CarrierSupportGateway

CarrierSupportGateway được tách khỏi CarrierAdapter
để hỗ trợ quy trình khiếu nại P1.

| Phương thức | Trách nhiệm |
|---|---|
| submitGHNTicket | Gửi yêu cầu tạo ticket GHN |
| getGHNTicketDetail | Tra cứu ticket GHN |
| recordManualForward | Ghi nhận việc chuyển tiếp thủ công |
| syncSupportResult | Đồng bộ kết quả hỗ trợ |

Giá trị null của submitGHNTicket không đủ
để kết luận yêu cầu đã thất bại hay chưa.

Kết quả chuyển tiếp phải được xác định dựa trên
phản hồi, lỗi và quá trình xác minh thực tế.

Việc phản hồi bổ sung và tiếp nhận callback GHN
thuộc nghiệp vụ UC-06, được triển khai khi có
quyền API và cấu hình tích hợp phù hợp.

Không bổ sung phương thức gọi API khiếu nại GHTK
khi chưa có tài liệu API được xác minh.

## 6. Mapping giữa Class Diagram và ERD D03

### 6.1. Mapping thực thể và bảng dữ liệu

| Class | Bảng D03 | Phạm vi |
|---|---|---|
| User | users | P0 |
| RateRequest | rate_requests | P0 |
| Parcel | parcels | P0 |
| ParcelItem | parcel_items | P0 |
| Carrier | carriers | P0 |
| CarrierService | carrier_services | P0 |
| QuoteAttempt | quote_attempts | P0 |
| Rate | rates | P0 |
| ShipmentStatus | shipment_statuses | P0 |
| Shipment | shipments | P0 |
| BookingAttempt | booking_attempts | P0 |
| TrackingEvent | tracking_events | P0 |
| ShipmentTemplate | shipment_templates | P1 |
| RepeatPlan | repeat_plans | P1 |
| RepeatOccurrence | repeat_occurrences | P1 |
| Complaint | complaint_tickets | P1 |
| ComplaintEvidence | complaint_evidence | P1 |
| ComplaintHistory | complaint_history | P1 |

D03 gồm 18 bảng và 27 quan hệ dữ liệu.

D04 gồm 18 class thực thể tương ứng với các bảng,
cùng với các service, adapter, repository, gateway,
DTO, interface và enum phục vụ thiết kế phần mềm.

Các thành phần xử lý không bắt buộc phải
tương ứng với một bảng cơ sở dữ liệu riêng.

### 6.2. Quy ước ánh xạ kiểu dữ liệu

| D03 | D04 | Ý nghĩa |
|---|---|---|
| bigint | Long | ID số, số tiền VND, kích thước tệp |
| int | Integer | Số lượng, trọng lượng, số ngày |
| varchar / text | String | Dữ liệu văn bản |
| decimal | Decimal | Kích thước kiện hàng |
| boolean | Boolean | Giá trị đúng hoặc sai |
| timestamp | DateTime | Thời điểm |
| date | Date | Ngày |
| jsonb | JSON | Snapshot và metadata |
| varchar có tập giá trị ràng buộc | Enum hoặc String | Trạng thái và phân loại |

Các định danh số và khóa ngoại tương ứng
được thống nhất sử dụng Long thay cho UUID.

ShipmentStatus sử dụng statusCode: String
làm định danh nghiệp vụ.

Dấu ? biểu diễn thuộc tính có thể nhận null.

Tên thuộc tính D04 sử dụng camelCase,
trong khi tên cột D03 sử dụng snake_case.

Class Diagram tập trung vào các thuộc tính
nghiệp vụ chính, không sao chép toàn bộ cột
kỹ thuật và lưu trữ của ERD.

### 6.3. Mapping Complaint

| Thuộc tính D04 | Cột D03 |
|---|---|
| complaintId | complaint_id |
| shipmentId | shipment_id |
| createdByUserId | created_by_user_id |
| assignedToUserId | assigned_to_user_id |
| complaintCode | complaint_code |
| category | category |
| subject | subject |
| description | description |
| status | status |
| forwardingMethod | forwarding_method |
| forwardingStatus | forwarding_status |
| carrierTicketId | carrier_ticket_id |
| carrierReference | carrier_reference |
| idempotencyKey | idempotency_key |
| lastForwardedAt | last_forwarded_at |
| resolvedAt | resolved_at |
| closedAt | closed_at |
| createdAt | created_at |
| updatedAt | updated_at |

### 6.4. Mapping ComplaintEvidence

| Thuộc tính D04 | Cột D03 |
|---|---|
| evidenceId | evidence_id |
| complaintId | complaint_id |
| uploadedByUserId | uploaded_by_user_id |
| fileName | file_name |
| mimeType | mime_type |
| fileSizeBytes | file_size_bytes |
| storageKey | storage_key |
| checksumSha256 | checksum_sha256 |
| evidenceNote | evidence_note |
| uploadedAt | uploaded_at |

### 6.5. Mapping ComplaintHistory

| Thuộc tính D04 | Cột D03 |
|---|---|
| historyId | history_id |
| complaintId | complaint_id |
| actorUserId | actor_user_id |
| actorType | actor_type |
| eventType | event_type |
| fromStatus | from_status |
| toStatus | to_status |
| message | message |
| eventMetadata | event_metadata |
| occurredAt | occurred_at |

### 6.6. Các ràng buộc dữ liệu quan trọng

| Thành phần | Ràng buộc |
|---|---|
| Parcel.rateRequestId | Unique; mỗi yêu cầu có tối đa một kiện |
| Shipment.bookingKey | Unique; chống booking trùng |
| Shipment.rateId | Unique; mỗi Rate gắn tối đa một Shipment |
| RepeatOccurrence | Unique theo repeatPlanId và scheduledFor |
| RepeatOccurrence.shipmentId | Nullable và unique |
| Complaint.complaintCode | Unique |
| Complaint.idempotencyKey | Unique |
| Complaint.assignedToUserId | Nullable |
| Complaint.carrierTicketId | Nullable |
| Complaint | Unique theo forwardingMethod và carrierTicketId khi có mã ticket |
| ComplaintEvidence.storageKey | Unique |
| ComplaintHistory.actorUserId | Nullable |
| ComplaintHistory.fromStatus | Nullable |
| ComplaintHistory.toStatus | Nullable |

Các ràng buộc khóa ngoại ghép và ràng buộc
chi tiết được thực hiện theo schema.dbml của D03.

## 7. Traceability — Bảng truy vết yêu cầu

### 7.1. Truy vết D01 và D02

Bảng sau sử dụng các mã yêu cầu chính thức
được tham chiếu trong đặc tả Use Case D02.

| UC | SI | BR | UR | FR | NFR | AC |
|---|---|---|---|---|---|---|
| UC-01 | SI-02–SI-05 | BR-01, BR-02, BR-03, BR-06 | UR-02, UR-03, UR-04, UR-09 | FR-01, FR-02, FR-03, FR-08 | NFR-01, NFR-03, NFR-04, NFR-05 | AC-01–AC-04, AC-08 |
| UC-02 | SI-01, SI-06 | BR-03 | UR-02, UR-05, UR-09 | FR-01, FR-04, FR-08 | NFR-01–NFR-05 | AC-01, AC-05, AC-09 |
| UC-03 | SI-07, SI-09 | BR-01, BR-04 | UR-06, UR-07 | FR-05, FR-06 | NFR-01, NFR-02, NFR-04, NFR-05 | AC-06, AC-09 |
| UC-04 | SI-08 | BR-05 | UR-08 | FR-07 | NFR-02, NFR-04 | AC-07, AC-09 |
| UC-05 | SI-13 | BR-08 | UR-11–UR-14 | FR-09, FR-10 | NFR-02, NFR-03, NFR-04 | AC-10–AC-16 |
| UC-06 | SI-14 | BR-09 | UR-15–UR-17 | FR-11–FR-14 | NFR-06–NFR-08 | AC-17–AC-23 |

### 7.2. Truy vết Use Case và Class Diagram

| Use Case | Class chính | Domain Rules |
|---|---|---|
| UC-01 | RateRequest, Parcel, ParcelItem, QuoteAttempt, Rate, QuoteService, CarrierAdapter | D04-DR-01–06 |
| UC-02 | Shipment, Rate, BookingAttempt, ShipmentService, CarrierAdapter, BookingResult | D04-DR-07–11 |
| UC-03 | Shipment, TrackingEvent, ShipmentStatus, TrackingService | D04-DR-12–16 |
| UC-04 | Shipment, TrackingService | D04-DR-17–19 |
| UC-05 | ShipmentTemplate, RepeatPlan, RepeatOccurrence, RepeatBoxService | D04-DR-20–25 |
| UC-06 | Complaint, ComplaintEvidence, ComplaintHistory, ComplaintService, ComplaintRepository, CarrierSupportGateway | D04-DR-26–42 |

### 7.3. Truy vết chi tiết UC-06

| Nhóm nghiệp vụ | Thành phần D04 | Domain Rules |
|---|---|---|
| Tạo ticket | Complaint, ComplaintService, ComplaintRepository | D04-DR-26–29 |
| Phân công và xử lý | User, Complaint, ComplaintService | D04-DR-30–31 |
| Chuyển tiếp hãng | Complaint, CarrierSupportGateway | D04-DR-32–36 |
| Quản lý chứng từ | ComplaintEvidence, ComplaintRepository | D04-DR-37 |
| Lịch sử và callback | ComplaintHistory, ComplaintRepository, CarrierSupportGateway | D04-DR-38–39 |
| Giải quyết và đóng ticket | Complaint, ComplaintService | D04-DR-40–41 |
| Bảo mật và giới hạn | User, ComplaintService, ComplaintEvidence | D04-DR-42 |

Chuỗi truy vết chính thức của UC-06:

SI-14 → BR-09 → UR-15–UR-17 → FR-11–FR-14
→ NFR-06–NFR-08 → AC-17–AC-23 → UC-06.

Các thành phần thiết kế liên quan:

- BPMN: WF-03.
- Sequence Diagram: SEQ-03.
- Class Diagram: D04 Complaint Module.
- ERD: complaint_tickets, complaint_evidence,
  complaint_history.

## 8. Quy ước trình bày UML

Class Diagram sử dụng phong cách trắng đen
và phân chia package theo phạm vi nghiệp vụ.

Các quy ước:

- Dấu - biểu diễn thành phần private.
- Dấu + biểu diễn thành phần public.
- Association sử dụng đường liền.
- Composition sử dụng đường liền và hình thoi đen.
- Directed Association sử dụng đường liền có hướng.
- Dependency sử dụng đường nét đứt và mũi tên mở.
- Realization sử dụng đường nét đứt và tam giác rỗng.
- Multiplicity biểu diễn số lượng đối tượng tham gia.
- Class sử dụng PascalCase.
- Thuộc tính và phương thức sử dụng camelCase.
- Stereotype service, adapter, repository, gateway
  và DTO thể hiện trách nhiệm thiết kế tương ứng.

## 9. Deliverables

Thư mục D04 trên GitHub:

- domain-class.puml: Mã nguồn PlantUML.
- domain-class.png: Hình ảnh Class Diagram.
- domain-rules.md: Quy tắc nghiệp vụ và bảng truy vết.

![Class Diagram VietGo](domain-class.png)

*Hình 1. Class Diagram tổng thể của hệ thống VietGo.*

File PUML và PNG phải thống nhất về thành phần,
thuộc tính, phương thức và quan hệ nghiệp vụ.

Bố cục hiển thị có thể khác nhau do cơ chế
tự động sắp xếp của PlantUML.

## 10. Tài liệu tham chiếu

- [D01 — Scope](../D01-requirements/scope.md)
- [D01 — Requirements](../D01-requirements/requirements.md)
- [D01 — Traceability](../D01-requirements/traceability.xlsx)
- [D02 — Use Case Specifications](../D02-use-cases/usecase-specifications.md)
- [D03 — Database Schema](../D03-data/schema.dbml)
- [D04 — Class Diagram Source](domain-class.puml)

## 11. Kết luận

Class Diagram D04 mô tả các thực thể nghiệp vụ,
dịch vụ ứng dụng, thành phần tích hợp hãng vận chuyển
và các chức năng mở rộng P1 của VietGo.

Complaint Module hỗ trợ tiếp nhận, phân công,
chuyển tiếp, theo dõi và lưu lịch sử khiếu nại,
đồng thời phân biệt rõ trạng thái xử lý khiếu nại
với trạng thái chuyển tiếp sang hãng vận chuyển.

Thiết kế sử dụng chung mô hình khiếu nại cho GHN
và GHTK, với phương thức tích hợp phù hợp từng hãng.

Các kiểu dữ liệu, quan hệ và multiplicity được
đối chiếu với D03. Các trạng thái nghiệp vụ và mã
truy vết được đối chiếu với D01 và D02.

Việc triển khai thực tế phải tuân theo các ràng buộc
dữ liệu, phân quyền, hợp đồng tích hợp và khả năng
API đã được xác minh của từng hãng.
