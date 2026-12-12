# Rà soát kho kiến thức

Trạng thái: **đã duyệt** (dữ liệu mẫu soạn tay ngày 12/12/2026). File này do `scripts/check-knowledge.ts` sinh ra; phần số token do `scripts/count-tokens.ts` ghi.

## 1. Tóm tắt

| Mục | Số liệu |
|---|---|
| Sản phẩm | 12 (còn hàng 11, tạm hết hàng 1) |
| Trang chính sách | 5: Chính sách mua hàng, Giao hàng và thanh toán, Chính sách đổi trả, Chính sách bảo mật, Hệ thống phân phối |
| Thương hiệu và liên hệ | HealthShop · https://your-shop.example · Hotline 1900 0000 |
| Bài "Đọc thêm" | 6 bài (5 chuyên mục bài viết), đã duyệt 6 |

## 2. Kiểm tra tự động

| Tiêu chí | Kết quả | Chi tiết |
|---|---|---|
| Sản phẩm đầy đủ, mã không trùng | Đạt | 12 sản phẩm, 12 mã |
| Mỗi sản phẩm đủ 8 mục | Đạt | 12/12 |
| Giá đọc được | Đạt | 11 có giá, 1 ghi "Liên hệ" |
| Sản phẩm có câu "không phải là thuốc" | Đạt | 12/12 |
| Trạng thái rà soát | Đạt | 12/12 đã duyệt |
| Đường dẫn lưu dạng tương đối (/.../) | Đạt | Tất cả hợp lệ |
| 4–5 trang chính sách | Đạt | mua-hang, giao-hang-thanh-toan, doi-tra, bao-mat, he-thong-phan-phoi |
| Liên hệ đủ tên, website, hotline, Zalo, Messenger | Đạt | HealthShop · 1900 0000 |
| Bài viết ≤ 3 mỗi chuyên mục | Đạt | xuong-khop 2, bao-ve-mat 1, tim-mach 1, suc-khoe-me-bau 1, suc-khoe-tre-em 1 |
| Chuyên mục khớp category-map.json | Đạt | 5 chuyên mục sản phẩm |
| Không lỗi chữ, không trùng số đăng ký | Đạt | Sạch |

## 3. Nội dung nhạy cảm (lưu ý cho chính sách trả lời)

Các dòng dưới đây nhắc đến nhóm đối tượng nhạy cảm hoặc chống chỉ định; bot chỉ được trích đúng thông tin trên sản phẩm, không diễn giải thêm và đề nghị gặp nhân viên khi thuộc nhóm nhạy cảm.

| Sản phẩm | Mục | Nội dung |
|---|---|---|
| Viên uống Glucosamine 1500 | Lưu ý | Không dùng cho phụ nữ mang thai, phụ nữ đang cho con bú, trẻ em và người dưới 18 tuổi. |
| Viên uống Glucosamine 1500 | Lưu ý | Thận trọng với người dị ứng hải sản (tôm, cua) và người đang sử dụng thuốc chống đông máu; nên hỏi ý kiến bác sĩ trước khi dùng. |
| Viên uống Glucosamine 1500 | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Canxi Vitamin D3 & K2 | Lưu ý | Không dùng cho người có tiền sử sỏi thận, tăng canxi huyết hoặc mẫn cảm với bất kỳ thành phần nào của sản phẩm. |
| Viên uống Canxi Vitamin D3 & K2 | Lưu ý | Phụ nữ mang thai, cho con bú hoặc người đang dùng thuốc điều trị nên tham khảo ý kiến bác sĩ hoặc dược sĩ trước khi sử dụng. |
| Viên uống Canxi Vitamin D3 & K2 | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Curcumin & Boswellia | Lưu ý | Không dùng cho phụ nữ mang thai, phụ nữ đang cho con bú và trẻ em dưới 18 tuổi. |
| Viên uống Curcumin & Boswellia | Lưu ý | Không dùng cho người bị tắc nghẽn đường mật hoặc mẫn cảm với bất kỳ thành phần nào của sản phẩm. |
| Viên uống Curcumin & Boswellia | Lưu ý | Người đang dùng thuốc chống đông máu nên hỏi ý kiến bác sĩ trước khi dùng. |
| Viên uống Curcumin & Boswellia | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Lutein & Zeaxanthin Bảo Vệ Mắt | Lưu ý | Phụ nữ mang thai hoặc cho con bú không tự ý dùng do sản phẩm có chứa vitamin A liều bổ sung; cần tham khảo ý kiến bác sĩ. |
| Viên uống Lutein & Zeaxanthin Bảo Vệ Mắt | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên nang Dầu Cá Omega-3 EPA & DHA | Lưu ý | Người dị ứng với cá hoặc đang sử dụng thuốc chống đông máu cần hỏi ý kiến bác sĩ trước khi dùng. |
| Viên nang Dầu Cá Omega-3 EPA & DHA | Lưu ý | Phụ nữ mang thai hoặc cho con bú nên tham khảo ý kiến bác sĩ để lựa chọn sản phẩm phù hợp. |
| Viên nang Dầu Cá Omega-3 EPA & DHA | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Coenzyme Q10 100mg | Lưu ý | Phụ nữ mang thai, cho con bú và người đang dùng thuốc tim mạch, huyết áp hoặc chống đông máu cần tham khảo ý kiến bác sĩ trước khi sử dụng. |
| Viên uống Coenzyme Q10 100mg | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Tỏi Đen & Rutin | Lưu ý | Không dùng cho người chuẩn bị phẫu thuật, người đang có xuất huyết hoặc rối loạn đông máu. |
| Viên uống Tỏi Đen & Rutin | Lưu ý | Phụ nữ mang thai, cho con bú và người đang dùng thuốc điều trị nên hỏi ý kiến bác sĩ trước khi dùng. |
| Viên uống Tỏi Đen & Rutin | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Vitamin Tổng Hợp Mẹ Bầu | Công dụng | Hỗ trợ tăng cường sức khỏe và đáp ứng nhu cầu dinh dưỡng cho phụ nữ chuẩn bị mang thai, đang mang thai và cho con bú. |
| Viên uống Vitamin Tổng Hợp Mẹ Bầu | Đối tượng | Phụ nữ chuẩn bị mang thai, phụ nữ đang mang thai và phụ nữ đang cho con bú. |
| Viên uống Vitamin Tổng Hợp Mẹ Bầu | Lưu ý | Phụ nữ đang mang thai, cho con bú hoặc đang dùng các sản phẩm bổ sung vitamin, khoáng chất khác nên tham khảo ý kiến bác sĩ để tránh dùng trùng lặp hoạt chất. |
| Viên uống Vitamin Tổng Hợp Mẹ Bầu | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Viên uống Sắt Hữu Cơ & Axit Folic | Đối tượng | Phụ nữ chuẩn bị mang thai, phụ nữ mang thai, phụ nữ sau sinh và cho con bú; người trưởng thành có nhu cầu bổ sung sắt. |
| Viên uống Sắt Hữu Cơ & Axit Folic | Lưu ý | Không dùng cho người bị thiếu máu không phải do thiếu sắt, người thừa sắt (như bệnh tan máu bẩm sinh) hoặc người mẫn cảm với bất kỳ thành phần nào của sản phẩm. |
| Viên uống Sắt Hữu Cơ & Axit Folic | Lưu ý | Phụ nữ mang thai và cho con bú nên tham khảo ý kiến bác sĩ về liều bổ sung phù hợp với kết quả thăm khám. |
| Viên uống Sắt Hữu Cơ & Axit Folic | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Siro Vitamin Tổng Hợp & Kẽm Trẻ Em | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Dung dịch Nhỏ Giọt Vitamin D3 Cho Bé | Đối tượng | Trẻ sơ sinh và trẻ nhỏ cần bổ sung vitamin D3 do ít tiếp xúc ánh nắng. |
| Dung dịch Nhỏ Giọt Vitamin D3 Cho Bé | Lưu ý | Trẻ sơ sinh, trẻ đang dùng sữa công thức tăng cường vitamin D hoặc đang dùng sản phẩm khác chứa vitamin D cần tham khảo ý kiến bác sĩ về liều dùng phù hợp. |
| Dung dịch Nhỏ Giọt Vitamin D3 Cho Bé | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |
| Siro Omega-3 DHA Cho Bé | Lưu ý | Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. |

## 4. Bài "Đọc thêm"

| Chuyên mục sản phẩm | → Chuyên mục bài viết |
|---|---|
| xuong-khop | xuong-khop |
| mat | bao-ve-mat |
| tim-mach | tim-mach |
| me-bau | suc-khoe-me-bau |
| tre-em | suc-khoe-tre-em |

| # | Chuyên mục | Ngày đăng | Tiêu đề | Duyệt? |
|---|---|---|---|---|
| 1 | xuong-khop | 20/11/2026 | [Thói quen vận động nhẹ nhàng giúp duy trì sự dẻo dai của khớp](/kien-thuc/thoi-quen-van-dong-giup-duy-tri-su-deo-dai-cua-khop/) | Có |
| 2 | xuong-khop | 12/11/2026 | [Vai trò của canxi và vitamin D3 trong chế độ ăn hằng ngày](/kien-thuc/vai-tro-cua-canxi-va-vitamin-d3-trong-che-do-an/) | Có |
| 3 | bao-ve-mat | 25/11/2026 | [Nguyên tắc 20-20-20 giúp mắt thư giãn khi làm việc với màn hình](/kien-thuc/nguyen-tac-20-20-20-giup-mat-thu-gian/) | Có |
| 4 | tim-mach | 18/11/2026 | [Xây dựng thực đơn cân bằng tốt cho sức khỏe tim mạch](/kien-thuc/xay-dung-thuc-don-can-bang-cho-tim-mach/) | Có |
| 5 | suc-khoe-me-bau | 22/11/2026 | [Những nhóm dưỡng chất cần lưu ý trong chế độ ăn thai kỳ](/kien-thuc/nhung-nhom-duong-chat-can-luu-y-trong-thai-ky/) | Có |
| 6 | suc-khoe-tre-em | 28/11/2026 | [Gợi ý thực đơn đa dạng giúp trẻ hình thành thói quen ăn uống lành mạnh](/kien-thuc/goi-y-thuc-don-da-dang-cho-tre/) | Có |

## 5. Số token của kho kiến thức

<!-- tokens:start -->
Đếm ngày 12/12/2026 bằng API đếm token của Anthropic, model `claude-haiku-5-5`, văn bản dựng bởi `buildKnowledgeText` (`src/shared/knowledge-text.ts`).

| Phần | Token |
|---|---|
| Toàn bộ kho (12 sản phẩm + 5 chính sách) | **13.430** |
| Chỉ sản phẩm | 10.812 |
| Chỉ chính sách | 2.625 |
| Ký tự | 20.982 |

Mỗi lần đếm có khoảng 9 token khung tin nhắn đi kèm. Ngưỡng tham khảo: 90.000 token → dưới ngưỡng, giữ cách nạp toàn bộ kho vào prompt.
<!-- tokens:end -->

## 6. Kiểm tra lại sau khi sửa kho

```bash
cd scripts
npm run check        # kiểm tra và cập nhật knowledge/REVIEW.md
npm run count-tokens # đếm token bằng API của Anthropic
```
