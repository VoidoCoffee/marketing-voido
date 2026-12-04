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

// ============================================================================
// MA TRẬN PHÂN QUYỀN (RBAC) THEO CHỨC DANH
// ============================================================================
const ROLE_PERMISSIONS = {
  marketing_manager: {
    allowedTabs: ['summary', 'content_marketing', 'video_editor', 'performance_ads'],
    defaultTab: 'summary',
    scopeLabel: 'Toàn quyền (4/4 Tabs)'
  },
  content_marketing: {
    allowedTabs: ['content_marketing'],
    defaultTab: 'content_marketing',
    scopeLabel: 'Chỉ bộ phận Content Marketing'
  },
  video_editor: {
    allowedTabs: ['video_editor'],
    defaultTab: 'video_editor',
    scopeLabel: 'Chỉ bộ phận Video Editor'
  },
  performance_ads: {
    allowedTabs: ['performance_ads'],
    defaultTab: 'performance_ads',
    scopeLabel: 'Chỉ bộ phận Performance Ads'
  }
};

const EMAIL_TO_ROLE_FALLBACK = {
  'marketing.manager@caphevoido.com': 'marketing_manager',
  'content.marketing@caphevoido.com': 'content_marketing',
  'video.editor@caphevoido.com': 'video_editor',
  'performance.ads@caphevoido.com': 'performance_ads'
};

// Danh mục gợi ý mặc định (User có thể gõ trực tiếp bất kỳ tên mới nào ngoài danh sách này)
const DEFAULT_CATALOG_FALLBACK = [
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Bài đăng Social / Zalo / Web', kpi_metric_code: 'CNT_POSTS' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Kịch bản video / Bài PR B2B', kpi_metric_code: 'CNT_SCRIPTS' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Tương tác tự nhiên / Seeding', kpi_metric_code: 'CNT_SEEDING' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Thiết kế POSM / Ấn phẩm Marketing', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Tổ chức Workshop / Sự kiện B2B', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'content_marketing', catalog_type: 'task_type', name: 'Task phát sinh / Nghiên cứu thị trường', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Facebook', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'TikTok', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Zalo OA', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Website', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Instagram', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Group Seeding', kpi_metric_code: '' },
  { role_code: 'content_marketing', catalog_type: 'channel', name: 'Canva / POSM In ấn', kpi_metric_code: '' },

  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Video Short-form (TikTok/Reels)', kpi_metric_code: 'VID_SHORT' },
  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Video Ads / Review B2B', kpi_metric_code: 'VID_ADS_B2B' },
  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Motion Graphic / Cắt ghép sự kiện', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'video_editor', catalog_type: 'task_type', name: 'Task phát sinh / Edit ảnh & Banner động', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'TikTok', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'Facebook Reels', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'YouTube Shorts', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'Ads Campaign', kpi_metric_code: '' },
  { role_code: 'video_editor', catalog_type: 'channel', name: 'YouTube', kpi_metric_code: '' },

  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Facebook Mess - Sỉ Cà Phê', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Facebook Lead - Mở Quán', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'TikTok Ads - Hạt Rang Xay', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Google Search - B2B Roastery', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Shopee Ads - Gian Hàng Chính Hãng', kpi_metric_code: 'FIXED_ADS' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Task phát sinh: Setup Tracking / Landing Page', kpi_metric_code: 'ADHOC_KPI' },
  { role_code: 'performance_ads', catalog_type: 'task_type', name: 'Task phát sinh: Tối ưu Gian hàng Shopee / SEO Sàn', kpi_metric_code: 'ADHOC_KPI' }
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

let currentPeriod = '2026-12-01';
let currentProfile = null;
let currentRoleCode = null;
let allowedTabs = [];
let realtimeChannel = null;
let legacySchemaDetected = false;

let catalogItems = [];
let kpiDefinitions = [];
let cachedContentLogs = [];
let cachedVideoLogs = [];
let cachedAdsLogs = [];

// ============================================================================
// 1. LOGIC NHẬN DIỆN & TÍNH TOÁN TASK PHÁT SINH (AD-HOC TASKS ENGINE)
// ============================================================================

function getResolvedMetricForRow(roleCode, row) {
  const explicit = (row.kpi_metric_code || '').trim();
  if (explicit && explicit !== 'AUTO') {
    return explicit;
  }

  const catName =
    roleCode === 'performance_ads' ? (row.campaign_channel || '').trim() : (row.task_category || '').trim();

  // 1. Kiểm tra trong danh mục catalog
  const inCat = catalogItems.find(
    (c) => c.role_code === roleCode && c.catalog_type === 'task_type' && c.name.toLowerCase() === catName.toLowerCase()
  );
  if (inCat && inCat.kpi_metric_code) {
    return inCat.kpi_metric_code;
  }

  // 2. Kiểm tra trong map cố định
  if (FIXED_CATEGORY_TO_METRIC[catName]) {
    return FIXED_CATEGORY_TO_METRIC[catName];
  }

  // 3. Bất kỳ task mới nào người dùng gõ tự do đều tự động được phân loại là ADHOC_KPI (Task phát sinh)!
  return 'ADHOC_KPI';
}

function isRowAdhoc(roleCode, row) {
  return getResolvedMetricForRow(roleCode, row) === 'ADHOC_KPI';
}

function isRowCompleted(roleCode, row) {
  const st = (row.status || '').trim();
  if (roleCode === 'content_marketing') return DONE_STATUSES_CONTENT.includes(st);
  if (roleCode === 'video_editor') return DONE_STATUSES_VIDEO.includes(st);
  return DONE_STATUSES_ADS.includes(st);
}

/**
 * Tính toán chi tiết toàn bộ Task phát sinh của 1 bộ phận trong tháng đang xem:
 * - Số đầu việc phát sinh
 * - Tổng SL giao (target_quantity) & SL hoàn thành (quantity)
 * - Tỷ lệ hoàn thành (%)
 * - Điểm KPI cộng thêm từ Task phát sinh:
 *   Mỗi task phát sinh có trọng số adhoc_weight_pct (mặc định 5%).
 *   Khi hoàn thành: Điểm cộng = (adhoc_weight_pct / 100) * MIN(1.5, quantity / target_quantity).
 */
function computeDepartmentAdhocSummary(roleCode, rows) {
  let taskCount = 0;
  let assignedQty = 0;
  let completedQty = 0;
  let bonusScore = 0;
  let totalViewsOrInteractions = 0;
  let totalRevenue = 0;

  for (const r of rows) {
    if (!isRowAdhoc(roleCode, r)) continue;

    taskCount += 1;
    const tQty = Math.max(1, Number(r.target_quantity) || 1);
    const aQty = Math.max(0, Number(r.quantity ?? 1));
    const weightRatio = Math.max(0, Number(r.adhoc_weight_pct ?? 5)) / 100;
    const done = isRowCompleted(roleCode, r);

    assignedQty += tQty;
    if (done) {
      completedQty += aQty;
      const ratio = Math.min(1.5, aQty / tQty);
      bonusScore += weightRatio * ratio;
    }

    if (roleCode === 'content_marketing') {
      totalViewsOrInteractions += Number(r.views_or_interactions) || 0;
    } else if (roleCode === 'video_editor') {
      totalViewsOrInteractions += Number(r.actual_views) || 0;
    } else if (roleCode === 'performance_ads') {
      totalRevenue += (Number(r.conversion_revenue) || 0) + (Number(r.ecommerce_revenue) || 0);
    }
  }

  return {
    taskCount,
    assignedQty,
    completedQty,
    completionRate: assignedQty > 0 ? completedQty / assignedQty : 0,
    bonusScore: Math.round(bonusScore * 10000) / 10000,
    totalViewsOrInteractions,
    totalRevenue
  };
}

// ============================================================================
// 2. XÁC THỰC & PHÂN QUYỀN GIAO DIỆN THEO CHỨC DANH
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

async function loadUserProfile(user) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('*, job_roles(title)')
    .eq('id', user.id)
    .single();

  const normalizedEmail = (user.email || '').trim().toLowerCase();
  const resolvedRole = profile?.role_code || EMAIL_TO_ROLE_FALLBACK[normalizedEmail] || null;
  const permissionConfig = resolvedRole ? ROLE_PERMISSIONS[resolvedRole] : null;

  if (!permissionConfig) {
    await supabase.auth.signOut();
    showLoginScreen('Tài khoản chưa được phân quyền chức danh hợp lệ. Vui lòng liên hệ Marketing Manager.');
    return;
  }

  currentProfile = profile || { id: user.id, email: normalizedEmail, role_code: resolvedRole };
  currentRoleCode = resolvedRole;
  allowedTabs = permissionConfig.allowedTabs;

  const roleTitle = profile?.job_roles?.title || profile?.full_name || resolvedRole;
  document.getElementById('user-badge').textContent = `Chức danh: ${roleTitle}`;
  document.getElementById('permission-badge').textContent = `Phân quyền: ${permissionConfig.scopeLabel}`;

  const targetsBtn = document.getElementById('btn-open-targets-modal');
  if (resolvedRole === 'marketing_manager') {
    targetsBtn.classList.remove('hidden');
  } else {
    targetsBtn.classList.add('hidden');
  }

  applyRoleTabVisibility(permissionConfig);

  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');

  await Promise.all([loadPeriods(), loadCatalogAndDefinitions()]);
  syncDefaultFormDates();
  await refreshAllData();
  subscribeRealtime();
}

function applyRoleTabVisibility(permissionConfig) {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const tabKey = btn.dataset.tab;
    if (permissionConfig.allowedTabs.includes(tabKey)) {
      btn.classList.remove('hidden');
    } else {
      btn.classList.add('hidden');
      btn.classList.remove('active');
    }
  });

  document.querySelectorAll('.tab-content').forEach((section) => {
    section.classList.add('hidden');
  });

  activateTab(permissionConfig.defaultTab);
}

function activateTab(tabKey) {
  if (!allowedTabs.includes(tabKey)) return;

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
// 3. DANH MỤC GỢI Ý ĐỘNG (DATALIST + TỰ ĐỘNG LƯU LOẠI TASK MỚI)
// ============================================================================

async function loadCatalogAndDefinitions() {
  const [{ data: catData, error: catErr }, { data: defData }] = await Promise.all([
    supabase.from('task_catalog').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    supabase.from('kpi_definitions').select('*').order('sort_order', { ascending: true })
  ]);

  if (catErr) {
    catalogItems = [...DEFAULT_CATALOG_FALLBACK];
  } else {
    // Gộp danh mục từ DB với danh mục gợi ý mặc định (không trùng lặp)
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

// Tự động lưu loại task / kênh mới khi người dùng gõ tự do vào form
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

  // Ghi âm thầm lên bảng task_catalog (nếu bảng đã tồn tại)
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

// Modal Quản lý Danh mục Gợi ý
document.querySelectorAll('[data-manage-catalog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    openCatalogModal(btn.dataset.manageCatalog, 'task_type');
  });
});

function openCatalogModal(roleCode, defaultType = 'task_type') {
  const titles = {
    content_marketing: 'Danh mục Gợi ý Loại Task & Kênh — Content Marketing',
    video_editor: 'Danh mục Gợi ý Loại Video & Kênh — Video Editor',
    performance_ads: 'Danh mục Gợi ý Kênh & Task — Performance Ads'
  };

  document.getElementById('catalog-modal-title').textContent = titles[roleCode] || 'Quản lý Danh mục Task';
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
  const grp = document.getElementById('catalog-kpi-map-group');
  grp.classList.toggle('hidden', typeVal === 'channel');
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

  const { error } = await supabase.from('task_catalog').upsert(
    {
      role_code,
      catalog_type,
      name,
      kpi_metric_code,
      is_active: true
    },
    { onConflict: 'role_code,catalog_type,name' }
  );

  if (error) {
    alert(`Lưu ý: Bạn vẫn có thể gõ trực tiếp "${name}" vào ô Loại Task khi thêm task mà không cần lưu danh mục trước.`);
  }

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
// 4. KỲ BÁO CÁO & ĐIỀU HƯỚNG TAB
// ============================================================================

async function loadPeriods() {
  const { data: periods } = await supabase
    .from('reporting_periods')
    .select('*')
    .order('period_month', { ascending: true });

  const select = document.getElementById('period-select');
  select.innerHTML = (periods || [])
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

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activateTab(btn.dataset.tab);
  });
});

// ============================================================================
// 5. TẢI DỮ LIỆU & TÍNH TOÁN ĐỒNG BỘ (CỐ ĐỊNH + TASK PHÁT SINH)
// ============================================================================

async function refreshAllData() {
  // Luôn tải logs của các bộ phận được phép để tính chính xác cả Task cố định lẫn Task phát sinh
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
  await Promise.all(logTasks);

  const renderTasks = [];
  if (allowedTabs.includes('content_marketing')) {
    renderTasks.push(renderDepartmentSection('content_marketing'));
  }
  if (allowedTabs.includes('video_editor')) {
    renderTasks.push(renderDepartmentSection('video_editor'));
  }
  if (allowedTabs.includes('performance_ads')) {
    renderTasks.push(renderDepartmentSection('performance_ads'));
  }
  if (allowedTabs.includes('summary')) {
    renderTasks.push(renderExecutiveDashboard());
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

function getLogsByRole(roleCode) {
  if (roleCode === 'content_marketing') return cachedContentLogs;
  if (roleCode === 'video_editor') return cachedVideoLogs;
  return cachedAdsLogs;
}

async function renderDepartmentSection(roleCode) {
  if (roleCode === 'content_marketing') renderFilteredContentLogs();
  if (roleCode === 'video_editor') renderFilteredVideoLogs();
  if (roleCode === 'performance_ads') renderFilteredAdsLogs();

  renderTaskBreakdownTable(roleCode, getLogsByRole(roleCode));
  await renderRoleScorecard(roleCode);
}

// ============================================================================
// 6. BẢNG TỔNG HỢP THEO TỪNG LOẠI TASK (CỐ ĐỊNH & PHÁT SINH)
// ============================================================================

function renderTaskBreakdownTable(roleCode, rows) {
  const tbody = document.getElementById(`breakdown-${roleCode}-tbody`);
  if (!tbody) return;

  const groups = new Map();

  for (const r of rows) {
    const catName =
      roleCode === 'performance_ads' ? r.campaign_channel || 'Khác' : r.task_category || 'Khác';
    const isAdhoc = isRowAdhoc(roleCode, r);
    const done = isRowCompleted(roleCode, r);
    const tQty = Math.max(1, Number(r.target_quantity) || 1);
    const aQty = Math.max(0, Number(r.quantity ?? 1));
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

// ============================================================================
// 7. BẢNG CHẤM ĐIỂM KPI TỪNG BỘ PHẬN (KPI CỐ ĐỊNH + ĐIỂM TASK PHÁT SINH)
// ============================================================================

async function renderRoleScorecard(roleCode) {
  const { data: items } = await supabase
    .from('v_kpi_monthly_scorecard')
    .select('*')
    .eq('period_month', currentPeriod)
    .eq('role_code', roleCode)
    .order('sort_order', { ascending: true });

  const fixedScore = (items || []).reduce((acc, i) => acc + Number(i.weighted_score), 0);
  const adhocSummary = computeDepartmentAdhocSummary(roleCode, getLogsByRole(roleCode));

  // Tổng điểm KPI = Điểm KPI cố định + Điểm Task phát sinh (Trần tối đa 150%)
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
      <td>TỔNG ĐIỂM KPI THÁNG (CỐ ĐỊNH + TASK PHÁT SINH • TRẦN 150%)</td>
      <td></td>
      <td>100% + PS</td>
      <td>-</td>
      <td>-</td>
      <td>${fmtPct(finalScore)}</td>
      <td>${rating}</td>
    </tr>`;
}

// ============================================================================
// 8. DASHBOARD TỔNG HỢP MARKETING (BAO GỒM TASK PHÁT SINH TOÀN TEAM)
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

  // Tính tổng hợp Task phát sinh cho từng bộ phận trong kỳ đang chọn
  const adhocByRole = {
    content_marketing: computeDepartmentAdhocSummary('content_marketing', cachedContentLogs),
    video_editor: computeDepartmentAdhocSummary('video_editor', cachedVideoLogs),
    performance_ads: computeDepartmentAdhocSummary('performance_ads', cachedAdsLogs)
  };

  const totalAdhocTasks =
    adhocByRole.content_marketing.taskCount +
    adhocByRole.video_editor.taskCount +
    adhocByRole.performance_ads.taskCount;
  const totalAdhocAssigned =
    adhocByRole.content_marketing.assignedQty +
    adhocByRole.video_editor.assignedQty +
    adhocByRole.performance_ads.assignedQty;
  const totalAdhocCompleted =
    adhocByRole.content_marketing.completedQty +
    adhocByRole.video_editor.completedQty +
    adhocByRole.performance_ads.completedQty;

  // Tính lại điểm KPI từng vị trí (KPI cố định + Điểm Task phát sinh)
  const enrichedRoles = (roles || []).map((r) => {
    const adhoc = adhocByRole[r.role_code] || { taskCount: 0, assignedQty: 0, completedQty: 0, bonusScore: 0 };
    const fixedScore = Number(r.total_kpi_score) || 0;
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
    // 6 Thẻ KPI Scorecards (Bổ sung thẻ Task phát sinh)
    document.getElementById('executive-cards').innerHTML = `
      <div class="card">
        <div class="card-header">KPI TRUNG BÌNH TEAM</div>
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

  const roleHighlights = {
    content_marketing: exec
      ? `Bài đăng: ${exec.content_posts} • Kịch bản: ${exec.content_scripts} • PS: ${adhocByRole.content_marketing.completedQty}/${adhocByRole.content_marketing.assignedQty}`
      : '-',
    video_editor: exec
      ? `Video: ${exec.video_total_done} • Views: ${fmtNum(exec.video_total_views)} • PS: ${adhocByRole.video_editor.completedQty}/${adhocByRole.video_editor.assignedQty}`
      : '-',
    performance_ads: exec
      ? `Mess: ${exec.ads_mess} • Leads: ${exec.ads_leads} • DT: ${fmtNum(exec.total_marketing_revenue)}đ`
      : '-'
  };

  document.getElementById('role-summary-tbody').innerHTML =
    enrichedRoles
      .map(
        (r, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${r.role_title}</strong></td>
        <td>${roleHighlights[r.role_code] || '-'}</td>
        <td>${fmtPct(r.fixedScore)}</td>
        <td>${r.adhoc.bonusScore > 0 ? `<strong style="color:#5B21B6;">+${fmtPct(r.adhoc.bonusScore)}</strong>` : '0.0%'}</td>
        <td><strong>${fmtPct(r.totalScore)}</strong></td>
        <td>${ratingBadge(r.rating)}</td>
      </tr>
    `
      )
      .join('') +
    (exec
      ? `
      <tr class="summary-row">
        <td></td>
        <td>KPI TRUNG BÌNH TOÀN TEAM MARKETING</td>
        <td>Tổng hợp 3 bộ phận</td>
        <td>${fmtPct(exec.team_avg_kpi_score)}</td>
        <td>+${fmtPct(
          (adhocByRole.content_marketing.bonusScore +
            adhocByRole.video_editor.bonusScore +
            adhocByRole.performance_ads.bonusScore) /
            3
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
// 9. HIỂN THỊ & LỌC TASK THEO TỪNG BỘ PHẬN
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

// ============================================================================
// 10. THÊM MỚI, SỬA, NHÂN BẢN & XÓA TASK (CÓ FALLBACK SCHEMA CŨ)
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

    // Xác định chế độ KPI (nếu chọn AUTO thì suy luận từ Loại Task)
    const catField = tableName === 'ads_daily_logs' ? payload.campaign_channel : payload.task_category;
    if (payload.kpi_metric_code === 'AUTO') {
      payload.kpi_metric_code = getResolvedMetricForRow(requiredTab, {
        task_category: catField,
        campaign_channel: catField
      });
    }

    // Tự động lưu Loại Task & Kênh mới vào danh mục gợi ý
    await ensureCatalogEntryExists(requiredTab, 'task_type', catField, payload.kpi_metric_code);
    if (payload.channel) {
      await ensureCatalogEntryExists(requiredTab, 'channel', payload.channel, null);
    }

    let { error } = await supabase.from(tableName).insert(payload);

    // Fallback nếu Supabase chưa chạy bản nâng cấp schema mới nhất (chưa có cột target_quantity / adhoc_weight_pct)
    if (error && (error.code === '42703' || error.code === 'PGRST204' || String(error.message).includes('column'))) {
      legacySchemaDetected = true;
      document.getElementById('schema-warning-banner')?.classList.remove('hidden');

      const fallbackPayload = { ...payload };
      delete fallbackPayload.target_quantity;
      delete fallbackPayload.adhoc_weight_pct;
      delete fallbackPayload.kpi_metric_code;
      delete fallbackPayload.quantity;
      delete fallbackPayload.priority;
      delete fallbackPayload.deadline_date;
      delete fallbackPayload.notes;
      if (tableName === 'ads_daily_logs') {
        delete fallbackPayload.campaign_name;
        delete fallbackPayload.status;
      }

      const retryRes = await supabase.from(tableName).insert(fallbackPayload);
      error = retryRes.error;
    }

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
      <div class="form-group"><label>Loại Task (Gõ tự do hoặc chọn)</label><input type="text" name="task_category" list="datalist-content-task_type" value="${escapeHtml(r.task_category)}" required /></div>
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

  const { error } = await supabase.from(table).update(payload).eq('id', id);
  if (error) {
    alert(`Không thể cập nhật task (${error.message}).`);
    return;
  }

  document.getElementById('edit-task-modal').classList.add('hidden');
  await refreshAllData();
});

// ============================================================================
// 11. ĐIỀU CHỈNH CHỈ TIÊU KPI THÁNG (DÀNH CHO MARKETING MANAGER)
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
// 12. ĐỒNG BỘ REALTIME & TIỆN ÍCH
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
  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'task_catalog' }, loadCatalogAndDefinitions);

  realtimeChannel = channel.subscribe();
}

initAuth();
