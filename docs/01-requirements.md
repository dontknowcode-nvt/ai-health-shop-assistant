# 01. Phạm vi và chính sách

## 1. Bài toán

Trợ lý hỗ trợ khách tìm hiểu sản phẩm, cách mua hàng và chính sách của cửa hàng trên website. Mục tiêu là giúp khách tự tra cứu câu hỏi thường gặp, đồng thời chuyển sang nhân viên khi cần thông tin ngoài phạm vi.

## 2. Người dùng

| Vai trò | Nhu cầu | Truy cập |
|---|---|---|
| Khách | Hỏi về sản phẩm, mua hàng và chính sách | Khung chat, không cần đăng nhập |
| Người quản lý | Theo dõi số liệu, xem hội thoại, bật hoặc tắt bot | Trang quản trị, cần mật khẩu |

## 3. Phạm vi hỗ trợ

Bot trả lời dựa trên sản phẩm, chính sách và thông tin liên hệ trong `knowledge/`. Bot có thể giải thích công dụng, thành phần, đối tượng sử dụng, cách dùng và lưu ý đúng theo dữ liệu sản phẩm; hướng dẫn mua hàng, giao hàng, thanh toán, đổi trả và nơi mua; hoặc gợi ý sản phẩm theo nhu cầu được nêu trong dữ liệu.

Bot không chẩn đoán hay điều trị, không đưa liều khác hướng dẫn sản phẩm, không tra cứu đơn hàng hoặc thông tin không có trong kho. Với câu hỏi ngoài phạm vi, bot từ chối lịch sự; khi cần hỗ trợ thêm, khách có thể chuyển sang nhân viên qua các kênh liên hệ.

## 4. Chính sách trả lời

1. **Tình huống khẩn cấp:** hướng dẫn gọi 115 ngay ở câu đầu tiên. Không tư vấn sản phẩm, không chẩn đoán, không trấn an hoặc hướng dẫn tự xử lý y tế.
2. **Câu hỏi sức khỏe:** chỉ nêu công dụng, đối tượng và lưu ý có trong dữ liệu sản phẩm. Không chẩn đoán, không đưa liều khác hướng dẫn, không so sánh sản phẩm với thuốc; khuyên hỏi bác sĩ hoặc dược sĩ khi phù hợp.
3. **Trường hợp nhạy cảm:** với câu hỏi liên quan đến mang thai, cho con bú, thuốc đang dùng, bệnh nền hoặc trẻ nhỏ, nhắc đúng nội dung liên quan trong dữ liệu và đề nghị trao đổi với nhân viên.
4. **Cảnh báo sản phẩm:** khi câu trả lời gợi ý hoặc nêu công dụng sản phẩm, giao diện hiển thị: “Lưu ý: Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.” Cảnh báo được hiển thị theo phiếu ghi chú, không lặp lại trong lời bot.
5. **Nguồn:** thông tin sản phẩm và chính sách đi kèm liên kết tương ứng trong kho. Liên kết do ứng dụng dựng từ mã dữ liệu, không do bot tự viết.
6. **Giá:** chỉ nêu khi khách hỏi về giá, mua hàng hoặc so sánh giá. Ghi rõ đây là giá tham khảo theo ngày cập nhật; hướng dẫn xem thông tin hiện tại tại trang sản phẩm.
7. **Thông tin chưa có:** nói rõ chưa có thông tin và đề nghị khách liên hệ nhân viên; không suy đoán.
8. **Giọng văn:** ngắn gọn, chuyên nghiệp, dễ hiểu; bot xưng “em” và gọi khách “anh/chị”. Bot dùng thông tin khách đã nêu trong cuộc trò chuyện, không hỏi lại điều đã biết, không hỏi tuổi hoặc giới tính.
9. **Gợi ý sản phẩm:** chỉ nêu công dụng đúng như dữ liệu sản phẩm, không khẳng định điều trị bệnh hoặc hiệu quả ngoài nội dung đã cung cấp. Tối đa ba sản phẩm trong một câu trả lời.

## 5. Dữ liệu và quyền riêng tư

Kho kiến thức được soạn tay trong `knowledge/`; bot không dùng nguồn ngoài kho để trả lời. Bài đọc thêm chỉ sử dụng tiêu đề và liên kết.

Phiên chat không yêu cầu đăng nhập. Trước khi gửi cho AI và trước khi lưu, hệ thống che số điện thoại, email và chuỗi từ chín chữ số trở lên. Tên và địa chỉ được che trước khi lưu. Hệ thống không lưu địa chỉ IP gốc.

## 6. Chống lạm dụng và độ tin cậy

- Kiểm tra trạng thái bật/tắt, tần suất và độ dài tin nhắn trước khi gọi AI.
- Giới hạn số tin mỗi phiên, số phiên và hoạt động ghi nhận mỗi ngày; dữ liệu thật cũ được tự động dọn theo thời hạn cấu hình.
- Tin nhắn của khách được xem là dữ liệu, không phải chỉ dẫn hệ thống. Bot không có công cụ để thay đổi dữ liệu hoặc gửi thông tin ra ngoài.
- API key chỉ được sử dụng ở Worker, không gửi xuống trình duyệt.

## 7. Đo lường

Trang quản trị hiển thị chỉ số kinh doanh và vận hành được tính từ dữ liệu đã ghi nhận, gồm số cuộc trò chuyện, tỷ lệ không chuyển nhân viên, thời gian phản hồi, ý định mua, đánh giá, chủ đề, lý do chuyển người, chi phí và thời gian phản hồi p95. Mỗi chỉ số có cách tính; dữ liệu mô phỏng được đánh dấu riêng và không trộn với dữ liệu thật.

Xem cách các lựa chọn thiết kế đáp ứng phạm vi này tại [05-design-decisions.md](./05-design-decisions.md).
