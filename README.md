# VOIDO COFFEE ROASTER — Marketing KPI Tracker (v2)

Ứng dụng web theo dõi và chấm điểm KPI hàng tuần cho team Marketing của **VOIDO COFFEE ROASTER**, thiết kế theo bộ nhận diện thương hiệu tông đỏ `#A30000` và font **Montserrat**.

## Tính năng nổi bật (Phiên bản v2)

- **Tổng quan Team:** 4 thẻ chỉ số tổng hợp, bảng xếp hạng hiệu suất theo tuần và 2 biểu đồ trực quan (Chart.js).
- **Quản lý đầu mục công việc tuần trong Bảng KPI Trọng Số:**
  - **Thêm đầu mục KPI tuần (`+ Thêm đầu mục KPI`):** Bổ sung đầu việc phát sinh hàng tuần cho từng nhân sự (Hồng Hạnh, Hồng Anh, Thùy Hương), tự động gợi ý phần trọng số còn thiếu để đủ 100%.
  - **Chỉnh sửa trực tiếp:** Sửa tên đầu việc, đơn vị tính, chiều đánh giá (`≥ Mục tiêu` hoặc `≤ Mục tiêu`), mục tiêu, thực tế và trọng số (%).
  - **Cân bằng trọng số (`Cân bằng 100%`) & Cảnh báo:** Tự động kiểm tra tổng trọng số 100% và chia đều tỷ lệ chỉ với 1 cú nhấp.
  - **Nhân bản sang 4 tuần (`Copy 4 tuần`):** Sao chép đầu mục KPI sang toàn bộ 4 tuần trong tháng.
- **Hồng Hạnh (Content Marketing):** Theo dõi số lượng bài đăng tuần, tổng Views quy đổi (**× 1.5**), ER%, kịch bản và tiến độ xuất bản; đồng bộ tự động từ *Nhật ký bài đăng tuần*.
- **Hồng Anh (CTV Edit Video):** Theo dõi số video edit hoàn thiện, điểm Views theo từng clip (**× 1.5**), tỷ lệ đúng deadline và tỷ lệ duyệt nhanh từ bảng *Clip-by-Clip*.
- **Thùy Hương (Performance Marketing):** Theo dõi Mess, Leads, CPL (công thức *thấp hơn mục tiêu là tốt*), ROAS và CTR trung bình từ *Bảng Chiến dịch Ads*.
- **Xuất báo cáo CSV:** Xuất đầy đủ cả KPI cố định lẫn đầu mục công việc tuần ra file CSV chuẩn UTF-8 BOM cho Excel.

## Cấu trúc thư mục

```text
voido-marketing-kpi-tracker/
├── index.html          # Giao diện chính của ứng dụng
├── css/
│   └── style.css       # Bộ nhận diện VOIDO (#A30000, Montserrat)
├── js/
│   ├── data.js         # Dữ liệu mẫu & cấu hình KPI mặc định
│   └── app.js          # Logic tính điểm KPI, thêm đầu việc tuần, biểu đồ & xuất CSV
├── assets/
│   └── logo-voido.png  # Logo chính thức VOIDO COFFEE ROASTER
├── .gitignore
├── LICENSE
└── README.md
```

## Hướng dẫn cập nhật lên GitHub

### Cách 1: Cập nhật trực tiếp trên giao diện web GitHub
1. Giải nén file `voido-marketing-kpi-tracker-github-v2.zip`.
2. Mở Repository của bạn trên GitHub, chọn **Add file** → **Upload files**.
3. Kéo toàn bộ các file/thư mục bên trong `voido-marketing-kpi-tracker/` (`index.html`, `css/`, `js/`, `assets/`, `README.md`) thả vào để ghi đè phiên bản cũ, nhập commit message (ví dụ: `Update v2: Add weekly KPI items management`) và nhấn **Commit changes**.

### Cách 2: Cập nhật bằng Git CLI
```bash
# Giải nén đè vào thư mục repo cục bộ của bạn, sau đó chạy:
git add .
git commit -m "Update v2: Add weekly KPI items management"
git push origin main
```
