# VOIDO COFFEE ROASTER — Marketing KPI Tracker (V3 Structure + Email Sync)

Ứng dụng web theo dõi và chấm điểm KPI hàng tuần cho team Marketing của **VOIDO COFFEE ROASTER**, giữ nguyên cấu trúc giao diện chuẩn V3 (tông đỏ `#A30000`, font **Montserrat**) và bổ sung các tính năng cộng tác & đồng bộ linh hoạt:

## Các tính năng cập nhật

1. **Đăng nhập bằng Email & Chia sẻ thành viên tương tự Google Sheets:**
   - Nhấn vào thẻ tài khoản Email ở góc trên bên phải để đăng nhập/chuyển đổi email (`admin@voidocoffee.vn`, `hanh.content@voidocoffee.vn`, `anh.video@voidocoffee.vn`, `huong.ads@voidocoffee.vn` hoặc email mới).
   - Nhấn **`Chia sẻ & Thành viên`** để thêm thành viên mới bằng email, cấp quyền (`Chủ sở hữu`, `Quản lý`, `Người chỉnh sửa`, `Người xem`), tự động sinh tab riêng cho thành viên mới, sao chép liên kết đồng bộ (`#sync=...`) và tự động cập nhật thời gian thực giữa nhiều tab trình duyệt.
2. **Cơ chế thêm Task KPI phía trên & chia nhỏ đầu mục đồng bộ phía dưới:**
   - Ở **Bảng Chấm Điểm KPI Có Trọng Số** (phía trên): Nhấn **`+ Thêm đầu mục KPI`** để thêm task mới (tự động định dạng **in đậm** và tự chia lại phần trăm tỷ trọng về đúng **100%**).
   - Nhấn **`+ Chia nhỏ`** ngay trên từng Task KPI (hoặc chọn cột **`Thuộc Task KPI`** ở bảng chi tiết phía dưới) để tạo các đầu mục con; khi các đầu mục con hoàn thành, chỉ số **Thực tế** của Task KPI phía trên tự động cập nhật đồng bộ.

## Cấu trúc thư mục

```text
voido-marketing-kpi-tracker/
├── index.html          # Giao diện chuẩn V3 + modal Đăng nhập Email & Chia sẻ thành viên
├── css/
│   └── style.css       # Bộ nhận diện VOIDO (#A30000, Montserrat)
├── js/
│   ├── data.js         # Dữ liệu mẫu, cấu hình chủ sở hữu & bộ KPI mặc định
│   └── app.js          # Logic phân quyền Email, đồng bộ đa tab/link & đồng bộ Task KPI
├── assets/
│   └── logo-voido.png  # Logo chính thức VOIDO COFFEE ROASTER
├── .gitignore
├── LICENSE
└── README.md
```
