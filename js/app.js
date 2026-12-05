import { supabase } from './supabase-client.js';

const fmtNum = (n) => new Intl.NumberFormat('vi-VN').format(Math.round(Number(n) || 0));
const fmtPct = (r) => `${((Number(r) || 0) * 100).toFixed(1)}%`;

const ratingBadge = (label) => {
  const cls =
    label === 'Xuất sắc' || label === 'Đạt / Vượt'
      ? 'badge-good'
      : label === 'Đạt yêu cầu' || label === 'Cần cố gắng'
      ? 'badge-warn'
      : 'badge-bad';
  return `<span class="badge ${cls}">${label}</span>`;
};

const evalTargetLabel = (ratio) => {
  if (ratio >= 1) return 'Đạt / Vượt';
  if (ratio >= 0.75) return 'Cần cố gắng';
  return 'Chưa đạt';
};

const CORE_ROLE_CODES = ['marketing_manager', 'content_marketing', 'video_editor', 'performance_ads'];

const EMAIL_TO_ROLE_FALLBACK = {
  'marketing.manager@caphevoido.com': 'marketing_manager',
  'content.marketing@caphevoido.com': 'content_marketing',
  'video.editor@caphevoido.com': 'video_editor',
  'performance.ads@caphevoido.com': 'performance_ads'
};

// Mẫu gợi ý KPI riêng khi thêm thành viên mới (1-Click Auto-set)
const MEMBER_KPI_PRESETS = {
  livestream_shopee: [
    { name: 'Số phiên Livestream bán hàng hoàn thành', unit: 'Phiên', weight: 30, target: 20, direction: 'higher_is_better' },
    { name: 'Doanh thu GMV từ Livestream & Shopee Live', unit: 'VNĐ', weight: 35, target: 60000000, direction: 'higher_is_better' },
    { name: 'Tổng lượt xem trực tiếp (Peak & Total Views)', unit: 'Views', weight: 20, target: 30000, direction: 'higher_is_better' },
    { name: 'Tỷ lệ phản hồi chat & xử lý đơn đúng hạn', unit: '%', weight: 15, target: 0.98, direction: 'higher_is_better' }
  ],
  graphic_designer: [
    { name: 'Số ấn phẩm Social / Banner Ads hoàn thiện', unit: 'Thiết kế', weight: 40, target: 35, direction: 'higher_is_better' },
    { name: 'Bộ nhận diện POSM / Bao bì / Catalogue B2B', unit: 'Bộ', weight: 30, target: 6, direction: 'higher_is_better' },
    { name: 'Tỷ lệ thiết kế duyệt lần 1 (Không sửa quá 2 vòng)', unit: '%', weight: 15, target: 0.85, direction: 'higher_is_better' },
    { name: 'Tỷ lệ bàn giao file thiết kế đúng Deadline', unit: '%', weight: 15, target: 0.95, direction: 'higher_is_better' }
  ],
  telesales_b2b: [
    { name: 'Số lượng Lead B2B được tư vấn & gửi báo giá sỉ', unit: 'Khách', weight: 30, target: 120, direction: 'higher_is_better' },
    { name: 'Số bộ mẫu thử hạt rang gửi quán thành công', unit: 'Mẫu thử', weight: 25, target: 35, direction: 'higher_is_better' },
    { name: 'Doanh số ký hợp đồng cung cấp hạt cà phê mới', unit: 'VNĐ', weight: 35, target: 120000000, direction: 'higher_is_better' },
    { name: 'Thời gian phản hồi Lead mới trung bình', unit: 'Phút', weight: 10, target: 15, direction: 'lower_is_better' }
  ],
  affiliate_koc: [
    { name: 'Số lượng KOC / Reviewer Barista hợp tác lên bài', unit: 'KOC', weight: 35, target: 15, direction: 'higher_is_better' },
    { name: 'Tổng lượng đơn hàng phát sinh qua link Affiliate', unit: 'Đơn', weight: 30, target: 250, direction: 'higher_is_better' },
    { name: 'Doanh thu kênh Affiliate & KOC mang về', unit: 'VNĐ', weight: 25, target: 45000000, direction: 'higher_is_better' },
    { name: 'Chi phí booking trung bình trên mỗi KOC', unit: 'VNĐ', weight: 10, target: 1500000, direction: 'lower_is_better' }
  ]
};

const DEFAULT_CATALOG_FALLBACK = [
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Bài đăng Social / Zalo / Web', kpi_metric_code: 'CNT_POSTS' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Kịch bản video / Bài PR B2B', kpi_metric_code: 'CNT_SCRIPTS' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Tương tác tự nhiên / Seeding', kpi_metric_code: 'CNT_SEEDING' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Thiết kế POSM / Ấn phẩm Marketing', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Tổ chức Workshop / Sự kiện B2B', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Facebook', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'TikTok', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Zalo OA', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Website', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Instagram', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Group Seeding', kpi_metric_code: '' },

  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Video Short-form (TikTok/Reels)', kpi_metric_code: 'VID_SHORT' },
  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Video Ads / Review B2B', kpi_metric_code: 'VID_ADS_B2B' },
  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Motion Graphic / Cắt ghép sự kiện', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'TikTok', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'Facebook Reels', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'YouTube Shorts', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'Ads Campaign', kpi_metric_code: '' },

  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Facebook Mess - Sỉ Cà Phê', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Facebook Lead - Mở Quán', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'TikTok Ads - Hạt Rang Xay', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Google Search - B2B Roastery', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Shopee Ads - Gian Hàng Chính Hãng', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Task phát sinh: Setup Tracking / Landing Page', kpi_metric_code: 'ADHOC_KPI' }
];

const FIXED_CATEGORY_TO_METRIC = {
  'Bài đăng Social / Zalo / Web': 'CNT_POSTS',
  'Kịch bản video / Bài PR B2B': 'CNT_SCRIPTS',
  'Tương tác tự nhiên / Seeding': 'CNT_SEEDING',
  'Video Short-form (TikTok/Reels)': 'VID_SHORT',
  'Video Ads / Review B2B': 'VID_ADS_B2B',
  'Facebook Mess - Sỉ Cà Phê': 'FIXED_ADS',
  'Facebook Lead - Mở Quán': 'FIXED_ADS',
  'TikTok Ads - Hạt Rang Xay': 'FIXED_ADS',
  'Google Search - B2B Roastery': 'FIXED_ADS',
  'Shopee Ads - Gian Hàng Chính Hãng': 'FIXED_ADS'
};

const DONE_STATUSES_CONTENT = ['Đã đăng', 'Hoàn thành'];
const DONE_STATUSES_VIDEO = ['Hoàn thiện', 'Hoàn thành'];
const DONE_STATUSES_ADS = ['Đang chạy', 'Hoàn thành', 'Tối ưu'];
const DONE_STATUSES_CUSTOM = ['Hoàn thành', 'Đã đăng', 'Hoàn thiện', 'Đang chạy', 'Tối ưu'];

let currentPeriod = '2026-12-01';
let currentProfile = null;
let currentRoleCode = null;
let allowedTabs = [];
let activeTabKey = null;
let realtimeChannel = null;

// State toàn cục
let allJobRoles = [];
let allTeamMembers = [];
let allPeriods = [];
let catalogItems = [];
let kpiDefinitions = [];
let cachedContentLogs = [];
let cachedVideoLogs = [];
let cachedAdsLogs = [];
let cachedCustomLogs = [];

// ============================================================================
// 1. LOGIC NHẬN DIỆN & TÍNH TOÁN TASK PHÁT SINH + OVERVIEW TỪNG BỘ PHẬN
// ============================================================================

function getResolvedMetricForRow(roleCode, row) {
  const explicit = (row.kpi_metric_code || '').trim();
  if (explicit && explicit !== 'AUTO') {
    return explicit;
  }

  const catName =
    roleCode === 'performance_ads' ? (row.campaign_channel || '').trim() : (row.task_category || '').trim();

  const inCat = catalogItems.find(
    (c) => c.role_code === roleCode && c.catalog_type === 'task_type' && c.name.toLowerCase() === catName.toLowerCase()
  );
  if (inCat && inCat.kpi_metric_code) {
    return inCat.kpi_metric_code;
  }

  if (FIXED_CATEGORY_TO_METRIC[catName]) {
    return FIXED_CATEGORY_TO_METRIC[catName];
  }

  // Kiểm tra xem catName có khớp với tên một KPI riêng của thành viên không
  const inKpiDef = kpiDefinitions.find(
    (d) => d.role_code === roleCode && d.metric_name.toLowerCase() === catName.toLowerCase()
  );
  if (inKpiDef) {
    return inKpiDef.metric_code;
  }

  return 'ADHOC_KPI';
}

function isRowAdhoc(roleCode, row) {
  return getResolvedMetricForRow(roleCode, row) === 'ADHOC_KPI';
}

function isRowCompleted(roleCode, row) {
  const st = (row.status || '').trim();
  if (roleCode === 'content_marketing') return DONE_STATUSES_CONTENT.includes(st);
  if (roleCode === 'video_editor') return DONE_STATUSES_VIDEO.includes(st);
  if (roleCode === 'performance_ads') return DONE_STATUSES_ADS.includes(st);
  return DONE_STATUSES_CUSTOM.includes(st);
}

function getLogsByRole(roleCode) {
  if (roleCode === 'content_marketing') return cachedContentLogs;
  if (roleCode === 'video_editor') return cachedVideoLogs;
  if (roleCode === 'performance_ads') return cachedAdsLogs;
  return cachedCustomLogs.filter((r) => r.role_code === roleCode);
}

function computeDepartmentAdhocSummary(roleCode, rows) {
  let taskCount = 0;
  let assignedQty = 0;
  let completedQty = 0;
  let bonusScore = 0;

  for (const r of rows) {
    if (!isRowAdhoc(roleCode, r)) continue;

    taskCount += 1;
    const tQty = Math.max(1, Number(r.target_quantity) || 1);
    const aQty = Math.max(0, Number(roleCode === 'content_marketing' || roleCode === 'video_editor' || roleCode === 'performance_ads' ? (r.quantity ?? 1) : (r.actual_value ?? 1)));
    const weightRatio = Math.max(0, Number(r.adhoc_weight_pct ?? 5)) / 100;
    const done = isRowCompleted(roleCode, r);

    assignedQty += tQty;
    if (done) {
      completedQty += aQty;
      const ratio = Math.min(1.5, aQty / tQty);
      bonusScore += weightRatio * ratio;
    }
  }

  return {
    taskCount,
    assignedQty,
    completedQty,
    completionRate: assignedQty > 0 ? completedQty / assignedQty : 0,
    bonusScore: Math.round(bonusScore * 10000) / 10000
  };
}

// Tính thống kê tổng quan (Overview) cho từng bộ phận / thành viên
function computeDepartmentTaskOverview(roleCode, rows, scorecardItems) {
  const fixedScore = (scorecardItems || []).reduce((acc, i) => acc + Number(i.weighted_score), 0);
  const adhoc = computeDepartmentAdhocSummary(roleCode, rows);
  const finalScore = Math.min(1.5, fixedScore + adhoc.bonusScore);
  const rating = finalScore >= 0.9 ? 'Xuất sắc' : finalScore >= 0.75 ? 'Đạt yêu cầu' : 'Cần cải thiện';

  const totalTasks = rows.length;
  const completedTasks = rows.filter((r) => isRowCompleted(roleCode, r)).length;
  const inProgressTasks = totalTasks - completedTasks;
  const taskCompletionRate = totalTasks > 0 ? completedTasks / totalTasks : 0;

  return {
    fixedScore,
    adhoc,
    finalScore,
    rating,
    totalTasks,
    completedTasks,
    inProgressTasks,
    taskCompletionRate
  };
}

// ============================================================================
// 2. XÁC THỰC & PHÂN QUYỀN ĐỘNG (HỖ TRỢ THÀNH VIÊN MỚI THÊM)
// ============================================================================

async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) {
    await loadUserProfile(session.user);
  } else {
    showLoginScreen();
  }
}

function showLoginScreen(errorMessage = '') {
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('app-screen').classList.add('hidden');
  if (errorMessage) {
    document.getElementById('login-error').textContent = errorMessage;
  }
}

async function loadSystemRolesAndMembers() {
  const [{ data: rolesData, error: rolesErr }, { data: membersData }] = await Promise.all([
    supabase.from('job_roles').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('team_members').select('*').eq('is_active', true).order('created_at', { ascending: true })
  ]);

  if (rolesErr) {
    document.getElementById('schema-warning-banner')?.classList.remove('hidden');
    allJobRoles = [
      { code: 'marketing_manager', title: 'Marketing Manager', employment_type: 'manager', is_system: true },
      { code: 'content_marketing', title: 'Content Marketing', employment_type: 'full_time', is_system: true },
      { code: 'video_editor', title: 'Video Editor', employment_type: 'collaborator', is_system: true },
      { code: 'performance_ads', title: 'Performance Ads', employment_type: 'full_time', is_system: true }
    ];
  } else {
    allJobRoles = rolesData || [];
  }

  allTeamMembers = membersData || [];
}

async function loadUserProfile(user) {
  await loadSystemRolesAndMembers();

  const normalizedEmail = (user.email || '').trim().toLowerCase();
  const { data: profile } = await supabase
    .from('profiles')
    .select('*, job_roles(title)')
    .eq('id', user.id)
    .single();

  const memberRecord = allTeamMembers.find((m) => (m.email || '').trim().toLowerCase() === normalizedEmail);
  const resolvedRole = profile?.role_code || memberRecord?.role_code || EMAIL_TO_ROLE_FALLBACK[normalizedEmail] || null;
  const roleObj = allJobRoles.find((r) => r.code === resolvedRole);

  if (!resolvedRole || !roleObj) {
    await supabase.auth.signOut();
    showLoginScreen('Tài khoản chưa được gán chức danh trong hệ thống. Vui lòng liên hệ Marketing Manager.');
    return;
  }

  // Tự đồng bộ hồ sơ profiles nếu user vừa được tạo trên Auth
  if (!profile) {
    await supabase.from('profiles').upsert({
      id: user.id,
      full_name: roleObj.title,
      email: normalizedEmail,
      role_code: resolvedRole
    });
  }

  currentProfile = profile || { id: user.id, email: normalizedEmail, role_code: resolvedRole, full_name: roleObj.title };
  currentRoleCode = resolvedRole;

  const isManager = resolvedRole === 'marketing_manager';
  const nonManagerRoles = allJobRoles.filter((r) => r.code !== 'marketing_manager');

  if (isManager) {
    allowedTabs = ['summary', ...nonManagerRoles.map((r) => r.code)];
  } else {
    allowedTabs = [resolvedRole];
  }

  document.getElementById('user-badge').textContent = `Chức danh: ${roleObj.title}`;
  document.getElementById('permission-badge').textContent = isManager
    ? `Phân quyền: Toàn quyền (${allowedTabs.length} Tabs)`
    : `Phân quyền: Chỉ bộ phận ${roleObj.title}`;

  // Chỉ Marketing Manager thấy 2 nút quản trị Thành viên & Chỉ tiêu KPI
  document.getElementById('btn-open-members-modal').classList.toggle('hidden', !isManager);
  document.getElementById('btn-open-targets-modal').classList.toggle('hidden', !isManager);

  buildDynamicRoleTabsAndSections();
  applyRoleTabVisibility(isManager ? 'summary' : resolvedRole);

  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');

  await Promise.all([loadPeriods(), loadCatalogAndDefinitions()]);
  syncDefaultFormDates();
  await refreshAllData();
  subscribeRealtime();
}

function buildDynamicRoleTabsAndSections() {
  const customRoles = allJobRoles.filter((r) => !CORE_ROLE_CODES.includes(r.code));
  const navContainer = document.getElementById('dynamic-role-tabs');
  const sectionsContainer = document.getElementById('dynamic-role-sections');

  navContainer.innerHTML = customRoles
    .map(
      (r) =>
        `<button type="button" class="tab-btn custom-role-tab hidden" data-tab="${escapeHtml(r.code)}">${escapeHtml(r.title)}</button>`
    )
    .join('');

  sectionsContainer.innerHTML = customRoles
    .map(
      (r) => `
      <section id="tab-${escapeHtml(r.code)}" class="tab-content hidden">
        <!-- OVERVIEW TỔNG HỢP TASK CỦA THÀNH VIÊN TÙY CHỈNH -->
        <div class="dept-overview-header">
          <div>
            <h2>OVERVIEW TỔNG HỢP — ${escapeHtml(r.title.toUpperCase())}</h2>
            <span>Theo dõi tiến độ task cá nhân, bộ KPI riêng độc lập và các đầu việc phát sinh trong kỳ</span>
          </div>
          <span class="dept-overview-badge" id="overview-badge-${escapeHtml(r.code)}">Kỳ: 12/2026</span>
        </div>
        <div class="cards-grid" id="overview-cards-${escapeHtml(r.code)}"></div>

        <!-- BẢNG 1: NHẬP TASK CỦA THÀNH VIÊN -->
        <div class="panel">
          <div class="panel-header">
            <span>1. NHẬP &amp; QUẢN LÝ TASK — ${escapeHtml(r.title.toUpperCase())} (KPI RIÊNG &amp; TASK PHÁT SINH)</span>
            <div class="panel-header-actions">
              <button type="button" class="btn btn-light btn-sm" data-manage-catalog="${escapeHtml(r.code)}">
                ⚙️ Quản lý Danh mục Gợi ý
              </button>
            </div>
          </div>

          <form class="entry-form custom-member-form" data-role-code="${escapeHtml(r.code)}">
            <div class="form-group">
              <label>Ngày thực hiện</label>
              <input type="date" name="task_date" required />
            </div>
            <div class="form-group">
              <label>Thuộc Tiêu chí KPI riêng / Loại Task</label>
              <select name="kpi_metric_code" id="select-custom-kpi-${escapeHtml(r.code)}" required></select>
            </div>
            <div class="form-group form-span-2">
              <label>Tên Task / Đầu việc cụ thể</label>
              <input type="text" name="task_title" placeholder="Nhập tên công việc thực hiện..." required />
            </div>
            <div class="form-group">
              <label>Kênh / Nền tảng</label>
              <input
                type="text"
                name="channel"
                list="datalist-custom-channel-${escapeHtml(r.code)}"
                placeholder="Shopee, Canva, Nội bộ..."
                value="Nội bộ"
                required
              />
              <datalist id="datalist-custom-channel-${escapeHtml(r.code)}"></datalist>
            </div>
            <div class="form-group">
              <label>SL Giao (Mục tiêu)</label>
              <input type="number" name="target_quantity" min="0.01" step="any" value="1" required />
            </div>
            <div class="form-group">
              <label>Kết quả Thực đạt</label>
              <input type="number" name="actual_value" min="0" step="any" value="1" required />
            </div>
            <div class="form-group">
              <label>Trọng số phát sinh (%)</label>
              <input type="number" name="adhoc_weight_pct" min="0" max="50" step="0.5" value="5" title="Chỉ tính khi chọn Task phát sinh" />
            </div>
            <div class="form-group">
              <label>Trạng thái</label>
              <select name="status" required>
                <option value="Hoàn thành">Hoàn thành</option>
                <option value="Đang thực hiện">Đang thực hiện</option>
                <option value="Chờ duyệt">Chờ duyệt</option>
                <option value="Chưa làm">Chưa làm</option>
              </select>
            </div>
            <div class="form-group">
              <label>Ghi chú / Link</label>
              <input type="text" name="notes" placeholder="Link tài liệu / Ghi chú..." />
            </div>
            <div class="form-group form-submit">
              <button type="submit" class="btn btn-primary">+ Thêm Task mới</button>
            </div>
          </form>

          <div class="table-toolbar">
            <input type="text" class="toolbar-input custom-filter-search" data-role="${escapeHtml(r.code)}" placeholder="🔍 Tìm tên task, ghi chú..." />
            <select class="toolbar-select custom-filter-scope" data-role="${escapeHtml(r.code)}">
              <option value="">KPI riêng &amp; Phát sinh</option>
              <option value="FIXED">Chỉ KPI riêng</option>
              <option value="ADHOC">Chỉ Task phát sinh</option>
            </select>
            <select class="toolbar-select custom-filter-status" data-role="${escapeHtml(r.code)}">
              <option value="">Tất cả trạng thái</option>
              <option value="Hoàn thành">Hoàn thành</option>
              <option value="Đang thực hiện">Đang thực hiện</option>
              <option value="Chờ duyệt">Chờ duyệt</option>
              <option value="Chưa làm">Chưa làm</option>
            </select>
            <span id="count-custom-${escapeHtml(r.code)}" class="toolbar-count">0 task</span>
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th>Tiêu chí KPI / Phân nhóm</th>
                  <th>Tên Task / Đầu việc</th>
                  <th>Kênh</th>
                  <th>Kết quả (Đạt/Giao)</th>
                  <th>Điểm phát sinh</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody id="logs-custom-${escapeHtml(r.code)}-tbody"></tbody>
            </table>
          </div>
        </div>

        <!-- BẢNG 2: TỔNG HỢP THEO TỪNG LOẠI TASK -->
        <div class="panel">
          <div class="panel-header">
            <span>2. BẢNG TỔNG HỢP SẢN LƯỢNG THEO TỪNG HẠNG MỤC — ${escapeHtml(r.title.toUpperCase())}</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hạng mục / Loại Task</th>
                  <th>Phân nhóm</th>
                  <th>Số đầu việc</th>
                  <th>Tổng SL Giao</th>
                  <th>Tổng Thực đạt</th>
                  <th>% Hoàn thành</th>
                  <th>Điểm KPI quy đổi</th>
                </tr>
              </thead>
              <tbody id="breakdown-${escapeHtml(r.code)}-tbody"></tbody>
            </table>
          </div>
        </div>

        <!-- BẢNG 3: BẢNG CHẤM ĐIỂM KPI RIÊNG ĐỘC LẬP -->
        <div class="panel">
          <div class="panel-header">
            <span>3. BẢNG CHẤM ĐIỂM KPI RIÊNG — ${escapeHtml(r.title.toUpperCase())} (ĐỘC LẬP • TRẦN 150%)</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Hạng mục KPI riêng</th>
                  <th>Đơn vị</th>
                  <th>Trọng số</th>
                  <th>Chỉ tiêu tháng</th>
                  <th>Thực đạt tháng</th>
                  <th>% Hoàn thành (Trần 150%)</th>
                  <th>Điểm quy đổi (%)</th>
                </tr>
              </thead>
              <tbody id="scorecard-${escapeHtml(r.code)}-tbody"></tbody>
            </table>
          </div>
        </div>
      </section>
    `
    )
    .join('');

  // Gắn sự kiện click cho tất cả nút tab (cả tab cố định lẫn tab động mới sinh)
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => activateTab(btn.dataset.tab);
  });
}

function applyRoleTabVisibility(defaultTab) {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const tabKey = btn.dataset.tab;
    if (allowedTabs.includes(tabKey)) {
      btn.classList.remove('hidden');
    } else {
      btn.classList.add('hidden');
      btn.classList.remove('active');
    }
  });

  document.querySelectorAll('.tab-content').forEach((section) => {
    section.classList.add('hidden');
  });

  activateTab(defaultTab);
}

function activateTab(tabKey) {
  if (!allowedTabs.includes(tabKey)) return;
  activeTabKey = tabKey;

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabKey);
  });

  document.querySelectorAll('.tab-content').forEach((section) => {
    section.classList.toggle('hidden', section.id !== `tab-${tabKey}`);
  });
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit-btn');

  errEl.textContent = '';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Đang đăng nhập...';

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  submitBtn.disabled = false;
  submitBtn.textContent = 'Đăng nhập hệ thống';

  if (error) {
    errEl.textContent = 'Sai email chức danh hoặc mật khẩu. Vui lòng kiểm tra lại.';
    return;
  }

  await loadUserProfile(data.user);
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await supabase.auth.signOut();
  location.reload();
});

// ============================================================================
// 3. DANH MỤC GỢI Ý & TIÊU CHÍ KPI RIÊNG TỪNG THÀNH VIÊN
// ============================================================================

async function loadCatalogAndDefinitions() {
  const [{ data: catData, error: catErr }, { data: defData }] = await Promise.all([
    supabase.from('task_catalog').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    supabase.from('kpi_definitions').select('*').order('sort_order', { ascending: true })
  ]);

  if (catErr) {
    catalogItems = [...DEFAULT_CATALOG_FALLBACK];
  } else {
    const merged = [...(catData || [])];
    for (const fb of DEFAULT_CATALOG_FALLBACK) {
      if (!merged.some((m) => m.role_code === fb.role_code && m.catalog_type === fb.catalog_type && m.name === fb.name)) {
        merged.push(fb);
      }
    }
    catalogItems = merged;
  }

  kpiDefinitions = defData || [];
  populateDynamicDatalists();
}

function getCatalogList(roleCode, catalogType) {
  return catalogItems.filter((c) => c.role_code === roleCode && c.catalog_type === catalogType);
}

function populateDynamicDatalists() {
  fillDatalist('datalist-content-task_type', getCatalogList('content_marketing', 'task_type'));
  fillDatalist('datalist-content-channel', getCatalogList('content_marketing', 'channel'));
  fillFilterSelect('filter-content-category', 'Tất cả loại task', getCatalogList('content_marketing', 'task_type'));

  fillDatalist('datalist-video-task_type', getCatalogList('video_editor', 'task_type'));
  fillDatalist('datalist-video-channel', getCatalogList('video_editor', 'channel'));
  fillFilterSelect('filter-video-category', 'Tất cả loại video', getCatalogList('video_editor', 'task_type'));

  fillDatalist('datalist-ads-task_type', getCatalogList('performance_ads', 'task_type'));
  fillFilterSelect('filter-ads-channel', 'Tất cả kênh / loại task', getCatalogList('performance_ads', 'task_type'));

  // Nạp danh sách KPI riêng vào form nhập task của các thành viên tùy chỉnh
  const customRoles = allJobRoles.filter((r) => !CORE_ROLE_CODES.includes(r.code));
  for (const r of customRoles) {
    const roleKpis = kpiDefinitions.filter((d) => d.role_code === r.code);
    const sel = document.getElementById(`select-custom-kpi-${r.code}`);
    if (sel) {
      sel.innerHTML =
        roleKpis
          .map(
            (d) =>
              `<option value="${escapeHtml(d.metric_code)}">KPI riêng: ${escapeHtml(d.metric_name)} (${escapeHtml(d.unit)})</option>`
          )
          .join('') + `<option value="ADHOC_KPI">+ Task phát sinh (Cộng điểm KPI riêng)</option>`;
    }
    fillDatalist(`datalist-custom-channel-${r.code}`, getCatalogList(r.code, 'channel'));
  }
}

function fillDatalist(listId, items) {
  const el = document.getElementById(listId);
  if (!el) return;
  el.innerHTML = items.map((i) => `<option value="${escapeHtml(i.name)}"></option>`).join('');
}

function fillFilterSelect(selectId, defaultLabel, items) {
  const el = document.getElementById(selectId);
  if (!el) return;
  const prev = el.value;
  el.innerHTML =
    `<option value="">${defaultLabel}</option>` +
    items.map((i) => `<option value="${escapeHtml(i.name)}">${escapeHtml(i.name)}</option>`).join('');
  el.value = prev;
}

async function ensureCatalogEntryExists(roleCode, catalogType, name, kpiMetricCode) {
  const cleanName = (name || '').trim();
  if (!cleanName) return;

  const exists = catalogItems.some(
    (c) => c.role_code === roleCode && c.catalog_type === catalogType && c.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (exists) return;

  const resolvedMetric =
    catalogType === 'task_type'
      ? kpiMetricCode && kpiMetricCode !== 'AUTO'
        ? kpiMetricCode
        : FIXED_CATEGORY_TO_METRIC[cleanName] || 'ADHOC_KPI'
      : null;

  catalogItems.push({
    role_code: roleCode,
    catalog_type: catalogType,
    name: cleanName,
    kpi_metric_code: resolvedMetric
  });
  populateDynamicDatalists();

  await supabase.from('task_catalog').upsert(
    {
      role_code: roleCode,
      catalog_type: catalogType,
      name: cleanName,
      kpi_metric_code: resolvedMetric,
      is_active: true
    },
    { onConflict: 'role_code,catalog_type,name' }
  );
}

// ============================================================================
// 4. QUẢN LÝ THÊM / BỚT THÀNH VIÊN & SET KPI RIÊNG ĐỘC LẬP
// ============================================================================

document.getElementById('btn-open-members-modal')?.addEventListener('click', () => openMembersModal());
document.getElementById('btn-summary-add-member')?.addEventListener('click', () => openMembersModal());

function openMembersModal() {
  if (currentRoleCode !== 'marketing_manager') return;
  resetNewMemberBuilder();
  renderMembersDirectoryTable();
  document.getElementById('member-kpi-editor-box').classList.add('hidden');
  document.getElementById('members-modal').classList.remove('hidden');
}

function resetNewMemberBuilder() {
  document.getElementById('form-create-member').reset();
  const tbody = document.getElementById('new-member-kpi-rows');
  tbody.innerHTML = '';
  addKpiBuilderRow({ name: '', unit: 'Task', weight: 50, target: 10, direction: 'higher_is_better' });
  addKpiBuilderRow({ name: '', unit: '%', weight: 50, target: 0.95, direction: 'higher_is_better' });
  updateNewMemberWeightBadge();
}

function addKpiBuilderRow(item = { name: '', unit: 'Task', weight: 25, target: 10, direction: 'higher_is_better' }) {
  const tbody = document.getElementById('new-member-kpi-rows');
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><input type="text" class="kb-name" placeholder="VD: Số phiên Livestream / Thiết kế..." value="${escapeHtml(item.name)}" required /></td>
    <td><input type="text" class="kb-unit" placeholder="Phiên / VNĐ / %..." value="${escapeHtml(item.unit)}" style="width:95px;" required /></td>
    <td><input type="number" class="kb-weight" min="1" max="100" step="1" value="${item.weight}" style="width:85px;" required /></td>
    <td><input type="number" class="kb-target" min="0.01" step="any" value="${item.target}" style="width:125px;" required /></td>
    <td>
      <select class="kb-direction" style="width:155px;">
        <option value="higher_is_better" ${item.direction === 'higher_is_better' ? 'selected' : ''}>Càng cao càng tốt</option>
        <option value="lower_is_better" ${item.direction === 'lower_is_better' ? 'selected' : ''}>Càng thấp càng tốt</option>
      </select>
    </td>
    <td><button type="button" class="btn-del kb-remove-row">Xóa</button></td>
  `;
  tbody.appendChild(tr);
  updateNewMemberWeightBadge();
}

function updateNewMemberWeightBadge() {
  const weights = Array.from(document.querySelectorAll('#new-member-kpi-rows .kb-weight')).map((el) => Number(el.value) || 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  const badge = document.getElementById('new-member-weight-total');
  badge.textContent = `Tổng trọng số: ${sum}%`;
  badge.className = `badge ${Math.abs(sum - 100) < 0.01 ? 'badge-good' : 'badge-warn'}`;
}

document.getElementById('btn-add-kpi-builder-row').addEventListener('click', () => addKpiBuilderRow());

document.getElementById('new-member-kpi-rows').addEventListener('input', (e) => {
  if (e.target.classList.contains('kb-weight')) {
    updateNewMemberWeightBadge();
  }
});

document.getElementById('new-member-kpi-rows').addEventListener('click', (e) => {
  const rm = e.target.closest('.kb-remove-row');
  if (!rm) return;
  const rows = document.querySelectorAll('#new-member-kpi-rows tr');
  if (rows.length <= 1) {
    alert('Mỗi thành viên cần có ít nhất 1 tiêu chí KPI riêng.');
    return;
  }
  rm.closest('tr').remove();
  updateNewMemberWeightBadge();
});

document.getElementById('new-member-preset').addEventListener('change', (e) => {
  const key = e.target.value;
  if (!MEMBER_KPI_PRESETS[key]) return;
  const tbody = document.getElementById('new-member-kpi-rows');
  tbody.innerHTML = '';
  MEMBER_KPI_PRESETS[key].forEach((item) => addKpiBuilderRow(item));
  updateNewMemberWeightBadge();
});

function slugifyRoleCode(title) {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `${base || 'member'}_${Date.now().toString().slice(-4)}`;
}

// Tạo Thành viên mới + Bộ KPI riêng độc lập + Chỉ tiêu 13 tháng
document.getElementById('form-create-member').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (currentRoleCode !== 'marketing_manager') return;

  const title = document.getElementById('new-member-title').value.trim();
  const email = document.getElementById('new-member-email').value.trim().toLowerCase();
  const empType = document.getElementById('new-member-type').value;

  const kpiRows = Array.from(document.querySelectorAll('#new-member-kpi-rows tr')).map((tr, idx) => ({
    name: tr.querySelector('.kb-name').value.trim(),
    unit: tr.querySelector('.kb-unit').value.trim(),
    weightPct: Number(tr.querySelector('.kb-weight').value) || 0,
    target: Number(tr.querySelector('.kb-target').value) || 1,
    direction: tr.querySelector('.kb-direction').value,
    sortOrder: idx + 1
  }));

  if (!title || !email || kpiRows.length === 0) return;

  const sumWeight = kpiRows.reduce((a, b) => a + b.weightPct, 0);
  if (Math.abs(sumWeight - 100) > 0.01) {
    if (!confirm(`Tổng trọng số hiện tại là ${sumWeight}% (khác 100%). Bạn vẫn muốn tiếp tục tạo chứ?`)) {
      return;
    }
  }

  const submitBtn = document.getElementById('btn-submit-new-member');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Đang khởi tạo...';

  try {
    const roleCode = slugifyRoleCode(title);
    const nextOrder = allJobRoles.length + 1;

    // 1. Tạo chức danh mới trong job_roles
    const { error: roleErr } = await supabase.from('job_roles').insert({
      code: roleCode,
      title,
      employment_type: empType,
      description: `Vị trí chuyên trách: ${title}`,
      is_system: false,
      sort_order: nextOrder
    });
    if (roleErr) throw roleErr;

    // 2. Lưu vào danh bạ thành viên team_members
    const { error: tmErr } = await supabase.from('team_members').upsert({
      email,
      role_code: roleCode,
      display_title: title,
      is_active: true
    });
    if (tmErr) throw tmErr;

    // 3. Tạo bộ tiêu chí KPI riêng trong kpi_definitions
    const defsToInsert = kpiRows.map((k, i) => ({
      role_code: roleCode,
      metric_code: `${roleCode.toUpperCase()}_KPI_${i + 1}`,
      metric_name: k.name,
      unit: k.unit,
      weight: Math.round((k.weightPct / 100) * 10000) / 10000,
      direction: k.direction,
      sort_order: k.sortOrder,
      notes: `KPI riêng của ${title}`
    }));

    const { data: insertedDefs, error: defErr } = await supabase
      .from('kpi_definitions')
      .insert(defsToInsert)
      .select('*');
    if (defErr) throw defErr;

    // 4. Khởi tạo chỉ tiêu 13 tháng (12/2026 - 12/2027) cho từng KPI riêng
    const periodsToUse = allPeriods.length > 0 ? allPeriods.map((p) => p.period_month) : [currentPeriod];
    const targetsPayload = [];
    for (const pm of periodsToUse) {
      insertedDefs.forEach((def, idx) => {
        targetsPayload.push({
          period_month: pm,
          kpi_id: def.id,
          target_value: kpiRows[idx].target
        });
      });
    }
    const { error: tgtErr } = await supabase.from('kpi_monthly_targets').insert(targetsPayload);
    if (tgtErr) throw tgtErr;

    // 5. Tạo sẵn gợi ý danh mục task & kênh cho thành viên mới
    const catalogPayload = [
      ...insertedDefs.map((def, idx) => ({
        role_code: roleCode,
        catalog_type: 'task_type',
        name: def.metric_name,
        kpi_metric_code: def.metric_code,
        sort_order: idx + 1
      })),
      { role_code: roleCode, catalog_type: 'channel', name: 'Nội bộ', kpi_metric_code: null, sort_order: 1 },
      { role_code: roleCode, catalog_type: 'channel', name: 'Shopee / TMĐT', kpi_metric_code: null, sort_order: 2 },
      { role_code: roleCode, catalog_type: 'channel', name: 'Social / Fanpage', kpi_metric_code: null, sort_order: 3 }
    ];
    await supabase.from('task_catalog').insert(catalogPayload);

    // 6. Tải lại danh sách chức danh, cập nhật tab động và chuyển sang tab của thành viên mới
    await loadSystemRolesAndMembers();
    const nonManagerRoles = allJobRoles.filter((r) => r.code !== 'marketing_manager');
    allowedTabs = ['summary', ...nonManagerRoles.map((r) => r.code)];

    buildDynamicRoleTabsAndSections();
    applyRoleTabVisibility(roleCode);
    await loadCatalogAndDefinitions();
    syncDefaultFormDates();
    await refreshAllData();

    renderMembersDirectoryTable();
    resetNewMemberBuilder();
    alert(
      `Đã tạo thành công "${title}" cùng bộ ${insertedDefs.length} tiêu chí KPI riêng!

Lưu ý: Để nhân sự đăng nhập bằng email "${email}", hãy tạo tài khoản email này trong Supabase Authentication > Users (hệ thống sẽ tự động gắn đúng tab & bộ KPI riêng này).`
    );
  } catch (err) {
    alert(`Không thể tạo thành viên mới (${err.message}). Hãy đảm bảo bạn đã chạy file supabase/schema.sql v5.`);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '✓ Tạo Thành viên & Khởi tạo Tab KPI riêng';
  }
});

function renderMembersDirectoryTable() {
  const tbody = document.getElementById('members-directory-tbody');
  if (!tbody) return;

  const nonManagerRoles = allJobRoles.filter((r) => r.code !== 'marketing_manager');
  tbody.innerHTML = nonManagerRoles
    .map((r) => {
      const member = allTeamMembers.find((m) => m.role_code === r.code);
      const roleKpis = kpiDefinitions.filter((d) => d.role_code === r.code);
      const isCore = CORE_ROLE_CODES.includes(r.code);

      return `
        <tr>
          <td><strong>${escapeHtml(r.title)}</strong></td>
          <td><code>${escapeHtml(member?.email || '--')}</code></td>
          <td>${r.employment_type === 'collaborator' ? 'Cộng tác viên (CTV)' : 'Chính thức'}</td>
          <td><strong>${roleKpis.length}</strong> tiêu chí</td>
          <td>${isCore ? '<span class="badge badge-neutral">Bộ phận cốt lõi</span>' : '<span class="badge badge-adhoc">Tùy chỉnh riêng</span>'}</td>
          <td>
            <div class="action-btns">
              <button type="button" class="btn-act" data-edit-member-kpis="${escapeHtml(r.code)}">Tùy chỉnh KPI riêng</button>
              ${
                !isCore
                  ? `<button type="button" class="btn-del" data-delete-member="${escapeHtml(r.code)}">Xóa thành viên</button>`
                  : ''
              }
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// Mở khung tùy chỉnh KPI riêng của 1 thành viên bất kỳ & Xóa thành viên tùy chỉnh
document.addEventListener('click', async (e) => {
  const editKpiBtn = e.target.closest('[data-edit-member-kpis]');
  if (editKpiBtn) {
    await openMemberKpiEditor(editKpiBtn.dataset.editMemberKpis);
    return;
  }

  const delMemberBtn = e.target.closest('[data-delete-member]');
  if (delMemberBtn) {
    const roleCode = delMemberBtn.dataset.deleteMember;
    const roleObj = allJobRoles.find((r) => r.code === roleCode);
    if (
      !confirm(
        `Bạn có chắc muốn xóa thành viên "${roleObj?.title || roleCode}" cùng toàn bộ KPI riêng và nhật ký task của vị trí này?`
      )
    ) {
      return;
    }

    const { error } = await supabase.from('job_roles').delete().eq('code', roleCode);
    if (error) {
      alert(`Không thể xóa thành viên (${error.message}).`);
      return;
    }

    await loadSystemRolesAndMembers();
    const nonManagerRoles = allJobRoles.filter((r) => r.code !== 'marketing_manager');
    allowedTabs = ['summary', ...nonManagerRoles.map((r) => r.code)];
    buildDynamicRoleTabsAndSections();
    applyRoleTabVisibility('summary');
    await loadCatalogAndDefinitions();
    await refreshAllData();
    renderMembersDirectoryTable();
    document.getElementById('member-kpi-editor-box').classList.add('hidden');
  }
});

async function openMemberKpiEditor(roleCode) {
  const roleObj = allJobRoles.find((r) => r.code === roleCode);
  document.getElementById('edit-kpi-role-code').value = roleCode;
  document.getElementById('member-kpi-editor-title').textContent = `C. Bộ KPI Riêng của: ${roleObj?.title || roleCode}`;

  const { data: items } = await supabase
    .from('v_kpi_monthly_scorecard')
    .select('*')
    .eq('period_month', currentPeriod)
    .eq('role_code', roleCode)
    .order('sort_order', { ascending: true });

  const tbody = document.getElementById('member-specific-kpis-tbody');
  tbody.innerHTML = (items || [])
    .map(
      (i) => `
      <tr>
        <td><strong>${escapeHtml(i.metric_name)}</strong></td>
        <td>${escapeHtml(i.unit)}</td>
        <td>
          <input type="number" id="mkpi-w-${i.metric_code}" min="1" max="100" step="1" value="${Math.round(Number(i.weight) * 100)}" style="width:80px;" /> %
        </td>
        <td>
          <input type="number" id="mkpi-t-${i.metric_code}" min="0.01" step="any" value="${Number(i.target_value)}" style="width:130px;" />
        </td>
        <td>
          <div class="action-btns">
            <button type="button" class="btn-act" data-save-mkpi="${i.metric_code}" data-role="${escapeHtml(roleCode)}">Lưu</button>
            <button type="button" class="btn-del" data-del-mkpi="${i.metric_code}" data-role="${escapeHtml(roleCode)}">Xóa</button>
          </div>
        </td>
      </tr>
    `
    )
    .join('');

  document.getElementById('member-kpi-editor-box').classList.remove('hidden');
}

// Thêm 1 tiêu chí KPI riêng mới vào thành viên đang chọn
document.getElementById('form-add-single-kpi').addEventListener('submit', async (e) => {
  e.preventDefault();
  const roleCode = document.getElementById('edit-kpi-role-code').value;
  const name = document.getElementById('single-kpi-name').value.trim();
  const unit = document.getElementById('single-kpi-unit').value.trim();
  const weightPct = Number(document.getElementById('single-kpi-weight').value) || 10;
  const targetVal = Number(document.getElementById('single-kpi-target').value) || 1;
  const direction = document.getElementById('single-kpi-direction').value;

  const metricCode = `${roleCode.toUpperCase()}_CUSTOM_${Date.now().toString().slice(-5)}`;
  const nextOrder = kpiDefinitions.filter((d) => d.role_code === roleCode).length + 1;

  const { data: newDef, error } = await supabase
    .from('kpi_definitions')
    .insert({
      role_code: roleCode,
      metric_code: metricCode,
      metric_name: name,
      unit,
      weight: Math.round((weightPct / 100) * 10000) / 10000,
      direction,
      sort_order: nextOrder
    })
    .select('*')
    .single();

  if (error) {
    alert(`Không thể thêm KPI (${error.message}).`);
    return;
  }

  const periodsToUse = allPeriods.length > 0 ? allPeriods.map((p) => p.period_month) : [currentPeriod];
  await supabase.from('kpi_monthly_targets').insert(
    periodsToUse.map((pm) => ({
      period_month: pm,
      kpi_id: newDef.id,
      target_value: targetVal
    }))
  );

  e.target.reset();
  document.getElementById('edit-kpi-role-code').value = roleCode;
  await loadCatalogAndDefinitions();
  await openMemberKpiEditor(roleCode);
  renderMembersDirectoryTable();
  await refreshAllData();
});

// Lưu hoặc Xóa từng dòng KPI riêng của thành viên
document.addEventListener('click', async (e) => {
  const saveBtn = e.target.closest('[data-save-mkpi]');
  if (saveBtn) {
    const metricCode = saveBtn.dataset.saveMkpi;
    const roleCode = saveBtn.dataset.role;
    const def = kpiDefinitions.find((d) => d.metric_code === metricCode);
    const wPct = Number(document.getElementById(`mkpi-w-${metricCode}`)?.value);
    const tVal = Number(document.getElementById(`mkpi-t-${metricCode}`)?.value);

    if (!def || wPct <= 0 || tVal <= 0) {
      alert('Trọng số và chỉ tiêu phải lớn hơn 0.');
      return;
    }

    await Promise.all([
      supabase.from('kpi_definitions').update({ weight: Math.round((wPct / 100) * 10000) / 10000 }).eq('id', def.id),
      supabase
        .from('kpi_monthly_targets')
        .update({ target_value: tVal, updated_by: currentProfile?.id })
        .eq('period_month', currentPeriod)
        .eq('kpi_id', def.id)
    ]);

    saveBtn.textContent = '✓ Đã lưu';
    setTimeout(() => (saveBtn.textContent = 'Lưu'), 1200);
    await loadCatalogAndDefinitions();
    await refreshAllData();
    return;
  }

  const delBtn = e.target.closest('[data-del-mkpi]');
  if (delBtn) {
    const metricCode = delBtn.dataset.delMkpi;
    const roleCode = delBtn.dataset.role;
    const def = kpiDefinitions.find((d) => d.metric_code === metricCode);
    if (!def) return;
    if (!confirm(`Xóa tiêu chí KPI "${def.metric_name}" khỏi thành viên này?`)) return;

    await supabase.from('kpi_definitions').delete().eq('id', def.id);
    await loadCatalogAndDefinitions();
    await openMemberKpiEditor(roleCode);
    renderMembersDirectoryTable();
    await refreshAllData();
  }
});

// ============================================================================
// 5. QUẢN LÝ DANH MỤC GỢI Ý LOẠI TASK & KÊNH
// ============================================================================

document.addEventListener('click', (e) => {
  const manageCatBtn = e.target.closest('[data-manage-catalog]');
  if (manageCatBtn) {
    openCatalogModal(manageCatBtn.dataset.manageCatalog, 'task_type');
  }
});

function openCatalogModal(roleCode, defaultType = 'task_type') {
  const roleObj = allJobRoles.find((r) => r.code === roleCode);
  document.getElementById('catalog-modal-title').textContent = `Danh mục Gợi ý Loại Task & Kênh — ${roleObj?.title || roleCode}`;
  document.getElementById('catalog-role-code').value = roleCode;
  document.getElementById('catalog-type-select').value = defaultType;

  const kpiSelect = document.getElementById('catalog-kpi-select');
  const roleDefs = kpiDefinitions.filter((d) => d.role_code === roleCode && d.unit !== '%' && d.unit !== 'Lần');
  kpiSelect.innerHTML =
    `<option value="ADHOC_KPI">Task phát sinh (Cộng điểm KPI riêng)</option>` +
    roleDefs.map((d) => `<option value="${d.metric_code}">Cộng vào KPI: ${escapeHtml(d.metric_name)}</option>`).join('');

  toggleCatalogKpiGroup();
  renderCatalogTable(roleCode);
  document.getElementById('catalog-modal').classList.remove('hidden');
}

document.getElementById('catalog-type-select').addEventListener('change', toggleCatalogKpiGroup);

function toggleCatalogKpiGroup() {
  const typeVal = document.getElementById('catalog-type-select').value;
  document.getElementById('catalog-kpi-map-group').classList.toggle('hidden', typeVal === 'channel');
}

function renderCatalogTable(roleCode) {
  const list = catalogItems.filter((c) => c.role_code === roleCode);
  const defMap = Object.fromEntries(kpiDefinitions.map((d) => [d.metric_code, d.metric_name]));

  document.getElementById('catalog-list-tbody').innerHTML =
    list.length === 0
      ? `<tr><td colspan="4" class="empty-cell">Chưa có danh mục nào.</td></tr>`
      : list
          .map((item) => {
            let kpiLabel = 'Kênh triển khai';
            if (item.catalog_type === 'task_type') {
              if (!item.kpi_metric_code || item.kpi_metric_code === 'ADHOC_KPI') {
                kpiLabel = 'Task phát sinh (Cộng điểm KPI riêng)';
              } else if (item.kpi_metric_code === 'FIXED_ADS') {
                kpiLabel = 'Chiến dịch Ads chuẩn';
              } else {
                kpiLabel = defMap[item.kpi_metric_code] || item.kpi_metric_code;
              }
            }
            return `
              <tr>
                <td><span class="badge ${item.catalog_type === 'task_type' ? 'badge-good' : 'badge-neutral'}">${
              item.catalog_type === 'task_type' ? 'Loại Task' : 'Kênh'
            }</span></td>
                <td><strong>${escapeHtml(item.name)}</strong></td>
                <td style="font-size:12px;color:#6B7280;">${escapeHtml(kpiLabel)}</td>
                <td>
                  ${
                    item.id
                      ? `<button type="button" class="btn-del" data-del-catalog="${item.id}" data-role="${roleCode}">Xóa bớt</button>`
                      : `<span style="font-size:11px;color:#9CA3AF;">Gợi ý hệ thống</span>`
                  }
                </td>
              </tr>
            `;
          })
          .join('');
}

document.getElementById('form-add-catalog').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const role_code = fd.get('role_code');
  const catalog_type = fd.get('catalog_type');
  const name = String(fd.get('name') || '').trim();
  const kpi_metric_code = catalog_type === 'task_type' ? fd.get('kpi_metric_code') || 'ADHOC_KPI' : null;

  if (!name) return;

  await supabase.from('task_catalog').upsert(
    {
      role_code,
      catalog_type,
      name,
      kpi_metric_code,
      is_active: true
    },
    { onConflict: 'role_code,catalog_type,name' }
  );

  document.getElementById('catalog-name-input').value = '';
  await loadCatalogAndDefinitions();
  renderCatalogTable(role_code);
});

document.addEventListener('click', async (e) => {
  const delCatBtn = e.target.closest('[data-del-catalog]');
  if (delCatBtn) {
    const id = delCatBtn.dataset.delCatalog;
    const roleCode = delCatBtn.dataset.role;
    if (!confirm('Xóa bớt gợi ý này khỏi danh sách?')) return;

    await supabase.from('task_catalog').delete().eq('id', id);
    await loadCatalogAndDefinitions();
    renderCatalogTable(roleCode);
  }

  const closeModalBtn = e.target.closest('[data-close-modal]');
  if (closeModalBtn) {
    document.getElementById(closeModalBtn.dataset.closeModal)?.classList.add('hidden');
  }
});

// ============================================================================
// 6. KỲ BÁO CÁO & TẢI DỮ LIỆU ĐỒNG BỘ
// ============================================================================

async function loadPeriods() {
  const { data: periods } = await supabase
    .from('reporting_periods')
    .select('*')
    .order('period_month', { ascending: true });

  allPeriods = periods || [];
  const select = document.getElementById('period-select');
  select.innerHTML = allPeriods
    .map(
      (p) =>
        `<option value="${p.period_month}" ${p.period_month === currentPeriod ? 'selected' : ''}>${p.period_label}</option>`
    )
    .join('');

  select.onchange = async (e) => {
    currentPeriod = e.target.value;
    syncDefaultFormDates();
    await refreshAllData();
  };
}

function syncDefaultFormDates() {
  document.querySelectorAll('form.entry-form input[type="date"][name$="_date"]').forEach((inp) => {
    if (!inp.name.startsWith('deadline')) {
      inp.value = currentPeriod;
    }
  });
}

async function refreshAllData() {
  const logTasks = [];
  if (allowedTabs.includes('content_marketing') || allowedTabs.includes('summary')) {
    logTasks.push(fetchContentLogs());
  }
  if (allowedTabs.includes('video_editor') || allowedTabs.includes('summary')) {
    logTasks.push(fetchVideoLogs());
  }
  if (allowedTabs.includes('performance_ads') || allowedTabs.includes('summary')) {
    logTasks.push(fetchAdsLogs());
  }
  const hasCustomTabs = allowedTabs.some((t) => !['summary', ...CORE_ROLE_CODES].includes(t));
  if (hasCustomTabs || allowedTabs.includes('summary')) {
    logTasks.push(fetchCustomMemberLogs());
  }

  await Promise.all(logTasks);

  const renderTasks = [];
  for (const tabKey of allowedTabs) {
    if (tabKey === 'summary') {
      renderTasks.push(renderExecutiveDashboard());
    } else {
      renderTasks.push(renderDepartmentSection(tabKey));
    }
  }

  await Promise.all(renderTasks);
}

async function fetchContentLogs() {
  const { data } = await supabase
    .from('content_logs')
    .select('*')
    .eq('period_month', currentPeriod)
    .order('publish_date', { ascending: false })
    .order('created_at', { ascending: false });
  cachedContentLogs = data || [];
}

async function fetchVideoLogs() {
  const { data } = await supabase
    .from('video_logs')
    .select('*')
    .eq('period_month', currentPeriod)
    .order('delivery_date', { ascending: false })
    .order('created_at', { ascending: false });
  cachedVideoLogs = data || [];
}

async function fetchAdsLogs() {
  const { data } = await supabase
    .from('ads_daily_logs')
    .select('*')
    .eq('period_month', currentPeriod)
    .order('ad_date', { ascending: false })
    .order('created_at', { ascending: false });
  cachedAdsLogs = data || [];
}

async function fetchCustomMemberLogs() {
  const { data } = await supabase
    .from('custom_member_logs')
    .select('*')
    .eq('period_month', currentPeriod)
    .order('task_date', { ascending: false })
    .order('created_at', { ascending: false });
  cachedCustomLogs = data || [];
}

async function renderDepartmentSection(roleCode) {
  if (roleCode === 'content_marketing') {
    renderFilteredContentLogs();
  } else if (roleCode === 'video_editor') {
    renderFilteredVideoLogs();
  } else if (roleCode === 'performance_ads') {
    renderFilteredAdsLogs();
  } else {
    renderFilteredCustomMemberLogs(roleCode);
  }

  renderTaskBreakdownTable(roleCode, getLogsByRole(roleCode));
  const scorecardItems = await renderRoleScorecard(roleCode);
  renderDepartmentOverviewCards(roleCode, getLogsByRole(roleCode), scorecardItems);
}

// ============================================================================
// 7. OVERVIEW TỔNG HỢP TASK CỦA TỪNG BỘ PHẬN / THÀNH VIÊN (5 SCORECARDS)
// ============================================================================

function renderDepartmentOverviewCards(roleCode, rows, scorecardItems) {
  const cardsContainer = document.getElementById(`overview-cards-${roleCode}`);
  const badgeEl = document.getElementById(`overview-badge-${roleCode}`);
  if (!cardsContainer) return;

  const periodLabel = `${currentPeriod.slice(5, 7)}/${currentPeriod.slice(0, 4)}`;
  if (badgeEl) {
    badgeEl.textContent = `Kỳ: ${periodLabel} • ${rows.length} đầu việc`;
  }

  const ov = computeDepartmentTaskOverview(roleCode, rows, scorecardItems);
  const itemMap = Object.fromEntries((scorecardItems || []).map((i) => [i.metric_code, i]));

  if (roleCode === 'content_marketing') {
    const postsActual = Number(itemMap['CNT_POSTS']?.actual_value || 0);
    const postsTarget = Number(itemMap['CNT_POSTS']?.target_value || 20);
    const scriptsActual = Number(itemMap['CNT_SCRIPTS']?.actual_value || 0);
    const scriptsTarget = Number(itemMap['CNT_SCRIPTS']?.target_value || 12);
    const totalViews = rows.reduce((s, r) => s + (Number(r.views_or_interactions) || 0), 0);

    cardsContainer.innerHTML = `
      <div class="card">
        <div class="card-header">TỔNG ĐIỂM KPI CONTENT</div>
        <div class="card-body">
          <div class="card-value">${fmtPct(ov.finalScore)}</div>
          <div class="card-sub">Xếp loại: ${ov.rating} (Cố định: ${fmtPct(ov.fixedScore)})</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TIẾN ĐỘ TASK BỘ PHẬN</div>
        <div class="card-body">
          <div class="card-value">${ov.completedTasks} / ${ov.totalTasks} task</div>
          <div class="card-sub">Hoàn thành: ${fmtPct(ov.taskCompletionRate)} • Đang xử lý: ${ov.inProgressTasks}</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">SẢN LƯỢNG BÀI &amp; KỊCH BẢN</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(postsActual)}/${fmtNum(postsTarget)} Bài • ${fmtNum(scriptsActual)}/${fmtNum(scriptsTarget)} KB</div>
          <div class="card-sub">Đạt ${postsTarget > 0 ? fmtPct(postsActual / postsTarget) : '0%'} chỉ tiêu bài đăng</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TỔNG VIEWS &amp; TƯƠNG TÁC</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(totalViews)}</div>
          <div class="card-sub">Trung bình: ${ov.totalTasks > 0 ? fmtNum(totalViews / ov.totalTasks) : 0} lượt / task</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TASK PHÁT SINH RIÊNG</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(ov.adhoc.completedQty)} / ${fmtNum(ov.adhoc.assignedQty)}</div>
          <div class="card-sub">${ov.adhoc.taskCount} đầu việc • Cộng KPI: +${fmtPct(ov.adhoc.bonusScore)}</div>
        </div>
      </div>
    `;
    return;
  }

  if (roleCode === 'video_editor') {
    const shortActual = Number(itemMap['VID_SHORT']?.actual_value || 0);
    const shortTarget = Number(itemMap['VID_SHORT']?.target_value || 20);
    const adsActual = Number(itemMap['VID_ADS_B2B']?.actual_value || 0);
    const adsTarget = Number(itemMap['VID_ADS_B2B']?.target_value || 4);
    const totalViews = rows.reduce((s, r) => s + (Number(r.actual_views) || 0), 0);
    const viralCount = rows.filter((r) => Number(r.actual_views) >= 10000).length;

    cardsContainer.innerHTML = `
      <div class="card">
        <div class="card-header">TỔNG ĐIỂM KPI VIDEO EDITOR</div>
        <div class="card-body">
          <div class="card-value">${fmtPct(ov.finalScore)}</div>
          <div class="card-sub">Xếp loại: ${ov.rating} (Cố định: ${fmtPct(ov.fixedScore)})</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TIẾN ĐỘ DỰNG &amp; BÀN GIAO CLIP</div>
        <div class="card-body">
          <div class="card-value">${ov.completedTasks} / ${ov.totalTasks} clip</div>
          <div class="card-sub">Hoàn thiện: ${fmtPct(ov.taskCompletionRate)} • Chờ/Đang sửa: ${ov.inProgressTasks}</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">SẢN LƯỢNG THEO ĐỊNH DẠNG</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(shortActual)}/${fmtNum(shortTarget)} Short • ${fmtNum(adsActual)}/${fmtNum(adsTarget)} Ads</div>
          <div class="card-sub">Tổng clip hoàn thiện: ${fmtNum(shortActual + adsActual)} video</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TỔNG VIEWS &amp; CLIP VIRAL</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(totalViews)} views</div>
          <div class="card-sub">Đạt mốc &ge;10k views: ${viralCount} clip</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TASK PHÁT SINH RIÊNG</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(ov.adhoc.completedQty)} / ${fmtNum(ov.adhoc.assignedQty)}</div>
          <div class="card-sub">${ov.adhoc.taskCount} đầu việc • Cộng KPI: +${fmtPct(ov.adhoc.bonusScore)}</div>
        </div>
      </div>
    `;
    return;
  }

  if (roleCode === 'performance_ads') {
    const totalSpend = rows.reduce((s, r) => s + (Number(r.ad_spend) || 0), 0);
    const totalMess = rows.reduce((s, r) => s + (Number(r.mess_count) || 0), 0);
    const totalLeads = rows.reduce((s, r) => s + (Number(r.lead_count) || 0), 0);
    const convRev = rows.reduce((s, r) => s + (Number(r.conversion_revenue) || 0), 0);
    const ecomRev = rows.reduce((s, r) => s + (Number(r.ecommerce_revenue) || 0), 0);
    const totalRev = convRev + ecomRev;
    const roas = totalSpend > 0 ? totalRev / totalSpend : 0;
    const cpl = totalLeads > 0 ? totalSpend / totalLeads : 0;

    cardsContainer.innerHTML = `
      <div class="card">
        <div class="card-header">TỔNG ĐIỂM KPI PERFORMANCE ADS</div>
        <div class="card-body">
          <div class="card-value">${fmtPct(ov.finalScore)}</div>
          <div class="card-sub">Xếp loại: ${ov.rating} (Cố định: ${fmtPct(ov.fixedScore)})</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">NGÂN SÁCH &amp; CHI PHÍ / LEAD</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(totalSpend)} đ</div>
          <div class="card-sub">CPL trung bình: ${fmtNum(cpl)}đ</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">HIỆU QUẢ MESS &amp; LEADS</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(totalMess)} Mess / ${fmtNum(totalLeads)} Leads</div>
          <div class="card-sub">${ov.totalTasks} chiến dịch &amp; task trong kỳ</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">DOANH THU &amp; ROAS ADS</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(totalRev)} đ</div>
          <div class="card-sub">ROAS: ${roas.toFixed(2)}x (Shopee: ${fmtNum(ecomRev)}đ)</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TASK PHÁT SINH RIÊNG</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(ov.adhoc.completedQty)} / ${fmtNum(ov.adhoc.assignedQty)}</div>
          <div class="card-sub">${ov.adhoc.taskCount} đầu việc • Cộng KPI: +${fmtPct(ov.adhoc.bonusScore)}</div>
        </div>
      </div>
    `;
    return;
  }

  // Overview cho bất kỳ Thành viên / Chức danh tùy chỉnh nào được thêm mới
  const metKpiCount = (scorecardItems || []).filter((i) => Number(i.capped_completion_ratio) >= 1).length;
  const totalKpiCount = (scorecardItems || []).length;

  cardsContainer.innerHTML = `
    <div class="card">
      <div class="card-header">TỔNG ĐIỂM KPI RIÊNG THÁNG</div>
      <div class="card-body">
        <div class="card-value">${fmtPct(ov.finalScore)}</div>
        <div class="card-sub">Xếp loại: ${ov.rating} (KPI riêng: ${fmtPct(ov.fixedScore)})</div>
      </div>
    </div>
    <div class="card">
      <div class="card-header">TỔNG SỐ TASK CỦA THÀNH VIÊN</div>
      <div class="card-body">
        <div class="card-value">${ov.completedTasks} / ${ov.totalTasks} task</div>
        <div class="card-sub">Tỷ lệ hoàn thành: ${fmtPct(ov.taskCompletionRate)}</div>
      </div>
    </div>
    <div class="card">
      <div class="card-header">TIẾN ĐỘ CÔNG VIỆC</div>
      <div class="card-body">
        <div class="card-value">${ov.completedTasks} Xong • ${ov.inProgressTasks} Đang làm</div>
        <div class="card-sub">Theo dõi trực tiếp theo kỳ ${periodLabel}</div>
      </div>
    </div>
    <div class="card">
      <div class="card-header">TIÊU CHÍ KPI RIÊNG ĐẠT CHUẨN</div>
      <div class="card-body">
        <div class="card-value">${metKpiCount} / ${totalKpiCount} KPI</div>
        <div class="card-sub">Bộ KPI thiết lập độc lập theo chức năng</div>
      </div>
    </div>
    <div class="card">
      <div class="card-header">TASK PHÁT SINH NGOÀI KPI</div>
      <div class="card-body">
        <div class="card-value">${fmtNum(ov.adhoc.completedQty)} / ${fmtNum(ov.adhoc.assignedQty)}</div>
        <div class="card-sub">${ov.adhoc.taskCount} đầu việc • Cộng KPI: +${fmtPct(ov.adhoc.bonusScore)}</div>
      </div>
    </div>
  `;
}

// ============================================================================
// 8. BẢNG TỔNG HỢP THEO TỪNG LOẠI TASK & BẢNG CHẤM ĐIỂM KPI
// ============================================================================

function renderTaskBreakdownTable(roleCode, rows) {
  const tbody = document.getElementById(`breakdown-${roleCode}-tbody`);
  if (!tbody) return;

  const isCore = CORE_ROLE_CODES.includes(roleCode);
  const defMap = Object.fromEntries(kpiDefinitions.map((d) => [d.metric_code, d.metric_name]));
  const groups = new Map();

  for (const r of rows) {
    let catName = 'Khác';
    if (roleCode === 'performance_ads') {
      catName = r.campaign_channel || 'Khác';
    } else if (isCore) {
      catName = r.task_category || 'Khác';
    } else {
      const mCode = getResolvedMetricForRow(roleCode, r);
      catName = mCode !== 'ADHOC_KPI' && defMap[mCode] ? defMap[mCode] : r.task_category || 'Task phát sinh';
    }

    const isAdhoc = isRowAdhoc(roleCode, r);
    const done = isRowCompleted(roleCode, r);
    const tQty = Math.max(1, Number(r.target_quantity) || 1);
    const aQty = Math.max(0, Number(isCore ? (r.quantity ?? 1) : (r.actual_value ?? 1)));
    const weightRatio = Math.max(0, Number(r.adhoc_weight_pct ?? 5)) / 100;

    if (!groups.has(catName)) {
      groups.set(catName, {
        name: catName,
        isAdhoc,
        count: 0,
        assignedQty: 0,
        completedQty: 0,
        viewsOrInteractions: 0,
        adSpend: 0,
        mess: 0,
        leads: 0,
        revenue: 0,
        adhocScore: 0
      });
    }

    const g = groups.get(catName);
    g.count += 1;
    g.assignedQty += tQty;
    if (done) {
      g.completedQty += aQty;
      if (isAdhoc) {
        g.adhocScore += weightRatio * Math.min(1.5, aQty / tQty);
      }
    }

    if (roleCode === 'content_marketing') {
      g.viewsOrInteractions += Number(r.views_or_interactions) || 0;
    } else if (roleCode === 'video_editor') {
      g.viewsOrInteractions += Number(r.actual_views) || 0;
    } else if (roleCode === 'performance_ads') {
      g.adSpend += Number(r.ad_spend) || 0;
      g.mess += Number(r.mess_count) || 0;
      g.leads += Number(r.lead_count) || 0;
      g.revenue += (Number(r.conversion_revenue) || 0) + (Number(r.ecommerce_revenue) || 0);
    }
  }

  const list = Array.from(groups.values());
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">Chưa có dữ liệu task trong kỳ này.</td></tr>`;
    return;
  }

  if (roleCode === 'performance_ads') {
    tbody.innerHTML = list
      .map((g) => {
        const roas = g.adSpend > 0 ? (g.revenue / g.adSpend).toFixed(2) + 'x' : '0.00x';
        return `
          <tr class="${g.isAdhoc ? 'adhoc-row' : ''}">
            <td><strong>${escapeHtml(g.name)}</strong></td>
            <td>${g.isAdhoc ? '<span class="badge badge-adhoc">Task phát sinh</span>' : '<span class="badge badge-neutral">Chiến dịch chuẩn</span>'}</td>
            <td>${g.count}</td>
            <td>${fmtNum(g.adSpend)}</td>
            <td>${fmtNum(g.mess)} Mess / ${fmtNum(g.leads)} Leads</td>
            <td><strong>${fmtNum(g.revenue)}</strong></td>
            <td>${roas}</td>
            <td>${g.isAdhoc ? `<strong style="color:#5B21B6;">+${fmtPct(g.adhocScore)}</strong>` : 'Tính theo KPI chuẩn'}</td>
          </tr>
        `;
      })
      .join('');
    return;
  }

  if (!isCore) {
    tbody.innerHTML = list
      .map((g) => {
        const rate = g.assignedQty > 0 ? g.completedQty / g.assignedQty : 0;
        return `
          <tr class="${g.isAdhoc ? 'adhoc-row' : ''}">
            <td><strong>${escapeHtml(g.name)}</strong></td>
            <td>${g.isAdhoc ? '<span class="badge badge-adhoc">Task phát sinh</span>' : '<span class="badge badge-good">KPI riêng</span>'}</td>
            <td>${g.count}</td>
            <td>${fmtNum(g.assignedQty)}</td>
            <td><strong>${fmtNum(g.completedQty)}</strong></td>
            <td>${ratingBadge(evalTargetLabel(rate))} (${fmtPct(rate)})</td>
            <td>${g.isAdhoc ? `<strong style="color:#5B21B6;">+${fmtPct(g.adhocScore)}</strong>` : 'Tính theo KPI riêng'}</td>
          </tr>
        `;
      })
      .join('');
    return;
  }

  tbody.innerHTML = list
    .map((g) => {
      const rate = g.assignedQty > 0 ? g.completedQty / g.assignedQty : 0;
      return `
        <tr class="${g.isAdhoc ? 'adhoc-row' : ''}">
          <td><strong>${escapeHtml(g.name)}</strong></td>
          <td>${g.isAdhoc ? '<span class="badge badge-adhoc">Task phát sinh</span>' : '<span class="badge badge-neutral">KPI Cố định</span>'}</td>
          <td>${g.count}</td>
          <td>${fmtNum(g.assignedQty)}</td>
          <td><strong>${fmtNum(g.completedQty)}</strong></td>
          <td>${ratingBadge(evalTargetLabel(rate))} (${fmtPct(rate)})</td>
          <td>${fmtNum(g.viewsOrInteractions)}</td>
          <td>${g.isAdhoc ? `<strong style="color:#5B21B6;">+${fmtPct(g.adhocScore)}</strong>` : 'Tính theo KPI chuẩn'}</td>
        </tr>
      `;
    })
    .join('');
}

async function renderRoleScorecard(roleCode) {
  const { data: items } = await supabase
    .from('v_kpi_monthly_scorecard')
    .select('*')
    .eq('period_month', currentPeriod)
    .eq('role_code', roleCode)
    .order('sort_order', { ascending: true });

  const fixedScore = (items || []).reduce((acc, i) => acc + Number(i.weighted_score), 0);
  const totalFixedWeight = (items || []).reduce((acc, i) => acc + Number(i.weight), 0);
  const adhocSummary = computeDepartmentAdhocSummary(roleCode, getLogsByRole(roleCode));

  const finalScore = Math.min(1.5, fixedScore + adhocSummary.bonusScore);
  const rating = finalScore >= 0.9 ? 'Xuất sắc' : finalScore >= 0.75 ? 'Đạt yêu cầu' : 'Cần cải thiện';

  const adhocRowHtml =
    adhocSummary.taskCount > 0
      ? `
      <tr class="adhoc-row">
        <td><strong>+</strong></td>
        <td>
          <strong>Task phát sinh trong tháng (${adhocSummary.taskCount} đầu việc)</strong>
          <div class="task-subnote">Tự động cộng điểm theo tiến độ hoàn thành &amp; trọng số phát sinh</div>
        </td>
        <td>Task</td>
        <td><span class="badge badge-adhoc">Phát sinh</span></td>
        <td>${fmtNum(adhocSummary.assignedQty)}</td>
        <td><strong>${fmtNum(adhocSummary.completedQty)}</strong></td>
        <td>${fmtPct(adhocSummary.completionRate)}</td>
        <td><strong style="color:#5B21B6;">+${fmtPct(adhocSummary.bonusScore)}</strong></td>
      </tr>
    `
      : '';

  const tbody = document.getElementById(`scorecard-${roleCode}-tbody`);
  if (tbody) {
    tbody.innerHTML =
      (items || [])
        .map(
          (i) => `
      <tr>
        <td>${i.sort_order}</td>
        <td>${escapeHtml(i.metric_name)}</td>
        <td>${escapeHtml(i.unit)}</td>
        <td>${fmtPct(i.weight)}</td>
        <td>${i.unit === '%' ? fmtPct(i.target_value) : fmtNum(i.target_value)}</td>
        <td>${
          i.unit === '%'
            ? fmtPct(i.actual_value)
            : i.unit === 'Lần'
            ? Number(i.actual_value).toFixed(2)
            : fmtNum(i.actual_value)
        }</td>
        <td>${fmtPct(i.capped_completion_ratio)}</td>
        <td><strong>${fmtPct(i.weighted_score)}</strong></td>
      </tr>
    `
        )
        .join('') +
      adhocRowHtml +
      `
      <tr class="summary-row">
        <td></td>
        <td>TỔNG ĐIỂM KPI THÁNG (KPI RIÊNG + TASK PHÁT SINH • TRẦN 150%)</td>
        <td></td>
        <td>${fmtPct(totalFixedWeight)}${adhocSummary.taskCount > 0 ? ' + PS' : ''}</td>
        <td>-</td>
        <td>-</td>
        <td>${fmtPct(finalScore)}</td>
        <td>${rating}</td>
      </tr>`;
  }

  return items || [];
}

// ============================================================================
// 9. DASHBOARD TỔNG HỢP MARKETING (BAO GỒM CẢ THÀNH VIÊN MỚI THÊM)
// ============================================================================

async function renderExecutiveDashboard() {
  const [{ data: exec }, { data: roles }, { data: scorecardItems }, { data: yearly }] = await Promise.all([
    supabase.from('v_marketing_executive_dashboard').select('*').eq('period_month', currentPeriod).single(),
    supabase.from('v_role_monthly_summary').select('*').eq('period_month', currentPeriod),
    supabase.from('v_kpi_monthly_scorecard').select('*').eq('period_month', currentPeriod),
    supabase.from('v_marketing_executive_dashboard').select('*').order('period_month', { ascending: true })
  ]);

  const targetMap = {};
  (scorecardItems || []).forEach((item) => {
    targetMap[item.metric_code] = Number(item.target_value) || 0;
  });

  // Tính tổng hợp Task phát sinh cho tất cả các bộ phận/thành viên
  const nonManagerRoles = allJobRoles.filter((r) => r.code !== 'marketing_manager');
  const adhocByRole = {};
  let totalAdhocTasks = 0;
  let totalAdhocAssigned = 0;
  let totalAdhocCompleted = 0;

  for (const r of nonManagerRoles) {
    const summary = computeDepartmentAdhocSummary(r.code, getLogsByRole(r.code));
    adhocByRole[r.code] = summary;
    totalAdhocTasks += summary.taskCount;
    totalAdhocAssigned += summary.assignedQty;
    totalAdhocCompleted += summary.completedQty;
  }

  const enrichedRoles = (roles || []).map((r) => {
    const adhoc = adhocByRole[r.role_code] || { taskCount: 0, assignedQty: 0, completedQty: 0, bonusScore: 0 };
    const fixedScore = Number(r.fixed_kpi_score ?? r.total_kpi_score) || 0;
    const totalScore = Math.min(1.5, fixedScore + adhoc.bonusScore);
    const rating = totalScore >= 0.9 ? 'Xuất sắc' : totalScore >= 0.75 ? 'Đạt yêu cầu' : 'Cần cải thiện';
    return {
      ...r,
      fixedScore,
      adhoc,
      totalScore,
      rating
    };
  });

  const teamAvgWithAdhoc =
    enrichedRoles.length > 0
      ? enrichedRoles.reduce((acc, r) => acc + r.totalScore, 0) / enrichedRoles.length
      : Number(exec?.team_avg_kpi_score || 0);
  const teamRatingWithAdhoc =
    teamAvgWithAdhoc >= 0.9 ? 'Xuất sắc' : teamAvgWithAdhoc >= 0.75 ? 'Đạt yêu cầu' : 'Cần cải thiện';

  if (exec) {
    document.getElementById('executive-cards').innerHTML = `
      <div class="card">
        <div class="card-header">KPI TRUNG BÌNH TEAM (${enrichedRoles.length} VỊ TRÍ)</div>
        <div class="card-body">
          <div class="card-value">${fmtPct(teamAvgWithAdhoc)}</div>
          <div class="card-sub">Xếp loại: ${teamRatingWithAdhoc}</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TỔNG LƯỢT VIEWS VIDEO</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(exec.video_total_views)}</div>
          <div class="card-sub">Clip đạt &ge;10k views: ${exec.video_viral_clips} clip</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">HIỆU QUẢ ADS (MESS / LEADS)</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(exec.ads_mess)} Mess / ${fmtNum(exec.ads_leads)} Leads</div>
          <div class="card-sub">CPL: ${fmtNum(exec.ads_avg_cpl)}đ • ROAS: ${Number(exec.ads_avg_roas).toFixed(2)}x</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TỔNG DOANH THU MARKETING</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(exec.total_marketing_revenue)} đ</div>
          <div class="card-sub">Chuyển đổi: ${fmtNum(exec.conversion_revenue)}đ • Shopee: ${fmtNum(exec.ecommerce_revenue)}đ</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">SẢN PHẨM HOÀN THIỆN</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(exec.total_completed_assets)}</div>
          <div class="card-sub">Bài đăng: ${exec.content_posts} bài • Video: ${exec.video_total_done} clip</div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">TASK PHÁT SINH TOÀN TEAM</div>
        <div class="card-body">
          <div class="card-value">${fmtNum(totalAdhocCompleted)} / ${fmtNum(totalAdhocAssigned)}</div>
          <div class="card-sub">${totalAdhocTasks} đầu việc phát sinh (${
      totalAdhocAssigned > 0 ? fmtPct(totalAdhocCompleted / totalAdhocAssigned) : '0.0%'
    })</div>
        </div>
      </div>
    `;

    const videoTargetTotal = (targetMap['VID_SHORT'] || 20) + (targetMap['VID_ADS_B2B'] || 4);
    const teamMetrics = [
      { stt: 1, name: 'Tổng số bài đăng Social / Web / Zalo', role: 'Content Marketing', unit: 'Bài', target: targetMap['CNT_POSTS'] || 20, actual: exec.content_posts },
      { stt: 2, name: 'Tổng số kịch bản Video / PR B2B', role: 'Content Marketing', unit: 'Kịch bản', target: targetMap['CNT_SCRIPTS'] || 12, actual: exec.content_scripts },
      { stt: 3, name: 'Tổng số Video Edit hoàn thiện', role: 'Video Editor', unit: 'Video', target: videoTargetTotal, actual: exec.video_total_done },
      { stt: 4, name: 'Tổng lượng Mess thu về từ Ads', role: 'Performance Ads', unit: 'Mess', target: targetMap['ADS_MESS'] || 300, actual: exec.ads_mess },
      { stt: 5, name: 'Tổng lượng Lead thu về từ Ads', role: 'Performance Ads', unit: 'Lead', target: targetMap['ADS_LEADS'] || 120, actual: exec.ads_leads },
      { stt: 6, name: 'Doanh thu chuyển đổi (Ads / Mess / Lead / Web)', role: 'Performance Ads', unit: 'VNĐ', target: targetMap['ADS_CONV_REV'] || 80000000, actual: exec.conversion_revenue },
      { stt: 7, name: 'Doanh thu Shopee (Thương mại điện tử)', role: 'Performance Ads', unit: 'VNĐ', target: targetMap['ADS_ECOM_REV'] || 40000000, actual: exec.ecommerce_revenue }
    ];

    if (totalAdhocAssigned > 0) {
      teamMetrics.push({
        stt: 8,
        name: `Tổng hợp Task phát sinh ngoài kế hoạch (${totalAdhocTasks} đầu việc)`,
        role: 'Toàn bộ bộ phận',
        unit: 'Task',
        target: totalAdhocAssigned,
        actual: totalAdhocCompleted,
        isAdhoc: true
      });
    }

    let sumRatio = 0;
    const teamRowsHtml = teamMetrics
      .map((m) => {
        const ratio = m.target > 0 ? m.actual / m.target : 0;
        sumRatio += ratio;
        return `
          <tr class="${m.isAdhoc ? 'adhoc-row' : ''}">
            <td>${m.stt}</td>
            <td>${m.name}</td>
            <td>${m.role}</td>
            <td>${m.unit}</td>
            <td>${fmtNum(m.target)}</td>
            <td><strong>${fmtNum(m.actual)}</strong></td>
            <td>${fmtPct(ratio)}</td>
            <td>${ratingBadge(evalTargetLabel(ratio))}</td>
          </tr>
        `;
      })
      .join('');

    const avgTeamRatio = sumRatio / teamMetrics.length;
    document.getElementById('team-targets-tbody').innerHTML =
      teamRowsHtml +
      `
      <tr class="summary-row">
        <td></td>
        <td>TỶ LỆ HOÀN THÀNH MỤC TIÊU TRUNG BÌNH TEAM</td>
        <td>Toàn bộ bộ phận</td>
        <td>%</td>
        <td>-</td>
        <td>-</td>
        <td>${fmtPct(avgTeamRatio)}</td>
        <td>${teamRatingWithAdhoc}</td>
      </tr>
    `;
  }

  document.getElementById('role-summary-tbody').innerHTML =
    enrichedRoles
      .map((r, idx) => {
        let highlight = '';
        if (r.role_code === 'content_marketing' && exec) {
          highlight = `Bài đăng: ${exec.content_posts} • Kịch bản: ${exec.content_scripts} • PS: ${r.adhoc.completedQty}/${r.adhoc.assignedQty}`;
        } else if (r.role_code === 'video_editor' && exec) {
          highlight = `Video: ${exec.video_total_done} • Views: ${fmtNum(exec.video_total_views)} • PS: ${r.adhoc.completedQty}/${r.adhoc.assignedQty}`;
        } else if (r.role_code === 'performance_ads' && exec) {
          highlight = `Mess: ${exec.ads_mess} • Leads: ${exec.ads_leads} • DT: ${fmtNum(exec.total_marketing_revenue)}đ`;
        } else {
          const customRows = getLogsByRole(r.role_code);
          const doneCount = customRows.filter((x) => isRowCompleted(r.role_code, x)).length;
          const kpiCount = kpiDefinitions.filter((d) => d.role_code === r.role_code).length;
          highlight = `Bộ ${kpiCount} KPI riêng • Hoàn thành ${doneCount}/${customRows.length} task`;
        }

        return `
          <tr>
            <td>${idx + 1}</td>
            <td>
              <strong>${escapeHtml(r.role_title)}</strong>
              ${!CORE_ROLE_CODES.includes(r.role_code) ? ' <span class="badge badge-adhoc">KPI riêng</span>' : ''}
            </td>
            <td>${highlight}</td>
            <td>${fmtPct(r.fixedScore)}</td>
            <td>${r.adhoc.bonusScore > 0 ? `<strong style="color:#5B21B6;">+${fmtPct(r.adhoc.bonusScore)}</strong>` : '0.0%'}</td>
            <td><strong>${fmtPct(r.totalScore)}</strong></td>
            <td>${ratingBadge(r.rating)}</td>
          </tr>
        `;
      })
      .join('') +
    (exec
      ? `
      <tr class="summary-row">
        <td></td>
        <td>KPI TRUNG BÌNH TOÀN TEAM (${enrichedRoles.length} THÀNH VIÊN / BỘ PHẬN)</td>
        <td>Tổng hợp toàn phòng Marketing</td>
        <td>${fmtPct(exec.team_avg_kpi_score)}</td>
        <td>+${fmtPct(
          enrichedRoles.length > 0
            ? enrichedRoles.reduce((acc, r) => acc + r.adhoc.bonusScore, 0) / enrichedRoles.length
            : 0
        )}</td>
        <td>${fmtPct(teamAvgWithAdhoc)}</td>
        <td>${teamRatingWithAdhoc}</td>
      </tr>`
      : '');

  document.getElementById('yearly-trend-tbody').innerHTML = (yearly || [])
    .map(
      (y) => `
      <tr>
        <td><strong>${y.period_label}</strong></td>
        <td><strong>${fmtPct(y.team_avg_kpi_score)}</strong></td>
        <td>${ratingBadge(y.team_rating)}</td>
        <td>${fmtNum(y.adhoc_completed_total || 0)} / ${fmtNum(y.adhoc_assigned_total || 0)}</td>
        <td>${fmtNum(y.video_total_views)}</td>
        <td>${fmtNum(y.ads_mess)} / ${fmtNum(y.ads_leads)}</td>
        <td>${fmtNum(y.conversion_revenue)}</td>
        <td>${fmtNum(y.ecommerce_revenue)}</td>
        <td><strong>${fmtNum(y.total_marketing_revenue)}</strong></td>
      </tr>
    `
    )
    .join('');
}

// ============================================================================
// 10. HIỂN THỊ & LỌC TASK THEO TỪNG BỘ PHẬN / THÀNH VIÊN
// ============================================================================

function renderFilteredContentLogs() {
  const q = (document.getElementById('filter-content-search')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('filter-content-category')?.value || '';
  const scope = document.getElementById('filter-content-scope')?.value || '';
  const st = document.getElementById('filter-content-status')?.value || '';

  const filtered = cachedContentLogs.filter((r) => {
    const adhoc = isRowAdhoc('content_marketing', r);
    if (cat && r.task_category !== cat) return false;
    if (scope === 'ADHOC' && !adhoc) return false;
    if (scope === 'FIXED' && adhoc) return false;
    if (st && r.status !== st) return false;
    if (q && !`${r.title} ${r.task_category} ${r.notes || ''} ${r.channel}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('count-content-tasks').textContent = `${filtered.length} task`;

  const statuses = ['Đã đăng', 'Hoàn thành', 'Đang viết', 'Đang duyệt', 'Chưa làm'];
  document.getElementById('logs-content-tbody').innerHTML =
    filtered.length === 0
      ? `<tr><td colspan="9" class="empty-cell">Không tìm thấy task Content Marketing phù hợp trong kỳ này.</td></tr>`
      : filtered
          .map((r) => {
            const adhoc = isRowAdhoc('content_marketing', r);
            const tQty = Math.max(1, Number(r.target_quantity) || 1);
            const aQty = Math.max(0, Number(r.quantity ?? 1));
            const wPct = Number(r.adhoc_weight_pct ?? 5);
            const done = isRowCompleted('content_marketing', r);
            const earned = adhoc && done ? (wPct / 100) * Math.min(1.5, aQty / tQty) : 0;

            return `
              <tr class="${adhoc ? 'adhoc-row' : ''}">
                <td style="white-space:nowrap;">${r.publish_date}</td>
                <td>
                  <div><strong>${escapeHtml(r.task_category)}</strong></div>
                  ${
                    adhoc
                      ? `<span class="badge badge-adhoc">Phát sinh (${wPct}%)</span>`
                      : `<span class="badge badge-neutral">KPI Cố định</span>`
                  }
                </td>
                <td>
                  <strong>${escapeHtml(r.title)}</strong>
                  ${r.notes ? `<div class="task-subnote">${escapeHtml(r.notes)}</div>` : ''}
                </td>
                <td>${escapeHtml(r.channel)}</td>
                <td><strong>${fmtNum(aQty)}</strong> / ${fmtNum(tQty)}</td>
                <td>${fmtNum(r.views_or_interactions)}</td>
                <td>${
                  adhoc
                    ? `<strong style="color:#5B21B6;">+${fmtPct(earned)}</strong>`
                    : `<span style="color:#9CA3AF;font-size:12px;">Theo KPI</span>`
                }</td>
                <td>
                  <select class="status-inline-select" data-quick-status="content_logs" data-id="${r.id}">
                    ${statuses
                      .map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                </td>
                <td>
                  <div class="action-btns">
                    <button type="button" class="btn-act" data-edit-task="content_logs" data-id="${r.id}">Sửa</button>
                    <button type="button" class="btn-act" data-dup-task="content_logs" data-id="${r.id}">Nhân bản</button>
                    <button type="button" class="btn-del" data-table="content_logs" data-id="${r.id}">Xóa</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join('');
}

function renderFilteredVideoLogs() {
  const q = (document.getElementById('filter-video-search')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('filter-video-category')?.value || '';
  const scope = document.getElementById('filter-video-scope')?.value || '';
  const st = document.getElementById('filter-video-status')?.value || '';

  const filtered = cachedVideoLogs.filter((r) => {
    const adhoc = isRowAdhoc('video_editor', r);
    if (cat && r.task_category !== cat) return false;
    if (scope === 'ADHOC' && !adhoc) return false;
    if (scope === 'FIXED' && adhoc) return false;
    if (st && r.status !== st) return false;
    if (q && !`${r.video_title} ${r.task_category} ${r.notes || ''} ${r.channel}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('count-video-tasks').textContent = `${filtered.length} clip`;

  const statuses = ['Hoàn thiện', 'Hoàn thành', 'Đang chỉnh sửa', 'Chờ duyệt', 'Chưa làm'];
  document.getElementById('logs-video-tbody').innerHTML =
    filtered.length === 0
      ? `<tr><td colspan="10" class="empty-cell">Không tìm thấy task Video Editor phù hợp trong kỳ này.</td></tr>`
      : filtered
          .map((r) => {
            const adhoc = isRowAdhoc('video_editor', r);
            const tQty = Math.max(1, Number(r.target_quantity) || 1);
            const aQty = Math.max(0, Number(r.quantity ?? 1));
            const wPct = Number(r.adhoc_weight_pct ?? 5);
            const done = isRowCompleted('video_editor', r);
            const earned = adhoc && done ? (wPct / 100) * Math.min(1.5, aQty / tQty) : 0;

            return `
              <tr class="${adhoc ? 'adhoc-row' : ''}">
                <td style="white-space:nowrap;">${r.delivery_date}</td>
                <td>
                  <div><strong>${escapeHtml(r.task_category)}</strong></div>
                  ${
                    adhoc
                      ? `<span class="badge badge-adhoc">Phát sinh (${wPct}%)</span>`
                      : `<span class="badge badge-neutral">KPI Cố định</span>`
                  }
                </td>
                <td>
                  <strong>${escapeHtml(r.video_title)}</strong>
                  ${r.notes ? `<div class="task-subnote">${escapeHtml(r.notes)}</div>` : ''}
                </td>
                <td>${escapeHtml(r.channel)}</td>
                <td><strong>${fmtNum(aQty)}</strong> / ${fmtNum(tQty)}</td>
                <td>${fmtNum(r.actual_views)}</td>
                <td>${r.is_viral ? '<span class="badge badge-good">Đạt &ge;10k</span>' : '-'}</td>
                <td>${
                  adhoc
                    ? `<strong style="color:#5B21B6;">+${fmtPct(earned)}</strong>`
                    : `<span style="color:#9CA3AF;font-size:12px;">Theo KPI</span>`
                }</td>
                <td>
                  <select class="status-inline-select" data-quick-status="video_logs" data-id="${r.id}">
                    ${statuses
                      .map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                </td>
                <td>
                  <div class="action-btns">
                    <button type="button" class="btn-act" data-edit-task="video_logs" data-id="${r.id}">Sửa</button>
                    <button type="button" class="btn-act" data-dup-task="video_logs" data-id="${r.id}">Nhân bản</button>
                    <button type="button" class="btn-del" data-table="video_logs" data-id="${r.id}">Xóa</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join('');
}

function renderFilteredAdsLogs() {
  const q = (document.getElementById('filter-ads-search')?.value || '').trim().toLowerCase();
  const ch = document.getElementById('filter-ads-channel')?.value || '';
  const scope = document.getElementById('filter-ads-scope')?.value || '';
  const st = document.getElementById('filter-ads-status')?.value || '';

  const filtered = cachedAdsLogs.filter((r) => {
    const adhoc = isRowAdhoc('performance_ads', r);
    if (ch && r.campaign_channel !== ch) return false;
    if (scope === 'ADHOC' && !adhoc) return false;
    if (scope === 'FIXED' && adhoc) return false;
    if (st && (r.status || 'Đang chạy') !== st) return false;
    if (q && !`${r.campaign_channel} ${r.campaign_name || ''} ${r.notes || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('count-ads-tasks').textContent = `${filtered.length} mục`;

  const statuses = ['Đang chạy', 'Hoàn thành', 'Tối ưu', 'Tạm dừng', 'Chưa làm'];
  document.getElementById('logs-ads-tbody').innerHTML =
    filtered.length === 0
      ? `<tr><td colspan="12" class="empty-cell">Không tìm thấy chiến dịch / task Ads phù hợp trong kỳ này.</td></tr>`
      : filtered
          .map((r) => {
            const adhoc = isRowAdhoc('performance_ads', r);
            const tQty = Math.max(1, Number(r.target_quantity) || 1);
            const aQty = Math.max(0, Number(r.quantity ?? 1));
            const wPct = Number(r.adhoc_weight_pct ?? 5);
            const done = isRowCompleted('performance_ads', r);
            const earned = adhoc && done ? (wPct / 100) * Math.min(1.5, aQty / tQty) : 0;

            return `
              <tr class="${adhoc ? 'adhoc-row' : ''}">
                <td style="white-space:nowrap;">${r.ad_date}</td>
                <td>
                  <div><strong>${escapeHtml(r.campaign_channel)}</strong></div>
                  ${
                    adhoc
                      ? `<span class="badge badge-adhoc">Phát sinh (${wPct}%)</span>`
                      : `<span class="badge badge-neutral">Ads chuẩn</span>`
                  }
                </td>
                <td>
                  <strong>${escapeHtml(r.campaign_name || r.campaign_channel)}</strong>
                  ${r.notes ? `<div class="task-subnote">${escapeHtml(r.notes)}</div>` : ''}
                </td>
                <td>${fmtNum(r.ad_spend)}</td>
                <td>${fmtNum(r.mess_count)} / ${fmtNum(r.lead_count)}</td>
                <td>${fmtNum(r.cpl)}</td>
                <td>${fmtNum(r.conversion_revenue)}</td>
                <td>${fmtNum(r.ecommerce_revenue)}</td>
                <td><strong>${Number(r.roas).toFixed(2)}x</strong></td>
                <td>${
                  adhoc
                    ? `<strong style="color:#5B21B6;">+${fmtPct(earned)}</strong>`
                    : `<span style="color:#9CA3AF;font-size:12px;">Theo KPI</span>`
                }</td>
                <td>
                  <select class="status-inline-select" data-quick-status="ads_daily_logs" data-id="${r.id}">
                    ${statuses
                      .map((s) => `<option value="${s}" ${(r.status || 'Đang chạy') === s ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                </td>
                <td>
                  <div class="action-btns">
                    <button type="button" class="btn-act" data-edit-task="ads_daily_logs" data-id="${r.id}">Sửa</button>
                    <button type="button" class="btn-act" data-dup-task="ads_daily_logs" data-id="${r.id}">Nhân bản</button>
                    <button type="button" class="btn-del" data-table="ads_daily_logs" data-id="${r.id}">Xóa</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join('');
}

function renderFilteredCustomMemberLogs(roleCode) {
  const q = (document.querySelector(`.custom-filter-search[data-role="${roleCode}"]`)?.value || '').trim().toLowerCase();
  const scope = document.querySelector(`.custom-filter-scope[data-role="${roleCode}"]`)?.value || '';
  const st = document.querySelector(`.custom-filter-status[data-role="${roleCode}"]`)?.value || '';

  const roleRows = cachedCustomLogs.filter((r) => r.role_code === roleCode);
  const filtered = roleRows.filter((r) => {
    const adhoc = isRowAdhoc(roleCode, r);
    if (scope === 'ADHOC' && !adhoc) return false;
    if (scope === 'FIXED' && adhoc) return false;
    if (st && r.status !== st) return false;
    if (q && !`${r.task_title} ${r.task_category} ${r.notes || ''} ${r.channel}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const countEl = document.getElementById(`count-custom-${roleCode}`);
  if (countEl) countEl.textContent = `${filtered.length} task`;

  const defMap = Object.fromEntries(kpiDefinitions.map((d) => [d.metric_code, d]));
  const statuses = ['Hoàn thành', 'Đang thực hiện', 'Chờ duyệt', 'Chưa làm'];
  const tbody = document.getElementById(`logs-custom-${roleCode}-tbody`);
  if (!tbody) return;

  tbody.innerHTML =
    filtered.length === 0
      ? `<tr><td colspan="8" class="empty-cell">Chưa có task nào của thành viên này trong kỳ đang xem.</td></tr>`
      : filtered
          .map((r) => {
            const adhoc = isRowAdhoc(roleCode, r);
            const mCode = getResolvedMetricForRow(roleCode, r);
            const kpiDef = defMap[mCode];
            const tQty = Math.max(0.01, Number(r.target_quantity) || 1);
            const aQty = Math.max(0, Number(r.actual_value) || 0);
            const wPct = Number(r.adhoc_weight_pct ?? 5);
            const done = isRowCompleted(roleCode, r);
            const earned = adhoc && done ? (wPct / 100) * Math.min(1.5, aQty / tQty) : 0;

            return `
              <tr class="${adhoc ? 'adhoc-row' : ''}">
                <td style="white-space:nowrap;">${r.task_date}</td>
                <td>
                  <div><strong>${escapeHtml(kpiDef ? kpiDef.metric_name : r.task_category)}</strong></div>
                  ${
                    adhoc
                      ? `<span class="badge badge-adhoc">Phát sinh (${wPct}%)</span>`
                      : `<span class="badge badge-good">KPI riêng (${escapeHtml(kpiDef?.unit || '')})</span>`
                  }
                </td>
                <td>
                  <strong>${escapeHtml(r.task_title)}</strong>
                  ${r.notes ? `<div class="task-subnote">${escapeHtml(r.notes)}</div>` : ''}
                </td>
                <td>${escapeHtml(r.channel)}</td>
                <td><strong>${fmtNum(aQty)}</strong> / ${fmtNum(tQty)}</td>
                <td>${
                  adhoc
                    ? `<strong style="color:#5B21B6;">+${fmtPct(earned)}</strong>`
                    : `<span style="color:#9CA3AF;font-size:12px;">Theo KPI riêng</span>`
                }</td>
                <td>
                  <select class="status-inline-select" data-quick-status="custom_member_logs" data-id="${r.id}">
                    ${statuses
                      .map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                </td>
                <td>
                  <div class="action-btns">
                    <button type="button" class="btn-act" data-edit-task="custom_member_logs" data-id="${r.id}">Sửa</button>
                    <button type="button" class="btn-act" data-dup-task="custom_member_logs" data-id="${r.id}">Nhân bản</button>
                    <button type="button" class="btn-del" data-table="custom_member_logs" data-id="${r.id}">Xóa</button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join('');
}

['filter-content-search', 'filter-content-category', 'filter-content-scope', 'filter-content-status'].forEach((id) => {
  document.getElementById(id)?.addEventListener('input', renderFilteredContentLogs);
  document.getElementById(id)?.addEventListener('change', renderFilteredContentLogs);
});
['filter-video-search', 'filter-video-category', 'filter-video-scope', 'filter-video-status'].forEach((id) => {
  document.getElementById(id)?.addEventListener('input', renderFilteredVideoLogs);
  document.getElementById(id)?.addEventListener('change', renderFilteredVideoLogs);
});
['filter-ads-search', 'filter-ads-channel', 'filter-ads-scope', 'filter-ads-status'].forEach((id) => {
  document.getElementById(id)?.addEventListener('input', renderFilteredAdsLogs);
  document.getElementById(id)?.addEventListener('change', renderFilteredAdsLogs);
});

document.addEventListener('input', (e) => {
  if (e.target.classList.contains('custom-filter-search')) {
    renderFilteredCustomMemberLogs(e.target.dataset.role);
  }
});
document.addEventListener('change', (e) => {
  if (e.target.classList.contains('custom-filter-scope') || e.target.classList.contains('custom-filter-status')) {
    renderFilteredCustomMemberLogs(e.target.dataset.role);
  }
});

// ============================================================================
// 11. THÊM MỚI, SỬA, NHÂN BẢN & XÓA TASK (CẢ 3 TAB CỐ ĐỊNH & TAB THÀNH VIÊN MỚI)
// ============================================================================

function bindInsertForm(formId, requiredTab, tableName, numericFields) {
  document.getElementById(formId).addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!allowedTabs.includes(requiredTab)) {
      alert('Chức danh của bạn không có quyền thao tác trên bộ phận này.');
      return;
    }

    const fd = new FormData(e.target);
    const payload = { created_by: currentProfile?.id };

    for (const [k, v] of fd.entries()) {
      if (v === '' && (k === 'deadline_date' || k === 'notes' || k === 'campaign_name')) {
        payload[k] = null;
      } else {
        payload[k] = numericFields.includes(k) ? Number(v) : v;
      }
    }

    const catField = tableName === 'ads_daily_logs' ? payload.campaign_channel : payload.task_category;
    if (payload.kpi_metric_code === 'AUTO') {
      payload.kpi_metric_code = getResolvedMetricForRow(requiredTab, {
        task_category: catField,
        campaign_channel: catField
      });
    }

    await ensureCatalogEntryExists(requiredTab, 'task_type', catField, payload.kpi_metric_code);
    if (payload.channel) {
      await ensureCatalogEntryExists(requiredTab, 'channel', payload.channel, null);
    }

    const { error } = await supabase.from(tableName).insert(payload);
    if (error) {
      alert(`Không thể lưu task (${error.message}).`);
      return;
    }

    e.target.reset();
    syncDefaultFormDates();
    await refreshAllData();
  });
}

bindInsertForm('form-content', 'content_marketing', 'content_logs', [
  'target_quantity',
  'quantity',
  'adhoc_weight_pct',
  'views_or_interactions'
]);
bindInsertForm('form-video', 'video_editor', 'video_logs', [
  'target_quantity',
  'quantity',
  'adhoc_weight_pct',
  'actual_views'
]);
bindInsertForm('form-ads', 'performance_ads', 'ads_daily_logs', [
  'target_quantity',
  'quantity',
  'adhoc_weight_pct',
  'ad_spend',
  'mess_count',
  'lead_count',
  'conversion_revenue',
  'ecommerce_revenue'
]);

// Submit form của thành viên tùy chỉnh (custom_member_logs)
document.addEventListener('submit', async (e) => {
  const customForm = e.target.closest('.custom-member-form');
  if (!customForm) return;

  e.preventDefault();
  const roleCode = customForm.dataset.roleCode;
  if (!allowedTabs.includes(roleCode)) {
    alert('Bạn không có quyền thêm task cho thành viên này.');
    return;
  }

  const fd = new FormData(customForm);
  const kpiCode = fd.get('kpi_metric_code');
  const kpiDef = kpiDefinitions.find((d) => d.metric_code === kpiCode);

  const payload = {
    role_code: roleCode,
    created_by: currentProfile?.id,
    task_date: fd.get('task_date'),
    kpi_metric_code: kpiCode,
    task_category: kpiDef ? kpiDef.metric_name : 'Task phát sinh',
    task_title: String(fd.get('task_title') || '').trim(),
    channel: String(fd.get('channel') || 'Nội bộ').trim(),
    target_quantity: Number(fd.get('target_quantity')) || 1,
    actual_value: Number(fd.get('actual_value')) || 0,
    adhoc_weight_pct: Number(fd.get('adhoc_weight_pct')) || 5,
    status: fd.get('status'),
    notes: String(fd.get('notes') || '').trim() || null
  };

  await ensureCatalogEntryExists(roleCode, 'channel', payload.channel, null);

  const { error } = await supabase.from('custom_member_logs').insert(payload);
  if (error) {
    alert(`Không thể lưu task (${error.message}).`);
    return;
  }

  customForm.reset();
  syncDefaultFormDates();
  await refreshAllData();
});

// Đổi trạng thái nhanh
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-quick-status]');
  if (!sel) return;

  const { error } = await supabase.from(sel.dataset.quickStatus).update({ status: sel.value }).eq('id', sel.dataset.id);
  if (error) {
    alert(`Không thể cập nhật trạng thái (${error.message}).`);
    return;
  }

  await refreshAllData();
});

// Xóa, Nhân bản & Sửa Task
document.addEventListener('click', async (e) => {
  const delBtn = e.target.closest('.btn-del[data-table]');
  if (delBtn) {
    if (!confirm('Bạn có chắc chắn muốn xóa task này?')) return;
    const { error } = await supabase.from(delBtn.dataset.table).delete().eq('id', delBtn.dataset.id);
    if (error) {
      alert(`Không thể xóa (${error.message}).`);
      return;
    }
    await refreshAllData();
    return;
  }

  const dupBtn = e.target.closest('[data-dup-task]');
  if (dupBtn) {
    const table = dupBtn.dataset.dupTask;
    const id = dupBtn.dataset.id;

    if (table === 'content_logs') {
      const orig = cachedContentLogs.find((x) => x.id === id);
      if (!orig) return;
      const { id: _i, period_month: _p, created_at: _c, updated_at: _u, ...copy } = orig;
      copy.title = `${orig.title} (Bản sao)`;
      copy.created_by = currentProfile?.id;
      await supabase.from('content_logs').insert(copy);
    } else if (table === 'video_logs') {
      const orig = cachedVideoLogs.find((x) => x.id === id);
      if (!orig) return;
      const { id: _i, period_month: _p, is_viral: _v, created_at: _c, updated_at: _u, ...copy } = orig;
      copy.video_title = `${orig.video_title} (Bản sao)`;
      copy.created_by = currentProfile?.id;
      await supabase.from('video_logs').insert(copy);
    } else if (table === 'ads_daily_logs') {
      const orig = cachedAdsLogs.find((x) => x.id === id);
      if (!orig) return;
      const { id: _i, period_month: _p, cpl: _cpl, total_revenue: _tr, roas: _roas, created_at: _c, updated_at: _u, ...copy } = orig;
      copy.campaign_name = `${orig.campaign_name || orig.campaign_channel} (Bản sao)`;
      copy.created_by = currentProfile?.id;
      await supabase.from('ads_daily_logs').insert(copy);
    } else if (table === 'custom_member_logs') {
      const orig = cachedCustomLogs.find((x) => x.id === id);
      if (!orig) return;
      const { id: _i, period_month: _p, created_at: _c, updated_at: _u, ...copy } = orig;
      copy.task_title = `${orig.task_title} (Bản sao)`;
      copy.created_by = currentProfile?.id;
      await supabase.from('custom_member_logs').insert(copy);
    }

    await refreshAllData();
    return;
  }

  const editBtn = e.target.closest('[data-edit-task]');
  if (editBtn) {
    openEditTaskModal(editBtn.dataset.editTask, editBtn.dataset.id);
  }
});

function openEditTaskModal(table, id) {
  const formEl = document.getElementById('form-edit-task');
  formEl.dataset.table = table;
  formEl.dataset.id = id;

  if (table === 'content_logs') {
    const r = cachedContentLogs.find((x) => x.id === id);
    if (!r) return;
    const currentMetric = getResolvedMetricForRow('content_marketing', r);
    document.getElementById('edit-modal-title').textContent = 'Chỉnh sửa Task — Content Marketing';

    formEl.innerHTML = `
      <div class="form-group"><label>Ngày thực hiện</label><input type="date" name="publish_date" value="${r.publish_date}" required /></div>
      <div class="form-group"><label>Loại Task</label><input type="text" name="task_category" list="datalist-content-task_type" value="${escapeHtml(r.task_category)}" required /></div>
      <div class="form-group form-span-2"><label>Tên Task / Nội dung</label><input type="text" name="title" value="${escapeHtml(r.title)}" required /></div>
      <div class="form-group"><label>Kênh</label><input type="text" name="channel" list="datalist-content-channel" value="${escapeHtml(r.channel)}" required /></div>
      <div class="form-group"><label>Chế độ tính KPI</label>
        <select name="kpi_metric_code">
          <option value="ADHOC_KPI" ${currentMetric === 'ADHOC_KPI' ? 'selected' : ''}>Task phát sinh (Cộng điểm KPI riêng)</option>
          <option value="CNT_POSTS" ${currentMetric === 'CNT_POSTS' ? 'selected' : ''}>Cộng vào: Số lượng bài đăng</option>
          <option value="CNT_SCRIPTS" ${currentMetric === 'CNT_SCRIPTS' ? 'selected' : ''}>Cộng vào: Kịch bản video / PR</option>
          <option value="CNT_SEEDING" ${currentMetric === 'CNT_SEEDING' ? 'selected' : ''}>Cộng vào: Tương tác / Seeding</option>
        </select>
      </div>
      <div class="form-group"><label>SL Giao</label><input type="number" name="target_quantity" min="1" value="${r.target_quantity || 1}" required /></div>
      <div class="form-group"><label>SL Thực đạt</label><input type="number" name="quantity" min="0" value="${r.quantity ?? 1}" required /></div>
      <div class="form-group"><label>Trọng số phát sinh (%)</label><input type="number" name="adhoc_weight_pct" min="0" max="50" step="0.5" value="${r.adhoc_weight_pct ?? 5}" /></div>
      <div class="form-group"><label>Views / Tương tác</label><input type="number" name="views_or_interactions" min="0" value="${r.views_or_interactions}" required /></div>
      <div class="form-group"><label>Trạng thái</label>
        <select name="status">
          ${['Đã đăng', 'Hoàn thành', 'Đang viết', 'Đang duyệt', 'Chưa làm']
            .map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`)
            .join('')}
        </select>
      </div>
      <div class="form-group form-span-2"><label>Ghi chú / Link</label><input type="text" name="notes" value="${escapeHtml(r.notes || '')}" /></div>
      <div class="form-group form-submit"><button type="submit" class="btn btn-primary">Lưu cập nhật</button></div>
    `;
  } else if (table === 'video_logs') {
    const r = cachedVideoLogs.find((x) => x.id === id);
    if (!r) return;
    const currentMetric = getResolvedMetricForRow('video_editor', r);
    document.getElementById('edit-modal-title').textContent = 'Chỉnh sửa Task — Video Editor';

    formEl.innerHTML = `
      <div class="form-group"><label>Ngày bàn giao</label><input type="date" name="delivery_date" value="${r.delivery_date}" required /></div>
      <div class="form-group"><label>Loại Video / Task</label><input type="text" name="task_category" list="datalist-video-task_type" value="${escapeHtml(r.task_category)}" required /></div>
      <div class="form-group form-span-2"><label>Tên Video / Mã Clip</label><input type="text" name="video_title" value="${escapeHtml(r.video_title)}" required /></div>
      <div class="form-group"><label>Kênh đăng</label><input type="text" name="channel" list="datalist-video-channel" value="${escapeHtml(r.channel)}" required /></div>
      <div class="form-group"><label>Chế độ tính KPI</label>
        <select name="kpi_metric_code">
          <option value="ADHOC_KPI" ${currentMetric === 'ADHOC_KPI' ? 'selected' : ''}>Task phát sinh (Cộng điểm KPI riêng)</option>
          <option value="VID_SHORT" ${currentMetric === 'VID_SHORT' ? 'selected' : ''}>Cộng vào: Video Short-form</option>
          <option value="VID_ADS_B2B" ${currentMetric === 'VID_ADS_B2B' ? 'selected' : ''}>Cộng vào: Video Ads / Review B2B</option>
        </select>
      </div>
      <div class="form-group"><label>SL Clip Giao</label><input type="number" name="target_quantity" min="1" value="${r.target_quantity || 1}" required /></div>
      <div class="form-group"><label>SL Clip Hoàn thiện</label><input type="number" name="quantity" min="0" value="${r.quantity ?? 1}" required /></div>
      <div class="form-group"><label>Trọng số phát sinh (%)</label><input type="number" name="adhoc_weight_pct" min="0" max="50" step="0.5" value="${r.adhoc_weight_pct ?? 5}" /></div>
      <div class="form-group"><label>Lượt Views thực tế</label><input type="number" name="actual_views" min="0" value="${r.actual_views}" required /></div>
      <div class="form-group"><label>Trạng thái</label>
        <select name="status">
          ${['Hoàn thiện', 'Hoàn thành', 'Đang chỉnh sửa', 'Chờ duyệt', 'Chưa làm']
            .map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`)
            .join('')}
        </select>
      </div>
      <div class="form-group form-span-2"><label>Ghi chú / Link</label><input type="text" name="notes" value="${escapeHtml(r.notes || '')}" /></div>
      <div class="form-group form-submit"><button type="submit" class="btn btn-primary">Lưu cập nhật</button></div>
    `;
  } else if (table === 'ads_daily_logs') {
    const r = cachedAdsLogs.find((x) => x.id === id);
    if (!r) return;
    const currentMetric = getResolvedMetricForRow('performance_ads', r);
    document.getElementById('edit-modal-title').textContent = 'Chỉnh sửa Task / Chiến dịch — Performance Ads';

    formEl.innerHTML = `
      <div class="form-group"><label>Ngày thực hiện</label><input type="date" name="ad_date" value="${r.ad_date}" required /></div>
      <div class="form-group"><label>Kênh / Loại Task</label><input type="text" name="campaign_channel" list="datalist-ads-task_type" value="${escapeHtml(r.campaign_channel)}" required /></div>
      <div class="form-group form-span-2"><label>Tên Task / Chiến dịch chi tiết</label><input type="text" name="campaign_name" value="${escapeHtml(r.campaign_name || '')}" /></div>
      <div class="form-group"><label>Chế độ tính KPI</label>
        <select name="kpi_metric_code">
          <option value="FIXED_ADS" ${currentMetric === 'FIXED_ADS' ? 'selected' : ''}>Chiến dịch Ads chuẩn (Tính Mess/Lead/DT)</option>
          <option value="ADHOC_KPI" ${currentMetric === 'ADHOC_KPI' ? 'selected' : ''}>Task phát sinh (Cộng điểm KPI riêng)</option>
        </select>
      </div>
      <div class="form-group"><label>SL Giao</label><input type="number" name="target_quantity" min="1" value="${r.target_quantity || 1}" required /></div>
      <div class="form-group"><label>SL Hoàn thành</label><input type="number" name="quantity" min="0" value="${r.quantity ?? 1}" required /></div>
      <div class="form-group"><label>Trọng số phát sinh (%)</label><input type="number" name="adhoc_weight_pct" min="0" max="50" step="0.5" value="${r.adhoc_weight_pct ?? 5}" /></div>
      <div class="form-group"><label>Ngân sách chi (VNĐ)</label><input type="number" name="ad_spend" min="0" value="${r.ad_spend}" required /></div>
      <div class="form-group"><label>Số Mess</label><input type="number" name="mess_count" min="0" value="${r.mess_count}" required /></div>
      <div class="form-group"><label>Số Lead</label><input type="number" name="lead_count" min="0" value="${r.lead_count}" required /></div>
      <div class="form-group"><label>DT Chuyển đổi (VNĐ)</label><input type="number" name="conversion_revenue" min="0" value="${r.conversion_revenue}" required /></div>
      <div class="form-group"><label>DT Shopee TMĐT (VNĐ)</label><input type="number" name="ecommerce_revenue" min="0" value="${r.ecommerce_revenue}" required /></div>
      <div class="form-group"><label>Trạng thái</label>
        <select name="status">
          ${['Đang chạy', 'Hoàn thành', 'Tối ưu', 'Tạm dừng', 'Chưa làm']
            .map((s) => `<option value="${s}" ${(r.status || 'Đang chạy') === s ? 'selected' : ''}>${s}</option>`)
            .join('')}
        </select>
      </div>
      <div class="form-group form-span-2"><label>Ghi chú</label><input type="text" name="notes" value="${escapeHtml(r.notes || '')}" /></div>
      <div class="form-group form-submit"><button type="submit" class="btn btn-primary">Lưu cập nhật</button></div>
    `;
  } else if (table === 'custom_member_logs') {
    const r = cachedCustomLogs.find((x) => x.id === id);
    if (!r) return;
    const roleKpis = kpiDefinitions.filter((d) => d.role_code === r.role_code);
    const currentMetric = getResolvedMetricForRow(r.role_code, r);
    document.getElementById('edit-modal-title').textContent = 'Chỉnh sửa Task Thành viên';

    formEl.innerHTML = `
      <div class="form-group"><label>Ngày thực hiện</label><input type="date" name="task_date" value="${r.task_date}" required /></div>
      <div class="form-group"><label>Thuộc Tiêu chí KPI riêng</label>
        <select name="kpi_metric_code">
          ${roleKpis
            .map((d) => `<option value="${escapeHtml(d.metric_code)}" ${d.metric_code === currentMetric ? 'selected' : ''}>KPI riêng: ${escapeHtml(d.metric_name)}</option>`)
            .join('')}
          <option value="ADHOC_KPI" ${currentMetric === 'ADHOC_KPI' ? 'selected' : ''}>+ Task phát sinh (Cộng điểm KPI riêng)</option>
        </select>
      </div>
      <div class="form-group form-span-2"><label>Tên Task / Đầu việc</label><input type="text" name="task_title" value="${escapeHtml(r.task_title)}" required /></div>
      <div class="form-group"><label>Kênh</label><input type="text" name="channel" value="${escapeHtml(r.channel)}" required /></div>
      <div class="form-group"><label>SL Giao</label><input type="number" name="target_quantity" min="0.01" step="any" value="${r.target_quantity}" required /></div>
      <div class="form-group"><label>Kết quả Thực đạt</label><input type="number" name="actual_value" min="0" step="any" value="${r.actual_value}" required /></div>
      <div class="form-group"><label>Trọng số phát sinh (%)</label><input type="number" name="adhoc_weight_pct" min="0" max="50" step="0.5" value="${r.adhoc_weight_pct ?? 5}" /></div>
      <div class="form-group"><label>Trạng thái</label>
        <select name="status">
          ${['Hoàn thành', 'Đang thực hiện', 'Chờ duyệt', 'Chưa làm']
            .map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`)
            .join('')}
        </select>
      </div>
      <div class="form-group form-span-2"><label>Ghi chú</label><input type="text" name="notes" value="${escapeHtml(r.notes || '')}" /></div>
      <div class="form-group form-submit"><button type="submit" class="btn btn-primary">Lưu cập nhật</button></div>
    `;
  }

  document.getElementById('edit-task-modal').classList.remove('hidden');
}

document.getElementById('form-edit-task').addEventListener('submit', async (e) => {
  e.preventDefault();
  const table = e.target.dataset.table;
  const id = e.target.dataset.id;
  const numCols = [
    'target_quantity',
    'quantity',
    'actual_value',
    'adhoc_weight_pct',
    'views_or_interactions',
    'actual_views',
    'ad_spend',
    'mess_count',
    'lead_count',
    'conversion_revenue',
    'ecommerce_revenue'
  ];

  const fd = new FormData(e.target);
  const payload = {};
  for (const [k, v] of fd.entries()) {
    if (v === '' && (k === 'deadline_date' || k === 'notes' || k === 'campaign_name')) {
      payload[k] = null;
    } else {
      payload[k] = numCols.includes(k) ? Number(v) : v;
    }
  }

  if (table === 'custom_member_logs' && payload.kpi_metric_code) {
    const def = kpiDefinitions.find((d) => d.metric_code === payload.kpi_metric_code);
    payload.task_category = def ? def.metric_name : 'Task phát sinh';
  }

  const { error } = await supabase.from(table).update(payload).eq('id', id);
  if (error) {
    alert(`Không thể cập nhật task (${error.message}).`);
    return;
  }

  document.getElementById('edit-task-modal').classList.add('hidden');
  await refreshAllData();
});

// ============================================================================
// 12. ĐIỀU CHỈNH CHỈ TIÊU KPI THÁNG (DÀNH CHO MARKETING MANAGER)
// ============================================================================

document.getElementById('btn-open-targets-modal').addEventListener('click', async () => {
  if (currentRoleCode !== 'marketing_manager') return;

  const { data: items } = await supabase
    .from('v_kpi_monthly_scorecard')
    .select('*')
    .eq('period_month', currentPeriod)
    .order('role_code', { ascending: true })
    .order('sort_order', { ascending: true });

  document.getElementById('targets-modal-title').textContent = `Điều chỉnh Chỉ tiêu KPI — Kỳ ${currentPeriod.slice(5, 7)}/${currentPeriod.slice(0, 4)}`;
  document.getElementById('targets-editor-tbody').innerHTML = (items || [])
    .map(
      (i) => `
      <tr>
        <td><strong>${escapeHtml(i.role_title)}</strong></td>
        <td>${escapeHtml(i.metric_name)}</td>
        <td>${escapeHtml(i.unit)}</td>
        <td>${fmtPct(i.weight)}</td>
        <td>
          <input type="number" step="any" id="target-input-${i.metric_code}" value="${Number(i.target_value)}" style="width:140px;" />
        </td>
        <td>
          <button type="button" class="btn btn-primary btn-sm" data-save-target="${i.metric_code}">Lưu</button>
        </td>
      </tr>
    `
    )
    .join('');

  document.getElementById('targets-modal').classList.remove('hidden');
});

document.addEventListener('click', async (e) => {
  const saveTargetBtn = e.target.closest('[data-save-target]');
  if (!saveTargetBtn) return;

  const metricCode = saveTargetBtn.dataset.saveTarget;
  const def = kpiDefinitions.find((d) => d.metric_code === metricCode);
  const newVal = Number(document.getElementById(`target-input-${metricCode}`)?.value);

  if (!def || !newVal || newVal <= 0) {
    alert('Vui lòng nhập chỉ tiêu lớn hơn 0.');
    return;
  }

  saveTargetBtn.textContent = '...';
  const { error } = await supabase
    .from('kpi_monthly_targets')
    .update({ target_value: newVal, updated_by: currentProfile?.id })
    .eq('period_month', currentPeriod)
    .eq('kpi_id', def.id);

  saveTargetBtn.textContent = 'Lưu';
  if (error) {
    alert(`Không thể cập nhật chỉ tiêu (${error.message}).`);
    return;
  }

  saveTargetBtn.textContent = '✓ Đã lưu';
  setTimeout(() => (saveTargetBtn.textContent = 'Lưu'), 1500);
  await refreshAllData();
});

// ============================================================================
// 13. ĐỒNG BỘ REALTIME & TIỆN ÍCH
// ============================================================================

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function subscribeRealtime() {
  if (realtimeChannel) return;
  const channel = supabase.channel('voido-marketing-realtime');

  if (allowedTabs.includes('content_marketing') || allowedTabs.includes('summary')) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'content_logs' }, refreshAllData);
  }
  if (allowedTabs.includes('video_editor') || allowedTabs.includes('summary')) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'video_logs' }, refreshAllData);
  }
  if (allowedTabs.includes('performance_ads') || allowedTabs.includes('summary')) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'ads_daily_logs' }, refreshAllData);
  }

  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'custom_member_logs' }, refreshAllData);
  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'task_catalog' }, loadCatalogAndDefinitions);

  realtimeChannel = channel.subscribe();
}

initAuth();
