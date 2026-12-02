/* Dữ liệu mẫu, cấu hình thành viên & kết nối Google Sheet — VOIDO COFFEE ROASTER */

// Dán URL Google Apps Script Web App của bạn vào đây để mặc định toàn team tự động đồng bộ 2 chiều
const DEFAULT_SHEET_SYNC_URL = "https://script.google.com/macros/s/AKfycbzS98KemWrzWDF8POxqK0J9JWDW-p_YFtr5TBMdlJvMeWjgN3sAAj-ih_TG2NAhF-gvew/exec";
const SPREADSHEET_EDIT_URL = "https://docs.google.com/spreadsheets/d/1uVppseNQxgqNll9yR4hQ0ywkL5MCDONYQH2ceXkmfh4/edit";

const WEEK_LABELS = {
  w1: "Tuần 1 (01/12 - 07/12/2026)",
  w2: "Tuần 2 (08/12 - 14/12/2026)",
  w3: "Tuần 3 (15/12 - 21/12/2026)",
  w4: "Tuần 4 (22/12 - 28/12/2026)"
};

const OWNER_ACCOUNT = {
  email: "admin@voidocoffee.vn",
  name: "Quản lý Marketing Voido",
  permission: "owner"
};

const DEFAULT_MEMBERS = [
  {
    id: "hanh",
    sheetName: "Hồng Hạnh",
    name: "Hồng Hạnh",
    shortRole: "Content",
    role: "Content Marketing",
    email: "hanh.content@voidocoffee.vn",
    permission: "editor",
    template: "content",
    description: "Trọng tâm: Số lượng bài đăng tuần, tổng Views quy đổi (× 1.5), ER%, kịch bản và tiến độ xuất bản.",
    builtIn: true
  },
  {
    id: "anh",
    sheetName: "Hồng Anh",
    name: "Hồng Anh",
    shortRole: "CTV Video",
    role: "CTV Edit Video",
    email: "anh.video@voidocoffee.vn",
    permission: "editor",
    template: "video",
    description: "Trọng tâm: Số lượng video edit hoàn thiện, điểm Views từng clip (× 1.5), đúng deadline và tỷ lệ duyệt nhanh.",
    builtIn: true
  },
  {
    id: "huong",
    sheetName: "Thùy Hương",
    name: "Thùy Hương",
    shortRole: "Performance Ads",
    role: "Performance Marketing",
    email: "huong.ads@voidocoffee.vn",
    permission: "editor",
    template: "ads",
    description: "Trọng tâm: Lượng Mess, Leads B2B, tối ưu CPL (thấp hơn mục tiêu là tốt), ROAS và CTR trung bình.",
    builtIn: true
  }
];

function createMemberWeekData(templateType, seedOffset = 0) {
  if (templateType === "content") {
    return {
      kpis: [
        { id: "posts", name: "Số lượng bài đăng trong tuần", unit: "bài", target: 10, actual: 0, weight: 25, auto: true, mode: "higher" },
        { id: "views15", name: "Tổng lượng Views quy đổi (× 1.5)", unit: "điểm", target: 45000, actual: 0, weight: 35, auto: true, mode: "higher" },
        { id: "er", name: "Tỷ lệ tương tác trung bình (ER)", unit: "%", target: 4.5, actual: +(4.8 - seedOffset * 0.2).toFixed(1), weight: 15, auto: false, mode: "higher" },
        { id: "scripts", name: "Kịch bản video / bài PR B2B hoàn thiện", unit: "kịch bản", target: 5, actual: Math.max(3, 5 - seedOffset), weight: 15, auto: false, mode: "higher" },
        { id: "ontime", name: "Tỷ lệ đăng bài đúng tiến độ kế hoạch", unit: "%", target: 95, actual: Math.min(100, 96 - seedOffset * 2), weight: 10, auto: false, mode: "higher" }
      ],
      posts: [
        { kpiId: "posts", title: "Bí quyết chọn gu rang Robusta Honey cho quán cà phê mới mở", channel: "Facebook", date: "2026-12-01", views: 8400 - seedOffset * 500, status: "Đã đăng" },
        { kpiId: "posts", title: "Báo giá sỉ cà phê nguyên chất Voido Coffee Roaster Q4", channel: "Zalo OA", date: "2026-12-02", views: 4200 - seedOffset * 200, status: "Đã đăng" },
        { kpiId: "posts", title: "So sánh chi phí Cost/Ly giữa hạt pha máy và pha phin", channel: "Facebook", date: "2026-12-03", views: 11200 - seedOffset * 600, status: "Đã đăng" },
        { kpiId: "posts", title: "Checklist POSM cần có khi khai trương quán cà phê 30m2", channel: "Website", date: "2026-12-04", views: 5600 - seedOffset * 300, status: "Đã đăng" },
        { kpiId: "posts", title: "Quy trình cupping kiểm soát chất lượng từng mẻ rang Voido", channel: "TikTok", date: "2026-12-05", views: 6900 - seedOffset * 400, status: "Đã đăng" },
        { kpiId: "posts", title: "3 sai lầm khi bảo quản hạt cà phê làm mất hương thơm", channel: "Facebook", date: "2026-12-06", views: 4800, status: "Đang duyệt" }
      ]
    };
  }

  if (templateType === "video") {
    return {
      kpis: [
        { id: "completed", name: "Số lượng video edit hoàn thiện", unit: "video", target: 8, actual: 0, weight: 35, auto: true, mode: "higher" },
        { id: "clipViews15", name: "Tổng điểm Views theo từng clip (× 1.5)", unit: "điểm", target: 60000, actual: 0, weight: 40, auto: true, mode: "higher" },
        { id: "deadline", name: "Tỷ lệ bàn giao clip đúng deadline", unit: "%", target: 95, actual: Math.min(100, 95 - seedOffset * 2), weight: 15, auto: false, mode: "higher" },
        { id: "firstPass", name: "Tỷ lệ duyệt ngay (≤ 2 vòng chỉnh sửa)", unit: "%", target: 85, actual: Math.max(70, 88 - seedOffset * 3), weight: 10, auto: false, mode: "higher" }
      ],
      clips: [
        { kpiId: "completed", title: "ASMR tiếng nổ First Crack mẻ rang Cầu Đất tại xưởng Voido", platform: "TikTok", duration: "0:42", status: "Hoàn thiện", views: 16500 - seedOffset * 1000 },
        { kpiId: "completed", title: "Test chiết xuất Espresso Crema dày từ dòng Voido Signature", platform: "Reels", duration: "0:35", status: "Hoàn thiện", views: 11200 - seedOffset * 800 },
        { kpiId: "completed", title: "1 ngày đóng gói 500kg cà phê sỉ gửi đi các tỉnh", platform: "TikTok", duration: "0:55", status: "Hoàn thiện", views: 14800 - seedOffset * 700 },
        { kpiId: "completed", title: "Hướng dẫn chỉnh cỡ xay cho máy pha 1 group", platform: "Shorts", duration: "0:58", status: "Hoàn thiện", views: 7400 - seedOffset * 400 },
        { kpiId: "completed", title: "Review túi cà phê 500g mẫu mới — nhận diện Voido", platform: "Reels", duration: "0:30", status: "Đang sửa", views: 0 }
      ]
    };
  }

  if (templateType === "ads") {
    return {
      kpis: [
        { id: "mess", name: "Số lượng Tin nhắn (Mess) khách hỏi sỉ", unit: "mess", target: 180, actual: 0, weight: 25, auto: true, mode: "higher" },
        { id: "leads", name: "Số lượng Leads chủ quán chất lượng", unit: "leads", target: 60, actual: 0, weight: 30, auto: true, mode: "higher" },
        { id: "cpl", name: "Chi phí trung bình trên 1 Lead (CPL)", unit: "VNĐ", target: 85000, actual: 0, weight: 20, auto: true, mode: "lower" },
        { id: "roas", name: "Tỷ suất hoàn vốn quảng cáo (ROAS)", unit: "x", target: 4.0, actual: 0, weight: 15, auto: true, mode: "higher" },
        { id: "ctr", name: "Tỷ lệ nhấp quảng cáo trung bình (CTR)", unit: "%", target: 2.2, actual: 0, weight: 10, auto: true, mode: "higher" }
      ],
      campaigns: [
        { name: "FB Mess — Nguồn sỉ cà phê nguyên chất cho quán mới", channel: "Facebook Ads", spend: 2800000, revenue: 13500000, mess: 115 - seedOffset * 5, leads: 38 - seedOffset * 2, ctr: 2.6 },
        { name: "FB Lead Form — Nhận mẫu thử 500g & Bảng giá sỉ", channel: "Facebook Ads", spend: 1600000, revenue: 7200000, mess: 52 - seedOffset * 3, leads: 21 - seedOffset, ctr: 2.3 },
        { name: "TikTok Spark Ads — Video xưởng rang Voido B2B", channel: "TikTok Ads", spend: 950000, revenue: 3900000, mess: 28, leads: 9, ctr: 1.9 }
      ],
      subtasks: []
    };
  }

  return {
    kpis: [
      { id: "tasksDone", name: "Số đầu mục công việc tuần hoàn thành", unit: "việc", target: 6, actual: 0, weight: 40, auto: true, mode: "higher" },
      { id: "ontime", name: "Tỷ lệ hoàn thành đúng tiến độ tuần", unit: "%", target: 95, actual: 95, weight: 35, auto: false, mode: "higher" },
      { id: "quality", name: "Điểm chất lượng nghiệm thu công việc", unit: "điểm", target: 90, actual: 90, weight: 25, auto: false, mode: "higher" }
    ],
    subtasks: [
      { kpiId: "tasksDone", title: "Triển khai nội dung & seeding cộng đồng chủ quán tuần", channel: "Facebook / Zalo", date: "2026-12-02", qty: 1, status: "Hoàn thành" },
      { kpiId: "tasksDone", title: "Tổng hợp phản hồi mẫu thử cà phê rang xay", channel: "B2B Sales", date: "2026-12-05", qty: 1, status: "Hoàn thành" }
    ]
  };
}

function createInitialState() {
  const members = JSON.parse(JSON.stringify(DEFAULT_MEMBERS));
  const weeks = {};
  Object.keys(WEEK_LABELS).forEach((wk, idx) => {
    const offset = idx === 3 ? 0 : idx;
    weeks[wk] = {};
    members.forEach(m => {
      weeks[wk][m.id] = createMemberWeekData(m.template, offset);
    });
  });

  return {
    version: "v7_sheet_sync",
    updatedAt: new Date().toISOString(),
    owner: { ...OWNER_ACCOUNT },
    generalAccess: "link_edit",
    cloudSyncUrl: DEFAULT_SHEET_SYNC_URL || "",
    members,
    weeks
  };
}
