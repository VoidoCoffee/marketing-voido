# VOIDO COFFEE ROASTER — Marketing KPI Tracker

Ứng dụng web theo dõi và chấm điểm KPI hàng tuần cho team Marketing của **VOIDO COFFEE ROASTER**, thiết kế theo bộ nhận diện thương hiệu tông đỏ `#A30000` và font **Montserrat**.

## Tính năng chính

- **Tổng quan Team:** 4 thẻ chỉ số tổng hợp, bảng xếp hạng hiệu suất theo tuần và 2 biểu đồ trực quan (Chart.js).
- **Hồng Hạnh (Content Marketing):** Theo dõi số lượng bài đăng tuần, tổng Views quy đổi (**× 1.5**), ER%, kịch bản và tiến độ xuất bản; đồng bộ tự động từ *Nhật ký bài đăng tuần*.
- **Hồng Anh (CTV Edit Video):** Theo dõi số video edit hoàn thiện, điểm Views theo từng clip (**× 1.5**), tỷ lệ đúng deadline và tỷ lệ duyệt nhanh từ bảng *Clip-by-Clip*.
- **Thùy Hương (Performance Marketing):** Theo dõi Mess, Leads, CPL (công thức *thấp hơn mục tiêu là tốt*), ROAS và CTR trung bình từ *Bảng Chiến dịch Ads*.
- **Quản trị tiện lợi:** Chọn độc lập 4 tuần, chỉnh sửa trực tiếp Mục tiêu/Trọng số, tự động lưu cục bộ (`localStorage`) và xuất báo cáo **CSV** chuẩn UTF-8 cho Excel.

## Cấu trúc thư mục

```text
voido-marketing-kpi-tracker/
├── index.html          # Giao diện chính của ứng dụng
├── css/
│   └── style.css       # Bộ nhận diện VOIDO (#A30000, Montserrat)
├── js/
│   ├── data.js         # Dữ liệu mẫu & cấu hình KPI mặc định
│   └── app.js          # Logic tính điểm KPI, biểu đồ, lưu trữ & xuất CSV
├── assets/
│   └── logo-voido.png  # Logo chính thức VOIDO COFFEE ROASTER
├── .gitignore
├── LICENSE
└── README.md
```

## Hướng dẫn đưa lên GitHub & bật GitHub Pages

### Cách 1: Tải lên trực tiếp trên web GitHub (nhanh nhất)
1. Tạo một Repository mới trên GitHub (ví dụ: `voido-marketing-kpi-tracker`), chọn chế độ **Public** (hoặc Private tùy nhu cầu).
2. Nhấn **Add file** → **Upload files**, giải nén file ZIP và kéo toàn bộ file/thư mục bên trong `voido-marketing-kpi-tracker/` vào rồi nhấn **Commit changes**.
3. Vào **Settings** → **Pages** → mục **Branch** chọn `main` và thư mục `/ (root)` → nhấn **Save**. Sau 1–2 phút, app sẽ chạy tại `https://<ten-tai-khoan>.github.io/voido-marketing-kpi-tracker/`.

### Cách 2: Đẩy code bằng Git CLI
```bash
cd voido-marketing-kpi-tracker
git init
git add .
git commit -m "Initial commit: VOIDO Marketing KPI Tracker"
git branch -M main
git remote add origin https://github.com/<ten-tai-khoan>/voido-marketing-kpi-tracker.git
git push -u origin main
```
