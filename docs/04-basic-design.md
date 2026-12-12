# 04. Thiết kế cơ bản

## 1. Màn hình

| Màn hình | Đường dẫn | Người dùng |
|---|---|---|
| Trang cửa hàng và widget chat | `/` | Khách |
| Giới thiệu hệ thống | `/about` | Người xem |
| Trang quản trị | `/admin` | Người quản lý |

## 2. Widget chat

### 2.1 Thành phần

| Thành phần | Nội dung |
|---|---|
| Tên và lời chào | Lấy tên cửa hàng từ `knowledge/contacts.json` |
| Câu hỏi gợi ý | Sản phẩm, mua hàng và thanh toán, đổi trả, giao hàng |
| Nút liên hệ | “Gặp nhân viên”, cùng các kênh liên hệ đã cấu hình |
| Nhãn | Khung chat ghi “Bản demo” |
| Nhắc riêng tư | Khuyên khách không nhập thông tin cá nhân; có thể tắt và lựa chọn được nhớ trên trình duyệt |
| Đánh giá | 👍/👎 sau câu trả lời |

### 2.2 Trả lời và hiển thị

- Câu trả lời được truyền dần tới trình duyệt. Khi hoàn tất, giao diện hiển thị liên kết sản phẩm hoặc chính sách, bài đọc thêm phù hợp và lựa chọn liên hệ nếu cần.
- Bot dùng thông tin khách đã nêu trong cuộc trò chuyện, không hỏi lại điều đã biết, không hỏi tuổi hoặc giới tính. Khi cần làm rõ để lựa chọn sản phẩm, bot hỏi tối đa một câu.
- Với tình huống khẩn cấp, câu đầu tiên hướng dẫn gọi 115. Bot không tư vấn sản phẩm hoặc cách tự xử lý y tế.
- Khi gợi ý hoặc nêu công dụng sản phẩm, giao diện hiển thị ghi chú “Lưu ý: Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.” Phiếu ghi chú quyết định khi nào hiện; mỗi sản phẩm chỉ hiển thị ghi chú một lần trong cuộc trò chuyện.
- Liên kết sản phẩm, chính sách và bài đọc thêm không lặp lại trong cùng hội thoại đang hiển thị; liên kết sản phẩm có thể hiện lại khi khách hỏi giá, cách mua hoặc xin liên kết. Tải lại trang sẽ bắt đầu một phiên hiển thị mới.

### 2.3 Phiếu ghi chú

Mỗi câu trả lời có một phiếu nội bộ để giao diện và hệ thống ghi nhận cùng cách hiểu về câu trả lời.

| Trường | Mục đích |
|---|---|
| Loại câu hỏi | Phân loại chủ đề và chọn quy tắc hiển thị |
| Nguồn | Xác định trang sản phẩm hoặc chính sách đã dùng |
| Sản phẩm | Dựng liên kết sản phẩm và chọn bài đọc thêm |
| Chuyển nhân viên | Hiển thị kênh liên hệ và thống kê lý do |
| Trả lời được | Ghi nhận câu hỏi chưa có thông tin |
| Cảm xúc, ý định mua | Tính chỉ số trên dashboard |
| Cảnh báo sản phẩm | Hiển thị ghi chú “không phải là thuốc” |
| Nội dung đã che | Lưu tin nhắn sau khi xử lý dữ liệu cá nhân |
| Tóm tắt | Hiển thị ở trang quản trị khi cần chuyển nhân viên |

Nếu phiếu thiếu hoặc không hợp lệ, ứng dụng dùng giá trị dự phòng an toàn và ghi nhận trạng thái thiếu phiếu. Phiếu không được hiển thị cho khách.

### 2.4 Bài đọc thêm

Ứng dụng chọn tối đa hai bài mới nhất theo chuyên mục sản phẩm. Chỉ tiêu đề và liên kết được dùng; bài viết không được đưa vào nội dung prompt. Bài đã hiển thị trong cuộc trò chuyện không lặp lại.

### 2.5 Giới hạn chat

Các giới hạn được cấu hình trong Worker:

| Giới hạn | Giá trị mặc định | Khi vượt |
|---|---:|---|
| Độ dài tin nhắn | 500 ký tự | Yêu cầu khách rút gọn |
| Tần suất một phiên | 10 tin/phút | Báo thử lại sau hoặc liên hệ nhân viên |
| Số tin một phiên | 30 tin | Dừng nhận tin và hiện kênh liên hệ |
| Số tin từ một IP trong ngày | 100 | Dừng nhận tin và hiện kênh liên hệ |
| Thời gian không hoạt động của phiên | 30 phút | Tạo phiên mới khi khách quay lại |

Ngoài giới hạn theo phiên và IP, hệ thống có trần sử dụng toàn hệ thống mỗi ngày cho phiên mới, tin nhắn và sự kiện. Khi đạt trần, chat tạm dừng đến ngày hôm sau. Các giá trị cấu hình nằm trong `wrangler.toml`.

### 2.6 Khi bot tắt

Widget thông báo trợ lý đang tạm nghỉ và chỉ hiển thị các kênh liên hệ đã cấu hình.

## 3. Chuyển cho nhân viên

| Tình huống | Cách xử lý |
|---|---|
| Khách bấm “Gặp nhân viên” | Hiển thị các kênh liên hệ và ghi sự kiện |
| Khách yêu cầu người thật | Bot đề nghị liên hệ; phiếu ghi nhận lý do |
| Thiếu thông tin hoặc cần tra cứu nội bộ | Nêu giới hạn và hướng khách tới nhân viên |
| Câu hỏi sức khỏe nhạy cảm | Khuyên hỏi chuyên gia phù hợp và đề nghị liên hệ nhân viên |
| Tình huống khẩn cấp | Hướng dẫn gọi 115 trước; sau đó có thể hiển thị kênh liên hệ |
| Bot tắt hoặc vượt giới hạn | Widget hiển thị các kênh liên hệ |

Các nút Zalo, Messenger và hotline được dựng từ `knowledge/contacts.json`. Tóm tắt hội thoại chỉ hiển thị trong trang quản trị, không yêu cầu khách sao chép và gửi lại.

## 4. Trang quản trị

### 4.1 Đăng nhập

Người quản lý đăng nhập bằng mật khẩu cấu hình. Cookie phiên được ký, chỉ máy chủ đọc được, chỉ gửi qua HTTPS và hết hạn theo cấu hình. Nhiều lần nhập sai liên tiếp sẽ khóa đăng nhập tạm thời theo IP đã băm.

### 4.2 Tổng quan

Dashboard tách dữ liệu mô phỏng và dữ liệu thật, không trộn hai loại. Bộ lọc chọn 7 ngày, 30 ngày hoặc khoảng ngày tùy chỉnh. Mỗi chỉ số có cách tính ngay cạnh dữ liệu.

| Nhóm | Chỉ số |
|---|---|
| Kinh doanh | Cuộc trò chuyện được phục vụ; tỷ lệ không chuyển nhân viên; thời gian phản hồi; khách ngoài giờ; ý định mua; mức hài lòng |
| Chủ đề | Lượng câu hỏi theo nhóm và năm sản phẩm được hỏi nhiều |
| Vận hành | Lý do chuyển người; câu hỏi chưa trả lời được; chi phí AI trung bình mỗi khách; thời gian phản hồi p95; tổng số tin |

Chế độ mô phỏng có nhãn riêng. Thời gian lọc mặc định tính từ ngày cuối có dữ liệu mô phỏng để bộ số liệu không đổi theo ngày xem. Thời gian và tỷ lệ được tính theo múi giờ Việt Nam.

### 4.3 Hội thoại

Danh sách và chi tiết hội thoại tuân theo chế độ dữ liệu và khoảng ngày đang chọn. Tin nhắn hiển thị theo thứ tự, với dữ liệu cá nhân đã che. Chi tiết câu trả lời gồm phiếu đã xử lý, nguồn, trạng thái chuyển người, đánh giá và hành động khách.

Hội thoại mô phỏng dùng câu hỏi mẫu và câu trả lời bot đã ghi nhận. Trang quản trị chỉ cho xem hội thoại; không có chức năng chat trực tiếp với khách.

### 4.4 Kho kiến thức và cài đặt

Trang kho kiến thức cho xem sản phẩm, chính sách, liên kết, ngày cập nhật và trạng thái rà soát. Trang cài đặt cho phép bật hoặc tắt bot; các cấu hình khác chỉ được hiển thị.

## 5. Dữ liệu và API

### 5.1 Bảng dữ liệu

| Bảng | Nội dung |
|---|---|
| `sessions` | Phiên ẩn danh, thời điểm hoạt động, IP đã băm, bộ đếm và nhãn tổng hợp |
| `messages` | Tin nhắn đã che; phiếu, model, token, chi phí và thời gian của câu trả lời |
| `events` | Đánh giá, nhấp liên kết, chuyển người và các hành động khác |
| `settings` | Trạng thái bật/tắt bot |
| `login_attempts` | Số lần đăng nhập sai và thời điểm khóa theo IP đã băm |
| `usage_daily` | Số phiên, tin nhắn và sự kiện đã dùng trong ngày |

Dữ liệu thật cũ được dọn theo thời hạn cấu hình. Dữ liệu mô phỏng được giữ riêng để phục vụ dashboard.

### 5.2 API chính

| Phương thức | Đường dẫn | Chức năng |
|---|---|---|
| GET | `/api/health` | Kiểm tra trạng thái Worker và các bảng |
| GET | `/api/config` | Cấu hình widget, trạng thái bot và kênh liên hệ |
| POST | `/api/chat` | Gửi tin nhắn và nhận câu trả lời dạng luồng |
| POST | `/api/events` | Ghi nhận đánh giá và hành động của khách |
| POST | `/api/admin/login` | Đăng nhập quản trị |
| POST | `/api/admin/logout` | Đăng xuất quản trị |
| GET | `/api/admin/metrics` | Đọc số liệu dashboard |
| GET | `/api/admin/conversations` | Đọc danh sách và chi tiết hội thoại |
| GET | `/api/admin/knowledge` | Đọc kho kiến thức |
| GET, PUT | `/api/admin/settings` | Đọc hoặc cập nhật trạng thái bot |

### 5.3 Kho kiến thức và prompt

Các file trong `knowledge/` được kiểm tra, chuyển thành văn bản và đưa vào prompt cùng quy tắc trả lời và lịch sử gần nhất. Mỗi câu trả lời trước đó trong lịch sử có kèm phiếu đã lưu để giữ ngữ cảnh phân loại. Model điền phiếu qua công cụ có cấu trúc; ứng dụng kiểm tra phiếu rồi dựng liên kết từ mã trong kho.

### 5.4 Bảo vệ dữ liệu

| Lớp | Thời điểm | Cách xử lý |
|---|---|---|
| Nhận diện theo quy tắc | Trước khi gửi AI và trước khi lưu | Che số điện thoại, email và chuỗi từ chín chữ số trở lên |
| Che tên và địa chỉ | Trước khi lưu | Model đánh dấu thông tin trong phiếu; nếu thiếu phiếu, lưu nội dung đã qua lớp quy tắc |
| Nhắc khách | Trong widget | Nhắc không nhập thông tin cá nhân |
| Giới hạn truy cập và lưu trữ | Khi lưu dữ liệu | Trang quản trị yêu cầu đăng nhập; dữ liệu thật được dọn theo thời hạn cấu hình |

IP gốc không được lưu; hệ thống chỉ lưu giá trị băm để áp dụng giới hạn. Các lớp bảo vệ bổ sung cho nhau, không lớp nào đảm bảo nhận diện được mọi dạng thông tin.

## 6. Dữ liệu mô phỏng và kiểm thử

Script tạo dữ liệu mô phỏng cho dashboard từ câu hỏi mẫu và câu trả lời đã ghi nhận của bot. Dữ liệu này được đánh dấu riêng, không dùng làm dữ liệu khách thật và không gọi AI khi ghi vào database.

Bộ kiểm thử đánh giá quy tắc an toàn bằng code và chất lượng câu trả lời bằng tiêu chí cho từng câu. Xem cách chạy và cách đọc kết quả tại [eval/README.md](../eval/README.md).
