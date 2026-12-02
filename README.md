# VOIDO COFFEE ROASTER — Marketing KPI Tracker (Tự động thêm dòng & sinh công thức Google Sheets)

Hệ thống quản trị và theo dõi KPI cho team Marketing của **VOIDO COFFEE ROASTER**, đồng bộ hai chiều không xung đột dòng giữa **Google Sheet (`VOIDO MARKETING - KPI TRACKING`)** và **Web App (`marketing-voido.netlify.app`)**:

- **Tự động co giãn dòng & gắn công thức trên Google Sheet:** Khi thành viên thêm/xóa dòng công việc (Phần 1) hoặc Quản lý thêm/xóa đầu mục KPI (Phần 2) trên Web App, cầu nối `google-apps-script/Code.gs` tự động tái dựng đúng số dòng, gắn lại toàn bộ công thức (`ROUND`, `COUNTIFS`, `SUMIFS`, `AVERAGEIFS`, `INDEX/MATCH`, `MIN`, `SUM`), Data Validation, định dạng ô (xanh cho Thành viên, đỏ cho Quản lý) và cập nhật tọa độ liên kết trên `Tổng quan Team`.
- **Chống xung đột đồng bộ 2 chiều:** Khóa luồng ghi đồng thời (`LockService`) trên Apps Script và tạm hoãn kéo dữ liệu tự động khi người dùng đang thao tác nhập liệu trên Web App.
