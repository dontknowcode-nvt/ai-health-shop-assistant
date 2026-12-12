# 05. Lựa chọn thiết kế

## 1. Bài toán và phạm vi

Trợ lý hỗ trợ khách tìm hiểu sản phẩm và chính sách của cửa hàng trên website. Câu trả lời chỉ dựa trên nội dung trong kho kiến thức để giới hạn thông tin bot có thể đưa ra.

## 2. Cách đưa kiến thức vào câu trả lời

Toàn bộ kho kiến thức hiện được đưa vào prompt; chưa dùng RAG (cách tìm và lấy riêng những tài liệu liên quan). Cấu trúc kho được tách khỏi phần điều phối để có thể chuyển sang truy xuất theo nhiều bước khi lượng nội dung tăng.

## 3. Model

Ứng dụng dùng Claude Haiku 5.5 và cho phép đổi model bằng cấu hình. Mức suy nghĩ thích ứng được đặt thấp để cân bằng tốc độ và chất lượng; chữ đầu tiên thường xuất hiện sau khoảng 2,5 giây trong các lượt đo.

## 4. Hạ tầng

Cloudflare Workers phục vụ API và trang web; D1 lưu dữ liệu; giao diện dùng HTML, CSS và JavaScript thuần. Một cơ sở dữ liệu giúp vận hành gọn, còn các phần dữ liệu và xử lý được tách theo chức năng.

## 5. Phiếu ghi chú và liên kết

Claude điền phiếu có cấu trúc để ứng dụng phân loại câu hỏi, chọn nguồn và xác định việc cần chuyển người. Code dựng liên kết từ mã trong kho kiến thức, nên model không tự tạo URL.

## 6. Chuyển người

Khách có thể chọn liên hệ qua các nút và liên kết tới kênh của cửa hàng, kèm phần tóm tắt khi cần. Ứng dụng không kết nối API nhắn tin và không cung cấp khung chat trực tiếp cho nhân viên.

## 7. Quyền riêng tư

Phiên chat dùng mã ẩn danh; hệ thống che thông tin định danh theo nhiều lớp trước khi gửi AI hoặc lưu, đồng thời không lưu IP gốc. Nội dung sức khỏe sau khi tách khỏi danh tính được giữ để hiểu các chủ đề khách quan tâm.

## 8. Chính sách trả lời

Tình huống khẩn cấp được hướng dẫn gọi 115 trước tiên; câu hỏi nhạy cảm được hướng tới nhân viên hoặc chuyên gia phù hợp. Ghi chú “không phải là thuốc” do giao diện hiển thị, giá chỉ nêu khi được hỏi, và bot dùng thông tin khách đã cung cấp trong hội thoại.

## 9. Dashboard

Dashboard tách chỉ số kinh doanh và vận hành, chỉ hiển thị những dữ liệu có thể tính từ bản ghi. Mỗi chỉ số có cách tính; dữ liệu mô phỏng dùng câu trả lời đã ghi nhận của bot và được tách khỏi dữ liệu thật.

## 10. Giao diện quản trị

Ứng dụng không hiển thị nút cho chức năng chưa được triển khai; nội dung liên quan được ghi rõ là “Giai đoạn 2”. Trang quản trị gồm tổng quan, hội thoại, kho kiến thức và cài đặt; kho kiến thức chỉ cho xem.

## 11. Chi phí và lạm dụng

Giới hạn theo phiên, IP và toàn hệ thống giúp kiểm soát lượng sử dụng; dữ liệu thật cũ được dọn theo thời hạn cấu hình. Trần ngày cũng giới hạn lượng đọc và ghi database khi có lưu lượng bất thường.

## 12. Kiểm thử

Bộ kiểm thử ưu tiên các lỗi có thể ảnh hưởng đến khách hàng, như tình huống khẩn cấp, dữ liệu cá nhân, liên kết và phiếu ghi chú. Kết quả được trình bày thành hai phần: cổng an toàn dựa trên kiểm tra bằng code và điểm chất lượng câu trả lời, không đặt ngưỡng cho điểm chất lượng.
