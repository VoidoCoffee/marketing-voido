# VOIDO COFFEE ROASTER — Marketing KPI Tracker (Đồng bộ 2 chiều Google Sheets)

Hệ thống quản trị và theo dõi KPI cho team Marketing của **VOIDO COFFEE ROASTER**, kết nối đồng bộ dữ liệu hai chiều giữa:
- **Google Sheet (`VOIDO MARKETING - KPI TRACKING`):** Đóng vai trò **Database của Quản lý** để tùy chỉnh mục tiêu KPI, trọng số (%), bổ sung đầu mục công việc và quản lý danh sách/phân quyền thành viên.
- **Web App (`marketing-voido.netlify.app`):** Giao diện trực quan để **Thành viên trong team** đăng nhập bằng Email và tương tác nhập liệu công việc hàng ngày (tự động đẩy dữ liệu về Google Sheet).

## Cấu trúc thư mục Repository

```text
voido-marketing-kpi-tracker/
├── index.html                  # Giao diện chính của Web App
├── css/
│   └── style.css               # Bộ nhận diện thương hiệu VOIDO (#A30000, Montserrat)
├── js/
│   ├── data.js                 # Cấu hình URL kết nối Google Sheet & dữ liệu mẫu
│   └── app.js                  # Logic đồng bộ 2 chiều (Pull/Push), phân quyền Email & tính KPI
├── google-apps-script/
│   └── Code.gs                 # Mã nguồn cầu nối API chạy trên Google Sheets Apps Script
├── assets/
│   └── logo-voido.png          # Logo chính thức VOIDO COFFEE ROASTER
├── netlify.toml                # Cấu hình deploy tối ưu trên Netlify
├── .gitignore
├── LICENSE
└── README.md
```

## Hướng dẫn kích hoạt đồng bộ 2 chiều Google Sheet ↔ Web App

### Bước 1: Cài đặt cầu nối trên Google Sheet
1. Mở file Google Sheet **VOIDO MARKETING - KPI TRACKING**.
2. Trên thanh menu chọn **Tiện ích mở rộng (Extensions)** → **Apps Script**.
3. Xóa mã mặc định trong `Code.gs` và dán toàn bộ nội dung file `google-apps-script/Code.gs` vào, sau đó nhấn **Lưu (Ctrl + S)**.
4. Nhấn **Triển khai (Deploy)** → **Tùy chọn triển khai mới (New deployment)**:
   - Chọn loại: **Ứng dụng web (Web app)**.
   - **Thực thi dưới dạng (Execute as):** `Tôi (Me)`.
   - **Người có quyền truy cập (Who has access):** `Bất kỳ ai (Anyone)`.
5. Nhấn **Triển khai (Deploy)**, cấp quyền truy cập và **Sao chép URL ứng dụng web** (có dạng `https://script.google.com/macros/s/.../exec`).

### Bước 2: Gắn URL kết nối vào Web App & Đẩy lên GitHub
1. Mở file `js/data.js`, dán URL vừa sao chép vào dòng:
   ```js
   const DEFAULT_SHEET_SYNC_URL = "https://script.google.com/macros/s/.../exec";
   ```
   *(Hoặc dán trực tiếp trên giao diện Web App tại nút **Kết nối Sheet & Team** → **Lưu & Kéo từ Sheet**).*
2. Đẩy toàn bộ các file trong thư mục này lên Repository GitHub của bạn (`git add . && git commit -m "Add 2-way Google Sheets sync" && git push`). Netlify (`marketing-voido.netlify.app`) sẽ tự động cập nhật bản mới trong ~30 giây.
