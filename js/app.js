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

let currentPeriod = '2026-12-01';
let currentProfile = null;
let realtimeChannel = null;

// ============================================================================
// 1. XÁC THỰC & PHÂN QUYỀN THEO CHỨC DANH
// ============================================================================

async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) {
    await loadUserProfile(session.user.id);
  } else {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-screen').classList.add('hidden');
  }
}

async function loadUserProfile(userId) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('*, job_roles(title)')
    .eq('id', userId)
    .single();

  currentProfile = profile;
  const roleTitle = profile?.job_roles?.title || profile?.full_name || 'Phòng Marketing';
  document.getElementById('user-badge').textContent = `Chức danh: ${roleTitle}`;

  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-screen').classList.remove('hidden');

  await loadPeriods();
  syncDefaultFormDates();
  await refreshAllData();
  subscribeRealtime();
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

  await loadUserProfile(data.user.id);
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await supabase.auth.signOut();
  location.reload();
});

// ============================================================================
// 2. KỲ BÁO CÁO (12/2026 - 12/2027) & ĐIỀU HƯỚNG TAB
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
  document.querySelectorAll('input[type="date"]').forEach((inp) => {
    if (!inp.value) {
      inp.value = currentPeriod;
    }
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((s) => s.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

// ============================================================================
// 3. TẢI & HIỂN THỊ DỮ LIỆU DASHBOARD + SCORECARDS + NHẬT KÝ
// ============================================================================

async function refreshAllData() {
  await Promise.all([
    renderExecutiveDashboard(),
    renderRoleScorecard('content_marketing'),
    renderRoleScorecard('video_editor'),
    renderRoleScorecard('performance_ads'),
    renderDepartmentLogs()
  ]);
}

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

  if (exec) {
    // 5 Thẻ KPI Scorecards
    document.getElementById('executive-cards').innerHTML = `
      <div class="card">
        <div class="card-header">KPI TRUNG BÌNH TEAM</div>
        <div class="card-body">
          <div class="card-value">${fmtPct(exec.team_avg_kpi_score)}</div>
          <div class="card-sub">Xếp loại: ${exec.team_rating}</div>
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
    `;

    // Bảng 1: 7 Chỉ tiêu đánh giá toàn Team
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

    let sumRatio = 0;
    const teamRowsHtml = teamMetrics
      .map((m) => {
        const ratio = m.target > 0 ? m.actual / m.target : 0;
        sumRatio += ratio;
        return `
          <tr>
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
        <td>${exec.team_rating}</td>
      </tr>
    `;
  }

  // Bảng 2: Tổng hợp điểm KPI theo chức danh
  const roleHighlights = {
    content_marketing: exec ? `Bài đăng: ${exec.content_posts} • Kịch bản: ${exec.content_scripts}` : '-',
    video_editor: exec ? `Video: ${exec.video_total_done} • Views thực tế: ${fmtNum(exec.video_total_views)}` : '-',
    performance_ads: exec ? `Mess: ${exec.ads_mess} • Leads: ${exec.ads_leads} • Doanh thu: ${fmtNum(exec.total_marketing_revenue)}đ` : '-'
  };

  document.getElementById('role-summary-tbody').innerHTML =
    (roles || [])
      .map(
        (r, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${r.role_title}</strong></td>
        <td>${roleHighlights[r.role_code] || '-'}</td>
        <td>${fmtPct(r.total_weight)}</td>
        <td><strong>${fmtPct(r.total_kpi_score)}</strong></td>
        <td>${ratingBadge(r.rating_label)}</td>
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
        <td>100.0%</td>
        <td>${fmtPct(exec.team_avg_kpi_score)}</td>
        <td>${exec.team_rating}</td>
      </tr>`
      : '');

  // Bảng 3: Xu hướng 13 tháng (12/2026 - 12/2027)
  document.getElementById('yearly-trend-tbody').innerHTML = (yearly || [])
    .map(
      (y) => `
      <tr>
        <td><strong>${y.period_label}</strong></td>
        <td><strong>${fmtPct(y.team_avg_kpi_score)}</strong></td>
        <td>${ratingBadge(y.team_rating)}</td>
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

async function renderRoleScorecard(roleCode) {
  const { data: items } = await supabase
    .from('v_kpi_monthly_scorecard')
    .select('*')
    .eq('period_month', currentPeriod)
    .eq('role_code', roleCode)
    .order('sort_order', { ascending: true });

  const totalScore = (items || []).reduce((acc, i) => acc + Number(i.weighted_score), 0);
  const rating = totalScore >= 0.9 ? 'Xuất sắc' : totalScore >= 0.75 ? 'Đạt yêu cầu' : 'Cần cải thiện';

  const tbody = document.getElementById(`scorecard-${roleCode}-tbody`);
  tbody.innerHTML =
    (items || [])
      .map(
        (i) => `
    <tr>
      <td>${i.sort_order}</td>
      <td>${i.metric_name}</td>
      <td>${i.unit}</td>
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
    `
    <tr class="summary-row">
      <td></td>
      <td>TỔNG ĐIỂM KPI THÁNG ĐANG XEM</td>
      <td></td>
      <td>100.0%</td>
      <td>-</td>
      <td>-</td>
      <td>${fmtPct(totalScore)}</td>
      <td>${rating}</td>
    </tr>`;
}

async function renderDepartmentLogs() {
  const [{ data: cLogs }, { data: vLogs }, { data: aLogs }] = await Promise.all([
    supabase.from('content_logs').select('*').eq('period_month', currentPeriod).order('publish_date', { ascending: false }),
    supabase.from('video_logs').select('*').eq('period_month', currentPeriod).order('delivery_date', { ascending: false }),
    supabase.from('ads_daily_logs').select('*').eq('period_month', currentPeriod).order('ad_date', { ascending: false })
  ]);

  document.getElementById('logs-content-tbody').innerHTML =
    (cLogs || []).length === 0
      ? `<tr><td colspan="7" class="empty-cell">Chưa có dữ liệu Content Marketing trong kỳ này.</td></tr>`
      : (cLogs || [])
          .map(
            (r) => `
        <tr>
          <td>${r.publish_date}</td>
          <td>${r.task_category}</td>
          <td>${r.title}</td>
          <td>${r.channel}</td>
          <td>${fmtNum(r.views_or_interactions)}</td>
          <td><span class="badge ${r.status === 'Đã đăng' ? 'badge-good' : 'badge-warn'}">${r.status}</span></td>
          <td><button type="button" class="btn-del" data-table="content_logs" data-id="${r.id}">Xóa</button></td>
        </tr>
      `
          )
          .join('');

  document.getElementById('logs-video-tbody').innerHTML =
    (vLogs || []).length === 0
      ? `<tr><td colspan="8" class="empty-cell">Chưa có dữ liệu Video Editor trong kỳ này.</td></tr>`
      : (vLogs || [])
          .map(
            (r) => `
        <tr>
          <td>${r.delivery_date}</td>
          <td>${r.task_category}</td>
          <td>${r.video_title}</td>
          <td>${r.channel}</td>
          <td>${fmtNum(r.actual_views)}</td>
          <td>${r.is_viral ? '<span class="badge badge-good">Đạt &ge;10k</span>' : '-'}</td>
          <td><span class="badge ${r.status === 'Hoàn thiện' ? 'badge-good' : 'badge-warn'}">${r.status}</span></td>
          <td><button type="button" class="btn-del" data-table="video_logs" data-id="${r.id}">Xóa</button></td>
        </tr>
      `
          )
          .join('');

  document.getElementById('logs-ads-tbody').innerHTML =
    (aLogs || []).length === 0
      ? `<tr><td colspan="10" class="empty-cell">Chưa có dữ liệu Performance Ads trong kỳ này.</td></tr>`
      : (aLogs || [])
          .map(
            (r) => `
        <tr>
          <td>${r.ad_date}</td>
          <td>${r.campaign_channel}</td>
          <td>${fmtNum(r.ad_spend)}</td>
          <td>${fmtNum(r.mess_count)}</td>
          <td>${fmtNum(r.lead_count)}</td>
          <td>${fmtNum(r.cpl)}</td>
          <td>${fmtNum(r.conversion_revenue)}</td>
          <td>${fmtNum(r.ecommerce_revenue)}</td>
          <td><strong>${Number(r.roas).toFixed(2)}x</strong></td>
          <td><button type="button" class="btn-del" data-table="ads_daily_logs" data-id="${r.id}">Xóa</button></td>
        </tr>
      `
          )
          .join('');
}

// ============================================================================
// 4. THÊM MỚI & XÓA BẢN GHI (KIỂM SOÁT BỞI SUPABASE RLS)
// ============================================================================

function bindInsertForm(formId, tableName, numericFields) {
  document.getElementById(formId).addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = { created_by: currentProfile?.id };

    for (const [k, v] of fd.entries()) {
      payload[k] = numericFields.includes(k) ? Number(v) : v;
    }

    const { error } = await supabase.from(tableName).insert(payload);
    if (error) {
      alert(`Không thể lưu dữ liệu (${error.message}). Tài khoản chức danh của bạn không có quyền ghi vào bảng này.`);
      return;
    }

    e.target.reset();
    syncDefaultFormDates();
    await refreshAllData();
  });
}

bindInsertForm('form-content', 'content_logs', ['views_or_interactions']);
bindInsertForm('form-video', 'video_logs', ['actual_views']);
bindInsertForm('form-ads', 'ads_daily_logs', [
  'ad_spend',
  'mess_count',
  'lead_count',
  'conversion_revenue',
  'ecommerce_revenue'
]);

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-del');
  if (!btn) return;

  const { table, id } = btn.dataset;
  if (!confirm('Bạn có chắc chắn muốn xóa bản ghi này?')) return;

  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) {
    alert(`Không thể xóa bản ghi (${error.message}). Tài khoản chức danh của bạn không có quyền xóa mục này.`);
    return;
  }

  await refreshAllData();
});

// ============================================================================
// 5. ĐỒNG BỘ REALTIME
// ============================================================================

function subscribeRealtime() {
  if (realtimeChannel) return;
  realtimeChannel = supabase
    .channel('voido-marketing-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'content_logs' }, refreshAllData)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'video_logs' }, refreshAllData)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ads_daily_logs' }, refreshAllData)
    .subscribe();
}

initAuth();
