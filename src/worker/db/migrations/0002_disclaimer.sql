-- Ghi chú "không phải là thuốc" do giao diện hiện, không nằm trong lời bot.
-- 1 = câu trả lời gợi ý hoặc nêu công dụng sản phẩm, khung chat và admin hiện ghi chú nhỏ.
-- NULL (dữ liệu trước migration) coi như 0. Thêm cột rỗng, không đụng dữ liệu đang có.
ALTER TABLE messages ADD COLUMN disclaimer INTEGER;
