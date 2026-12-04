# VOIDO COFFEE ROASTER — Marketing KPI ERP

Hệ thống quản trị KPI, nhật ký công việc và doanh thu phòng Marketing (kỳ `12/2026 – 12/2027`), vận hành trên kiến trúc tĩnh HTML/CSS/JS kết hợp Supabase PostgreSQL & Netlify.

## Cấu trúc thư mục
- `index.html`: Giao diện ERP 4 tab theo chức danh (`Tổng hợp Marketing`, `Content Marketing`, `Video Editor`, `Performance Ads`).
- `css/style.css`: Giao diện chuẩn nhận diện thương hiệu Voido Coffee Roaster (`#A30000`, font Montserrat).
- `js/supabase-client.js`: Cấu hình kết nối Supabase Project.
- `js/app.js`: Xử lý xác thực theo chức danh, tính điểm KPI trần 150%, doanh thu chuyển đổi & Shopee TMĐT, đồng bộ Realtime.
- `supabase/schema.sql`: Toàn bộ script khởi tạo bảng, Views tính KPI tự động, RLS và dữ liệu mẫu.
- `netlify.toml`: Cấu hình deploy tĩnh trên Netlify.

## Tài khoản chức danh (`@caphevoido.com`)
- `marketing.manager@caphevoido.com` — Marketing Manager
- `content.marketing@caphevoido.com` — Content Marketing
- `video.editor@caphevoido.com` — Video Editor
- `performance.ads@caphevoido.com` — Performance Ads
