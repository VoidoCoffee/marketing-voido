# VOIDO COFFEE ROASTER — Marketing KPI Tracker

Ứng dụng web theo dõi và chấm điểm KPI hàng tuần cho team Marketing của **VOIDO COFFEE ROASTER**, thiết kế theo bộ nhận diện thương hiệu tông đỏ `#A30000` và font **Montserrat**.

## Tính năng chính

- **Tổng quan Team:** Thẻ chỉ số tổng hợp, bảng xếp hạng hiệu suất theo tuần và 2 biểu đồ trực quan (Chart.js) tự động cập nhật theo toàn bộ thành viên trong team.
- **Thêm đầu mục KPI công việc tuần (`+ Thêm đầu mục KPI`):**
  - Tự động định dạng **in đậm (`bold`)** đồng bộ với các hạng mục KPI phía trên.
  - Tự động tính toán và **chia lại phần trăm tỷ trọng (`%`)** theo tỷ lệ phù hợp để tổng luôn đạt chuẩn **100%** khi thêm mới, xóa hoặc chỉnh sửa trực tiếp trọng số.
- **Thêm thành viên & Làm việc chung đa tài khoản (`+ Thành viên`, `Tài khoản`, `Đồng bộ Team`):**
  - Thêm thành viên mới với đầy đủ thông tin (Họ tên, Vị trí, Email/Tài khoản, Phân quyền Quản lý/Thành viên, Bộ KPI khởi tạo).
  - Chuyển đổi nhanh giữa các tài khoản với phân quyền chỉnh sửa rõ ràng.
  - Đồng bộ tức thì giữa các tab trình duyệt và hỗ trợ xuất/gộp dữ liệu `.json` giữa nhiều máy/tài khoản khác nhau.
- **Theo dõi chuyên sâu từng vị trí:** Content Marketing (Bài đăng, Views × 1.5, ER%, Kịch bản), CTV Edit Video (Video hoàn thiện, Views clip × 1.5, Deadline), Performance Ads (Mess, Leads, CPL ≤ mục tiêu, ROAS, CTR%).
- **Xuất báo cáo CSV:** Xuất đầy đủ bảng KPI của tất cả thành viên ra file CSV chuẩn UTF-8 BOM cho Excel.

## Cấu trúc thư mục

```text
voido-marketing-kpi-tracker/
├── index.html          # Giao diện chính & modal quản lý thành viên / đồng bộ
├── css/
│   └── style.css       # Bộ nhận diện VOIDO (#A30000, Montserrat)
├── js/
│   ├── data.js         # Dữ liệu mẫu & bộ khuôn mẫu KPI theo vị trí
│   └── app.js          # Logic tự chia tỷ trọng 100%, đa tài khoản, đồng bộ & CSV
├── assets/
│   └── logo-voido.png  # Logo chính thức VOIDO COFFEE ROASTER
├── .gitignore
├── LICENSE
└── README.md
```

## Hướng dẫn cập nhật lên GitHub

1. Giải nén file `voido-marketing-kpi-tracker-github-v4.zip`.
2. Mở Repository của bạn trên GitHub → chọn **Add file** → **Upload files** → kéo toàn bộ các file/thư mục bên trong `voido-marketing-kpi-tracker/` thả vào để ghi đè phiên bản cũ → nhấn **Commit changes**.
3. Hoặc dùng Git CLI:
```bash
git add .
git commit -m "Update: Auto-bold & auto-rebalance KPI weights + multi-account team members"
git push origin main
```
