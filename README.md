# VOIDO COFFEE ROASTER — Marketing KPI ERP (v4)

Hệ thống quản trị Task linh hoạt, tính toán tự động Task phát sinh, KPI và Doanh thu phòng Marketing (kỳ `12/2026 – 12/2027`).

## Điểm nâng cấp ở phiên bản v4
1. **Thêm Task tự do trực tiếp trên form (`<input list="...">`)**: Gõ bất kỳ tên Loại Task hoặc Kênh mới nào ngay trên ô nhập liệu mà không bị gò bó vào danh sách cố định; hệ thống tự động lưu vào danh mục gợi ý cho các lần sau.
2. **Tính toán tự động Task phát sinh (`Ad-hoc KPI Engine`)**:
   - Mọi task mới hoặc task chọn chế độ **Task phát sinh** đều được theo dõi riêng `SL Giao`, `SL Thực đạt` và `Trọng số phát sinh (%)` (mặc định 5%).
   - Tự động tính điểm KPI cộng thêm: `Điểm phát sinh = Trọng số (%) × (SL Thực đạt / SL Giao)` và cộng vào **Tổng điểm KPI tháng** của từng bộ phận cũng như **Tổng hợp Marketing** (trần tối đa 150%).
   - Hiển thị **Bảng tổng hợp sản lượng theo từng Loại Task (Cố định & Phát sinh)** trên từng tab để kiểm soát chi tiết hiệu suất từng đầu việc phát sinh.
