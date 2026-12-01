/* VOIDO COFFEE ROASTER — Marketing KPI Tracker Logic */

const STORAGE_KEY = "voido_kpi_tracker_v4";
const ACCOUNT_STORAGE_KEY = "voido_active_account_v4";
const LOGO_STORAGE_KEY = "voido_custom_logo_v2";
const BROADCAST_CHANNEL_NAME = "voido_kpi_sync_channel";

let appState = loadState();
let currentWeek = "w1";
let activeTab = "overview";
let activeAccount = localStorage.getItem(ACCOUNT_STORAGE_KEY) || "admin";
let pendingFocusKpiId = null;
let kpiBarChart = null;
let viewsDoughnutChart = null;
let syncChannel = null;

if ("BroadcastChannel" in window) {
  syncChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  syncChannel.onmessage = (event) => {
    if (event.data && event.data.type === "STATE_UPDATED") {
      appState = event.data.state;
      renderAll(false);
    }
  };
}

window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY && e.newValue) {
    try {
      appState = JSON.parse(e.newValue);
      renderAll(false);
    } catch (_) {}
  }
});

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.members) && parsed.weeks) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Không thể đọc localStorage:", e);
  }
  return createInitialState();
}

function saveState(broadcast = true) {
  appState.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (e) {
    console.warn("Không thể lưu localStorage:", e);
  }
  if (broadcast && syncChannel) {
    try {
      syncChannel.postMessage({ type: "STATE_UPDATED", state: appState });
    } catch (_) {}
  }
}

function formatNum(n) {
  if (isNaN(n) || n === null) return "0";
  return Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function getRank(score) {
  if (score >= 100) return { label: "Xuất sắc", cls: "rank-excellent" };
  if (score >= 85) return { label: "Tốt", cls: "rank-good" };
  if (score >= 70) return { label: "Đạt", cls: "rank-pass" };
  return { label: "Cần cải thiện", cls: "rank-low" };
}

/* Kiểm tra quyền chỉnh sửa theo tài khoản đang đăng nhập */
function canEditMember(memberId) {
  if (activeAccount === "admin") return true;
  const currentUser = appState.members.find(m => m.id === activeAccount);
  if (!currentUser) return true;
  if (currentUser.permission === "admin") return true;
  return currentUser.id === memberId;
}

function isAdminAccount() {
  if (activeAccount === "admin") return true;
  const currentUser = appState.members.find(m => m.id === activeAccount);
  return currentUser ? currentUser.permission === "admin" : false;
}

/* Tự động chia lại phần trăm tỷ trọng theo tỷ lệ phù hợp để tổng luôn đạt 100% */
function distributeWeightsTo100(weights) {
  const n = weights.length;
  if (n === 0) return [];
  if (n === 1) return [100];

  const total = weights.reduce((s, w) => s + Math.max(0, Number(w) || 0), 0);
  if (total <= 0) {
    const base = Math.floor(100 / n);
    const rem = 100 - base * n;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }

  const exact = weights.map(w => (Math.max(0, Number(w) || 0) / total) * 100);
  const floored = exact.map(v => Math.floor(v));
  let remainder = 100 - floored.reduce((s, v) => s + v, 0);

  const order = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floored[order[i % n].idx] += 1;
  }
  return floored;
}

/* Chia lại tỷ trọng khi 1 dòng được chỉnh tay sang giá trị fixedWeight */
function rebalanceWithFixedIndex(kpis, fixedIdx, fixedWeight) {
  const n = kpis.length;
  if (n === 0) return;
  if (n === 1) {
    kpis[0].weight = 100;
    return;
  }

  const clamped = Math.max(0, Math.min(100, Math.round(Number(fixedWeight) || 0)));
  kpis[fixedIdx].weight = clamped;

  const remainingTarget = 100 - clamped;
  const otherIndices = kpis.map((_, i) => i).filter(i => i !== fixedIdx);
  const otherSum = otherIndices.reduce((s, i) => s + Math.max(0, Number(kpis[i].weight) || 0), 0);

  if (remainingTarget <= 0) {
    otherIndices.forEach(i => { kpis[i].weight = 0; });
    return;
  }

  if (otherSum <= 0) {
    const base = Math.floor(remainingTarget / otherIndices.length);
    let rem = remainingTarget - base * otherIndices.length;
    otherIndices.forEach(i => {
      kpis[i].weight = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    });
    return;
  }

  const exact = otherIndices.map(i => (Math.max(0, Number(kpis[i].weight) || 0) / otherSum) * remainingTarget);
  const floored = exact.map(v => Math.floor(v));
  let rem = remainingTarget - floored.reduce((s, v) => s + v, 0);

  const order = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let j = 0; j < rem; j++) {
    floored[order[j % otherIndices.length].idx] += 1;
  }

  otherIndices.forEach((memberKpiIdx, pos) => {
    kpis[memberKpiIdx].weight = floored[pos];
  });
}

/* Đồng bộ số liệu từ Nhật ký / Clip / Ads sang Bảng KPI */
function syncWeekMetrics(weekObj) {
  appState.members.forEach(member => {
    const mData = weekObj[member.id];
    if (!mData) return;

    if (member.template === "content" && Array.isArray(mData.posts)) {
      const publishedPosts = mData.posts.filter(p => p.status === "Đã đăng");
      const totalPostViews = mData.posts.reduce((sum, p) => sum + (Number(p.views) || 0), 0);
      mData.kpis.forEach(k => {
        if (k.id === "posts") k.actual = publishedPosts.length;
        if (k.id === "views15") k.actual = Math.round(totalPostViews * 1.5);
      });
    } else if (member.template === "video" && Array.isArray(mData.clips)) {
      const completedClips = mData.clips.filter(c => c.status === "Hoàn thiện");
      const totalClipViews = mData.clips.reduce((sum, c) => sum + (Number(c.views) || 0), 0);
      mData.kpis.forEach(k => {
        if (k.id === "completed") k.actual = completedClips.length;
        if (k.id === "clipViews15") k.actual = Math.round(totalClipViews * 1.5);
      });
    } else if (member.template === "ads" && Array.isArray(mData.campaigns)) {
      const camps = mData.campaigns;
      const totalMess = camps.reduce((s, c) => s + (Number(c.mess) || 0), 0);
      const totalLeads = camps.reduce((s, c) => s + (Number(c.leads) || 0), 0);
      const totalSpend = camps.reduce((s, c) => s + (Number(c.spend) || 0), 0);
      const totalRevenue = camps.reduce((s, c) => s + (Number(c.revenue) || 0), 0);
      const avgCtr = camps.length
        ? camps.reduce((s, c) => s + (Number(c.ctr) || 0), 0) / camps.length
        : 0;

      mData.kpis.forEach(k => {
        if (k.id === "mess") k.actual = totalMess;
        if (k.id === "leads") k.actual = totalLeads;
        if (k.id === "cpl") k.actual = totalLeads > 0 ? Math.round(totalSpend / totalLeads) : 0;
        if (k.id === "roas") k.actual = totalSpend > 0 ? +(totalRevenue / totalSpend).toFixed(2) : 0;
        if (k.id === "ctr") k.actual = +avgCtr.toFixed(2);
      });
    } else if (member.template === "general" && Array.isArray(mData.tasks)) {
      const doneTasks = mData.tasks.filter(t => t.status === "Hoàn thành").length;
      mData.kpis.forEach(k => {
        if (k.id === "tasksDone") k.actual = doneTasks;
      });
    }
  });
}

function calcKpiItem(item) {
  const target = Number(item.target) || 0;
  const actual = Number(item.actual) || 0;
  const weight = Number(item.weight) || 0;
  let completion = 0;

  if (target > 0) {
    if (item.mode === "lower") {
      completion = actual > 0 ? (target / actual) * 100 : 0;
    } else {
      completion = (actual / target) * 100;
    }
  }
  const capped = Math.min(completion, 150);
  const weightedScore = (capped * weight) / 100;
  return { completion: +completion.toFixed(1), weightedScore: +weightedScore.toFixed(1) };
}

function calcMemberScore(kpis) {
  const total = kpis.reduce((sum, item) => sum + calcKpiItem(item).weightedScore, 0);
  return +total.toFixed(1);
}

/* Render Account Selector & Navigation Tabs */
function renderAccountAndTabs() {
  const accSelect = document.getElementById("accountSelector");
  if (!appState.members.some(m => m.id === activeAccount) && activeAccount !== "admin") {
    activeAccount = "admin";
  }

  accSelect.innerHTML = [
    `<option value="admin" ${activeAccount === "admin" ? "selected" : ""}>Quản lý Team (Toàn quyền)</option>`,
    ...appState.members.map(m =>
      `<option value="${m.id}" ${activeAccount === m.id ? "selected" : ""}>${escapeHtml(m.name)} (${escapeHtml(m.shortRole)})</option>`
    )
  ].join("");

  const addMemberBtn = document.getElementById("btnOpenAddMember");
  if (addMemberBtn) {
    addMemberBtn.disabled = !isAdminAccount();
    addMemberBtn.title = isAdminAccount()
      ? "Thêm thành viên mới vào team Marketing"
      : "Chỉ tài khoản Quản lý mới có quyền thêm thành viên";
  }

  if (activeTab !== "overview" && !appState.members.some(m => m.id === activeTab)) {
    activeTab = "overview";
  }

  const navTabs = document.getElementById("navTabs");
  navTabs.innerHTML = [
    `<button class="tab-btn ${activeTab === "overview" ? "active" : ""}" data-tab="overview" onclick="switchTab('overview')">Tổng quan Team (${appState.members.length})</button>`,
    ...appState.members.map(m => `
      <button class="tab-btn ${activeTab === m.id ? "active" : ""}" data-tab="${m.id}" onclick="switchTab('${m.id}')">
        ${escapeHtml(m.name)} <span>${escapeHtml(m.shortRole)}</span>
      </button>
    `)
  ].join("");
}

/* Render tổng thể */
function renderAll(shouldSave = true) {
  const weekObj = appState.weeks[currentWeek];
  syncWeekMetrics(weekObj);
  if (shouldSave) saveState(true);

  renderAccountAndTabs();
  renderOverview(weekObj);
  renderAllMemberPanels(weekObj);

  // Giữ trạng thái tab active
  document.querySelectorAll(".tab-panel").forEach(p => {
    p.classList.toggle("active", p.id === `tab-${activeTab}`);
  });

  if (pendingFocusKpiId) {
    const el = document.getElementById(pendingFocusKpiId);
    if (el) {
      el.focus();
      el.select();
    }
    pendingFocusKpiId = null;
  }
}

function getMemberFocusSummary(member, mData) {
  if (member.template === "content") {
    const posts = (mData.kpis.find(k => k.id === "posts") || {}).actual || 0;
    const views = (mData.kpis.find(k => k.id === "views15") || {}).actual || 0;
    return `${posts} bài đăng • ${formatNum(views)} điểm Views (×1.5)`;
  }
  if (member.template === "video") {
    const clips = (mData.kpis.find(k => k.id === "completed") || {}).actual || 0;
    const views = (mData.kpis.find(k => k.id === "clipViews15") || {}).actual || 0;
    return `${clips} video hoàn thiện • ${formatNum(views)} điểm Views (×1.5)`;
  }
  if (member.template === "ads") {
    const mess = (mData.kpis.find(k => k.id === "mess") || {}).actual || 0;
    const leads = (mData.kpis.find(k => k.id === "leads") || {}).actual || 0;
    const roas = (mData.kpis.find(k => k.id === "roas") || {}).actual || 0;
    return `${mess} Mess • ${leads} Leads • ROAS ${roas}x`;
  }
  const tasksDone = (mData.kpis.find(k => k.id === "tasksDone") || {}).actual || 0;
  return `${tasksDone} đầu việc tuần hoàn thành • ${mData.kpis.length} hạng mục KPI`;
}

function renderOverview(weekObj) {
  document.getElementById("currentWeekBadge").textContent = WEEK_LABELS[currentWeek];

  const memberStats = appState.members.map(m => {
    const mData = weekObj[m.id];
    const score = calcMemberScore(mData.kpis);
    return {
      member: m,
      mData,
      score,
      focus: getMemberFocusSummary(m, mData)
    };
  });

  const teamAvg = memberStats.length
    ? +(memberStats.reduce((s, x) => s + x.score, 0) / memberStats.length).toFixed(1)
    : 0;

  let totalContentViews15 = 0;
  let totalVideoViews15 = 0;
  let totalMess = 0;
  let totalLeads = 0;
  let totalProducts = 0;
  let totalPostsCount = 0;
  let totalClipsCount = 0;

  memberStats.forEach(({ member, mData }) => {
    if (member.template === "content") {
      totalContentViews15 += (mData.kpis.find(k => k.id === "views15") || {}).actual || 0;
      const pCount = (mData.kpis.find(k => k.id === "posts") || {}).actual || 0;
      totalPostsCount += pCount;
      totalProducts += pCount;
    } else if (member.template === "video") {
      totalVideoViews15 += (mData.kpis.find(k => k.id === "clipViews15") || {}).actual || 0;
      const cCount = (mData.kpis.find(k => k.id === "completed") || {}).actual || 0;
      totalClipsCount += cCount;
      totalProducts += cCount;
    } else if (member.template === "ads") {
      totalMess += (mData.kpis.find(k => k.id === "mess") || {}).actual || 0;
      totalLeads += (mData.kpis.find(k => k.id === "leads") || {}).actual || 0;
    } else if (member.template === "general") {
      totalProducts += (mData.kpis.find(k => k.id === "tasksDone") || {}).actual || 0;
    }
  });

  const totalViews15 = totalContentViews15 + totalVideoViews15;

  document.getElementById("overviewCards").innerHTML = `
    <div class="summary-card">
      <div class="label">KPI Trung Bình Team (${appState.members.length} NS)</div>
      <div class="value">${teamAvg}%</div>
      <div class="meta">Xếp loại: ${getRank(teamAvg).label}</div>
    </div>
    <div class="summary-card">
      <div class="label">Tổng Điểm Views (× 1.5)</div>
      <div class="value">${formatNum(totalViews15)}</div>
      <div class="meta">Content: ${formatNum(totalContentViews15)} • Video: ${formatNum(totalVideoViews15)}</div>
    </div>
    <div class="summary-card">
      <div class="label">Hiệu Quả Ads (Mess / Leads)</div>
      <div class="value">${formatNum(totalMess)} / ${formatNum(totalLeads)}</div>
      <div class="meta">Tổng chuyển đổi khách hàng B2B</div>
    </div>
    <div class="summary-card">
      <div class="label">Sản Phẩm Hoàn Thiện</div>
      <div class="value">${totalProducts}</div>
      <div class="meta">${totalPostsCount} bài đăng • ${totalClipsCount} video hoàn thiện</div>
    </div>
  `;

  const sorted = [...memberStats].sort((a, b) => b.score - a.score);
  document.getElementById("leaderboardBody").innerHTML = sorted.map(item => {
    const rank = getRank(item.score);
    const barWidth = Math.min(item.score, 100);
    return `
      <tr>
        <td><strong>${escapeHtml(item.member.name)}</strong></td>
        <td>${escapeHtml(item.member.role)}</td>
        <td>${item.focus}</td>
        <td>
          <div class="progress-wrap">
            <div class="progress-fill" style="width:${barWidth}%"></div>
          </div>
        </td>
        <td><strong class="highlight-val">${item.score}%</strong></td>
        <td><span class="rank-pill ${rank.cls}">${rank.label}</span></td>
        <td><button class="btn btn-outline btn-sm" onclick="switchTab('${item.member.id}')">Mở bảng</button></td>
      </tr>
    `;
  }).join("");

  renderCharts(memberStats);
}

function renderCharts(memberStats) {
  const ctxBar = document.getElementById("kpiBarChart").getContext("2d");
  if (kpiBarChart) kpiBarChart.destroy();

  const barColors = ["#A30000", "#C93B3B", "#5C1111", "#8B2635", "#D96B6B", "#3D0C0C"];
  kpiBarChart = new Chart(ctxBar, {
    type: "bar",
    data: {
      labels: memberStats.map(s => `${s.member.name} (${s.member.shortRole})`),
      datasets: [{
        label: "% Hoàn thành KPI",
        data: memberStats.map(s => s.score),
        backgroundColor: memberStats.map((_, idx) => barColors[idx % barColors.length]),
        borderRadius: 8,
        maxBarThickness: 56
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          max: Math.max(120, Math.ceil(Math.max(...memberStats.map(s => s.score), 100) / 10) * 10)
        }
      }
    }
  });

  const ctxDoughnut = document.getElementById("viewsDoughnutChart").getContext("2d");
  if (viewsDoughnutChart) viewsDoughnutChart.destroy();

  const viewContributors = memberStats
    .map(s => {
      const vItem = s.mData.kpis.find(k => k.id === "views15" || k.id === "clipViews15");
      return {
        label: `${s.member.name} (${s.member.shortRole} ×1.5)`,
        val: vItem ? Number(vItem.actual) || 0 : 0
      };
    })
    .filter(x => x.val > 0 || viewContributorsFallback(memberStats));

  viewsDoughnutChart = new Chart(ctxDoughnut, {
    type: "doughnut",
    data: {
      labels: viewContributors.map(v => v.label),
      datasets: [{
        data: viewContributors.map(v => v.val),
        backgroundColor: ["#A30000", "#E2A6A6", "#6B1D1D", "#F0CACA"],
        borderWidth: 2,
        borderColor: "#FFFFFF"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" } }
    }
  });
}

function viewContributorsFallback(memberStats) {
  return memberStats.filter(s => s.member.template === "content" || s.member.template === "video").length <= 2;
}

/* Render toàn bộ tab nhân sự */
function renderAllMemberPanels(weekObj) {
  const container = document.getElementById("memberPanelsContainer");
  container.innerHTML = appState.members.map(member => {
    const mData = weekObj[member.id];
    const totalScore = calcMemberScore(mData.kpis);
    const rank = getRank(totalScore);
    const weightSum = mData.kpis.reduce((s, k) => s + (Number(k.weight) || 0), 0);
    const editable = canEditMember(member.id);
    const disAttr = editable ? "" : "disabled";

    const kpiRowsHtml = mData.kpis.map((item, idx) => {
      const res = calcKpiItem(item);
      const nameCell = item.custom
        ? `<div class="custom-kpi-name-wrap">
            <input id="kpi-name-${member.id}-${idx}" type="text" class="table-input table-input-kpi-bold" value="${escapeHtml(item.name)}" placeholder="Tên đầu mục công việc tuần..." ${disAttr} onchange="updateKpiText('${member.id}', ${idx}, 'name', this.value)" />
            ${editable ? `<button type="button" class="btn-icon-del" title="Xóa đầu mục tuần" onclick="deleteWeeklyKpi('${member.id}', ${idx})">✕</button>` : ""}
          </div>`
        : `<strong>${escapeHtml(item.name)}</strong>${item.mode === "lower" ? ' <span class="auto-tag">Thấp hơn là tốt</span>' : ""}`;

      const unitCell = item.custom
        ? `<input type="text" class="table-input table-input-kpi-bold" style="max-width:85px" value="${escapeHtml(item.unit)}" ${disAttr} onchange="updateKpiText('${member.id}', ${idx}, 'unit', this.value)" />`
        : `<strong>${escapeHtml(item.unit)}</strong>`;

      const actualCell = item.auto
        ? `<strong class="highlight-val">${formatNum(item.actual)}</strong><span class="auto-tag">Tự động</span>`
        : `<input type="number" step="any" class="table-input table-input-num" value="${item.actual}" ${disAttr} onchange="updateKpiField('${member.id}', ${idx}, 'actual', this.value)" />`;

      return `
        <tr>
          <td>${nameCell}</td>
          <td>${unitCell}</td>
          <td><input type="number" step="any" class="table-input table-input-num" value="${item.target}" ${disAttr} onchange="updateKpiField('${member.id}', ${idx}, 'target', this.value)" /></td>
          <td>${actualCell}</td>
          <td><input type="number" step="1" class="table-input table-input-num" value="${item.weight}" ${disAttr} onchange="updateKpiField('${member.id}', ${idx}, 'weight', this.value)" /></td>
          <td><strong>${res.completion}%</strong></td>
          <td><strong class="highlight-val">${res.weightedScore}%</strong></td>
        </tr>
      `;
    }).join("");

    const workLogCardHtml = renderMemberWorkLogCard(member, mData, editable, disAttr);

    return `
      <section id="tab-${member.id}" class="tab-panel ${activeTab === member.id ? "active" : ""}">
        <div class="member-banner">
          <div>
            <span class="role-pill">${escapeHtml(member.role)}</span>
            <span class="account-chip">${escapeHtml(member.email)}</span>
            <h2>${escapeHtml(member.name)}</h2>
            <p>${escapeHtml(member.description)}</p>
          </div>
          <div class="banner-right">
            <div class="score-box">
              <span class="score-label">Tổng điểm KPI</span>
              <strong class="score-value">${totalScore}%</strong>
              <span class="score-rank">${rank.label}</span>
            </div>
            ${(!member.builtIn && isAdminAccount())
              ? `<button type="button" class="btn-remove-member" onclick="deleteMember('${member.id}')">Xóa nhân sự</button>`
              : ""}
          </div>
        </div>

        ${!editable ? `<div class="readonly-notice">Chế độ chỉ xem: Bạn đang đăng nhập bằng tài khoản khác. Chuyển sang tài khoản <strong>${escapeHtml(member.name)}</strong> hoặc <strong>Quản lý Team</strong> để chỉnh sửa bảng này.</div>` : ""}

        <div class="card">
          <div class="card-header">
            <div>
              <h3>Bảng Chấm Điểm KPI Có Trọng Số</h3>
              <p class="subtitle">Khi thêm/xóa đầu mục hoặc đổi tỷ trọng, hệ thống tự động in đậm và chia lại tỷ trọng về đúng 100%</p>
            </div>
            <div class="kpi-header-actions">
              <div class="weight-indicator">Tổng trọng số: <strong style="color:${weightSum === 100 ? "var(--success)" : "var(--danger)"}">${weightSum}%</strong></div>
              <button type="button" class="btn btn-primary btn-sm" ${disAttr} onclick="addWeeklyKpi('${member.id}')">+ Thêm đầu mục KPI</button>
            </div>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Hạng mục KPI</th>
                  <th>Đơn vị</th>
                  <th>Mục tiêu</th>
                  <th>Thực tế</th>
                  <th>Trọng số (%)</th>
                  <th>Hoàn thành</th>
                  <th>Điểm quy đổi</th>
                </tr>
              </thead>
              <tbody>${kpiRowsHtml}</tbody>
            </table>
          </div>
        </div>

        ${workLogCardHtml}
      </section>
    `;
  }).join("");
}

function renderMemberWorkLogCard(member, mData, editable, disAttr) {
  if (member.template === "content") {
    const rows = (mData.posts || []).map((p, idx) => `
      <tr>
        <td><input type="text" class="table-input" value="${escapeHtml(p.title)}" ${disAttr} onchange="updateLogItem('${member.id}', 'posts', ${idx}, 'title', this.value)" /></td>
        <td>
          <select class="table-input" ${disAttr} onchange="updateLogItem('${member.id}', 'posts', ${idx}, 'channel', this.value)">
            ${["Facebook", "TikTok", "Zalo OA", "Website"].map(ch => `<option value="${ch}" ${p.channel === ch ? "selected" : ""}>${ch}</option>`).join("")}
          </select>
        </td>
        <td><input type="date" class="table-input" value="${p.date}" ${disAttr} onchange="updateLogItem('${member.id}', 'posts', ${idx}, 'date', this.value)" /></td>
        <td><input type="number" class="table-input table-input-num" value="${p.views}" ${disAttr} onchange="updateLogItem('${member.id}', 'posts', ${idx}, 'views', this.value)" /></td>
        <td><strong class="highlight-val">${formatNum(Math.round((Number(p.views) || 0) * 1.5))}</strong></td>
        <td>
          <select class="table-input" ${disAttr} onchange="updateLogItem('${member.id}', 'posts', ${idx}, 'status', this.value)">
            <option value="Đã đăng" ${p.status === "Đã đăng" ? "selected" : ""}>Đã đăng</option>
            <option value="Đang duyệt" ${p.status === "Đang duyệt" ? "selected" : ""}>Đang duyệt</option>
          </select>
        </td>
        <td>${editable ? `<button class="btn-icon-del" title="Xóa dòng" onclick="deleteLogItem('${member.id}', 'posts', ${idx})">✕</button>` : "—"}</td>
      </tr>
    `).join("");

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h3>Nhật Ký Bài Đăng Tuần</h3>
            <p class="subtitle">Hệ thống tự động cộng số bài "Đã đăng" và nhân hệ số × 1.5 cho tổng Views</p>
          </div>
          <button class="btn btn-primary" ${disAttr} onclick="addLogItem('${member.id}', 'posts')">+ Thêm bài đăng</button>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tiêu đề bài đăng</th>
                <th>Kênh</th>
                <th>Ngày đăng</th>
                <th>Lượt Views</th>
                <th>Điểm Views (× 1.5)</th>
                <th>Trạng thái</th>
                <th>Xóa</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (member.template === "video") {
    const rows = (mData.clips || []).map((c, idx) => `
      <tr>
        <td><input type="text" class="table-input" value="${escapeHtml(c.title)}" ${disAttr} onchange="updateLogItem('${member.id}', 'clips', ${idx}, 'title', this.value)" /></td>
        <td>
          <select class="table-input" ${disAttr} onchange="updateLogItem('${member.id}', 'clips', ${idx}, 'platform', this.value)">
            ${["TikTok", "Reels", "Shorts", "YouTube"].map(pl => `<option value="${pl}" ${c.platform === pl ? "selected" : ""}>${pl}</option>`).join("")}
          </select>
        </td>
        <td><input type="text" class="table-input" style="max-width:85px" value="${escapeHtml(c.duration)}" ${disAttr} onchange="updateLogItem('${member.id}', 'clips', ${idx}, 'duration', this.value)" /></td>
        <td>
          <select class="table-input" ${disAttr} onchange="updateLogItem('${member.id}', 'clips', ${idx}, 'status', this.value)">
            <option value="Hoàn thiện" ${c.status === "Hoàn thiện" ? "selected" : ""}>Hoàn thiện</option>
            <option value="Đang sửa" ${c.status === "Đang sửa" ? "selected" : ""}>Đang sửa</option>
            <option value="Đang edit" ${c.status === "Đang edit" ? "selected" : ""}>Đang edit</option>
          </select>
        </td>
        <td><input type="number" class="table-input table-input-num" value="${c.views}" ${disAttr} onchange="updateLogItem('${member.id}', 'clips', ${idx}, 'views', this.value)" /></td>
        <td><strong class="highlight-val">${formatNum(Math.round((Number(c.views) || 0) * 1.5))}</strong></td>
        <td>${editable ? `<button class="btn-icon-del" title="Xóa dòng" onclick="deleteLogItem('${member.id}', 'clips', ${idx})">✕</button>` : "—"}</td>
      </tr>
    `).join("");

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h3>Theo Dõi Clip-by-Clip</h3>
            <p class="subtitle">Chỉ các clip ở trạng thái "Hoàn thiện" mới được cộng vào KPI số lượng video hoàn thiện</p>
          </div>
          <button class="btn btn-primary" ${disAttr} onclick="addLogItem('${member.id}', 'clips')">+ Thêm clip</button>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tên Clip / Chủ đề</th>
                <th>Nền tảng</th>
                <th>Thời lượng</th>
                <th>Trạng thái</th>
                <th>Views thực tế</th>
                <th>Điểm Views (× 1.5)</th>
                <th>Xóa</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (member.template === "ads") {
    const rows = (mData.campaigns || []).map((c, idx) => {
      const cpl = c.leads > 0 ? Math.round(c.spend / c.leads) : 0;
      return `
        <tr>
          <td><input type="text" class="table-input" value="${escapeHtml(c.name)}" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'name', this.value)" /></td>
          <td>
            <select class="table-input" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'channel', this.value)">
              ${["Facebook Ads", "TikTok Ads", "Google Ads", "Zalo Ads"].map(ch => `<option value="${ch}" ${c.channel === ch ? "selected" : ""}>${ch}</option>`).join("")}
            </select>
          </td>
          <td><input type="number" class="table-input table-input-num" value="${c.spend}" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'spend', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num" value="${c.revenue}" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'revenue', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num" value="${c.mess}" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'mess', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num" value="${c.leads}" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'leads', this.value)" /></td>
          <td><strong class="highlight-val">${formatNum(cpl)}</strong></td>
          <td><input type="number" step="0.1" class="table-input table-input-num" value="${c.ctr}" ${disAttr} onchange="updateLogItem('${member.id}', 'campaigns', ${idx}, 'ctr', this.value)" /></td>
          <td>${editable ? `<button class="btn-icon-del" title="Xóa dòng" onclick="deleteLogItem('${member.id}', 'campaigns', ${idx})">✕</button>` : "—"}</td>
        </tr>
      `;
    }).join("");

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h3>Bảng Theo Dõi Chiến Dịch Ads</h3>
            <p class="subtitle">Nhập Ngân sách, Doanh thu ước tính, Mess, Leads và CTR để tự động tính CPL & ROAS</p>
          </div>
          <button class="btn btn-primary" ${disAttr} onclick="addLogItem('${member.id}', 'campaigns')">+ Thêm chiến dịch</button>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tên chiến dịch</th>
                <th>Kênh Ads</th>
                <th>Chi phí (VNĐ)</th>
                <th>Doanh thu (VNĐ)</th>
                <th>Mess</th>
                <th>Leads</th>
                <th>CPL (VNĐ)</th>
                <th>CTR (%)</th>
                <th>Xóa</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  // Nhật ký công việc tổng hợp
  const rows = (mData.tasks || []).map((t, idx) => `
    <tr>
      <td><input type="text" class="table-input" value="${escapeHtml(t.title)}" ${disAttr} onchange="updateLogItem('${member.id}', 'tasks', ${idx}, 'title', this.value)" /></td>
      <td><input type="text" class="table-input" value="${escapeHtml(t.channel)}" ${disAttr} onchange="updateLogItem('${member.id}', 'tasks', ${idx}, 'channel', this.value)" /></td>
      <td><input type="date" class="table-input" value="${t.date}" ${disAttr} onchange="updateLogItem('${member.id}', 'tasks', ${idx}, 'date', this.value)" /></td>
      <td>
        <select class="table-input" ${disAttr} onchange="updateLogItem('${member.id}', 'tasks', ${idx}, 'status', this.value)">
          <option value="Hoàn thành" ${t.status === "Hoàn thành" ? "selected" : ""}>Hoàn thành</option>
          <option value="Đang thực hiện" ${t.status === "Đang thực hiện" ? "selected" : ""}>Đang thực hiện</option>
        </select>
      </td>
      <td>${editable ? `<button class="btn-icon-del" title="Xóa dòng" onclick="deleteLogItem('${member.id}', 'tasks', ${idx})">✕</button>` : "—"}</td>
    </tr>
  `).join("");

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h3>Nhật Ký Đầu Việc Tuần</h3>
          <p class="subtitle">Các đầu việc ở trạng thái "Hoàn thành" tự động cộng vào KPI tiến độ tuần</p>
        </div>
        <button class="btn btn-primary" ${disAttr} onclick="addLogItem('${member.id}', 'tasks')">+ Thêm đầu việc</button>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Tên đầu mục công việc</th>
              <th>Kênh / Bộ phận</th>
              <th>Ngày thực hiện</th>
              <th>Trạng thái</th>
              <th>Xóa</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  `;
}

/* Handlers thêm/xóa đầu mục KPI tuần & tự chia lại tỷ trọng 100% */
window.addWeeklyKpi = function(memberId) {
  if (!canEditMember(memberId)) return;
  const kpis = appState.weeks[currentWeek][memberId].kpis;
  const n = kpis.length;
  const newItemDefaultWeight = Math.max(5, Math.round(100 / (n + 1)));

  kpis.push({
    id: `weekly_${Date.now()}`,
    name: "Đầu mục công việc tuần mới",
    unit: "việc",
    target: 1,
    actual: 0,
    weight: newItemDefaultWeight,
    auto: false,
    custom: true,
    mode: "higher"
  });

  // Tự động chia lại phần trăm tỷ trọng toàn bộ danh sách về đúng 100%
  const balanced = distributeWeightsTo100(kpis.map(k => k.weight));
  kpis.forEach((k, i) => { k.weight = balanced[i]; });

  pendingFocusKpiId = `kpi-name-${memberId}-${kpis.length - 1}`;
  renderAll();
  showToast("Đã thêm đầu mục KPI in đậm & tự động chia lại tỷ trọng 100%");
};

window.deleteWeeklyKpi = function(memberId, idx) {
  if (!canEditMember(memberId)) return;
  const kpis = appState.weeks[currentWeek][memberId].kpis;
  if (kpis.length <= 1) {
    showToast("Cần giữ lại ít nhất 1 hạng mục KPI");
    return;
  }
  kpis.splice(idx, 1);

  // Tự động chia lại phần trăm tỷ trọng các hạng mục còn lại về đúng 100%
  const balanced = distributeWeightsTo100(kpis.map(k => k.weight));
  kpis.forEach((k, i) => { k.weight = balanced[i]; });

  renderAll();
  showToast("Đã xóa đầu mục & tự động cân bằng lại tỷ trọng 100%");
};

window.updateKpiText = function(memberId, idx, field, value) {
  if (!canEditMember(memberId)) return;
  appState.weeks[currentWeek][memberId].kpis[idx][field] = value;
  saveState(true);
};

window.updateKpiField = function(memberId, idx, field, value) {
  if (!canEditMember(memberId)) return;
  const kpis = appState.weeks[currentWeek][memberId].kpis;
  if (field === "weight") {
    rebalanceWithFixedIndex(kpis, idx, Number(value) || 0);
  } else {
    kpis[idx][field] = Number(value) || 0;
  }
  renderAll();
};

/* Handlers cập nhật nhật ký công việc */
window.addLogItem = function(memberId, listKey) {
  if (!canEditMember(memberId)) return;
  const list = appState.weeks[currentWeek][memberId][listKey];
  if (!Array.isArray(list)) return;

  if (listKey === "posts") {
    list.push({ title: "Bài đăng mới", channel: "Facebook", date: "2026-12-07", views: 0, status: "Đã đăng" });
  } else if (listKey === "clips") {
    list.push({ title: "Clip edit mới", platform: "TikTok", duration: "0:45", status: "Hoàn thiện", views: 0 });
  } else if (listKey === "campaigns") {
    list.push({ name: "Chiến dịch Ads mới", channel: "Facebook Ads", spend: 0, revenue: 0, mess: 0, leads: 0, ctr: 0 });
  } else if (listKey === "tasks") {
    list.push({ title: "Đầu việc mới", channel: "Marketing", date: "2026-12-07", status: "Hoàn thành" });
  }
  renderAll();
};

window.updateLogItem = function(memberId, listKey, idx, field, value) {
  if (!canEditMember(memberId)) return;
  const numFields = ["views", "spend", "revenue", "mess", "leads", "ctr"];
  appState.weeks[currentWeek][memberId][listKey][idx][field] = numFields.includes(field)
    ? (Number(value) || 0)
    : value;
  renderAll();
};

window.deleteLogItem = function(memberId, listKey, idx) {
  if (!canEditMember(memberId)) return;
  appState.weeks[currentWeek][memberId][listKey].splice(idx, 1);
  renderAll();
  showToast("Đã xóa dòng nhật ký");
};

/* Handlers quản lý thành viên & đa tài khoản */
window.deleteMember = function(memberId) {
  if (!isAdminAccount()) return;
  const target = appState.members.find(m => m.id === memberId);
  if (!target || target.builtIn) return;
  if (!confirm(`Xóa thành viên "${target.name}" khỏi hệ thống?`)) return;

  appState.members = appState.members.filter(m => m.id !== memberId);
  Object.keys(WEEK_LABELS).forEach(wk => {
    delete appState.weeks[wk][memberId];
  });
  if (activeTab === memberId) activeTab = "overview";
  renderAll();
  showToast(`Đã xóa thành viên ${target.name}`);
};

window.switchTab = function(tabName) {
  activeTab = tabName;
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${tabName}`));
};

window.openModal = function(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.add("open");
};

window.closeModal = function(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove("open");
};

/* Gộp dữ liệu từ gói JSON đồng bộ của thành viên/tài khoản khác */
function mergeRemoteState(remote) {
  if (!remote || !Array.isArray(remote.members) || !remote.weeks) {
    throw new Error("Định dạng dữ liệu đồng bộ không hợp lệ");
  }

  // 1. Gộp danh sách thành viên
  remote.members.forEach(rMember => {
    const existingIdx = appState.members.findIndex(m => m.id === rMember.id);
    if (existingIdx === -1) {
      appState.members.push(deepClone(rMember));
    } else {
      appState.members[existingIdx] = { ...appState.members[existingIdx], ...deepClone(rMember) };
    }
  });

  // 2. Gộp dữ liệu từng tuần theo từng thành viên
  Object.keys(WEEK_LABELS).forEach(wk => {
    if (!appState.weeks[wk]) appState.weeks[wk] = {};
    const remoteWeek = remote.weeks[wk] || {};

    appState.members.forEach(member => {
      if (remoteWeek[member.id]) {
        // Nếu người dùng hiện tại đang đăng nhập là 1 thành viên cụ thể, ưu tiên giữ dữ liệu của họ nếu không có thay đổi từ remote, hoặc gộp thông minh
        if (!appState.weeks[wk][member.id]) {
          appState.weeks[wk][member.id] = deepClone(remoteWeek[member.id]);
        } else if (activeAccount === "admin" || member.id !== activeAccount) {
          appState.weeks[wk][member.id] = deepClone(remoteWeek[member.id]);
        }
      } else if (!appState.weeks[wk][member.id]) {
        appState.weeks[wk][member.id] = createMemberWeekData(member.template, 0);
      }
    });
  });

  renderAll(true);
}

/* Xuất báo cáo CSV chuẩn UTF-8 BOM cho Excel */
function exportCSV() {
  const weekObj = appState.weeks[currentWeek];
  syncWeekMetrics(weekObj);

  const rows = [
    ["VOIDO COFFEE ROASTER — BÁO CÁO KPI MARKETING", WEEK_LABELS[currentWeek]],
    [],
    ["Nhân sự", "Vị trí", "Tài khoản", "Hạng mục KPI", "Đơn vị", "Mục tiêu", "Thực tế", "Trọng số (%)", "Hoàn thành (%)", "Điểm quy đổi (%)"]
  ];

  appState.members.forEach(m => {
    const mData = weekObj[m.id];
    mData.kpis.forEach(item => {
      const res = calcKpiItem(item);
      rows.push([
        m.name,
        m.role,
        m.email,
        item.name,
        item.unit,
        item.target,
        item.actual,
        item.weight,
        res.completion,
        res.weightedScore
      ]);
    });
    rows.push([m.name, m.role, m.email, "TỔNG ĐIỂM KPI", "%", 100, "", 100, "", calcMemberScore(mData.kpis)]);
    rows.push([]);
  });

  const csvContent = "﻿" + rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("
");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `VOIDO_KPI_Marketing_${currentWeek}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Đã xuất file CSV thành công!");
}

/* Khởi tạo sự kiện */
document.addEventListener("DOMContentLoaded", () => {
  const savedLogo = localStorage.getItem(LOGO_STORAGE_KEY);
  if (savedLogo) {
    document.getElementById("brandLogo").src = savedLogo;
  }

  document.getElementById("logoUpload").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      document.getElementById("brandLogo").src = ev.target.result;
      try {
        localStorage.setItem(LOGO_STORAGE_KEY, ev.target.result);
      } catch (_) {}
      showToast("Đã cập nhật logo thương hiệu!");
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("accountSelector").addEventListener("change", (e) => {
    activeAccount = e.target.value;
    localStorage.setItem(ACCOUNT_STORAGE_KEY, activeAccount);
    renderAll(false);
    const label = activeAccount === "admin"
      ? "Quản lý Team"
      : (appState.members.find(m => m.id === activeAccount) || {}).name;
    showToast(`Đã chuyển sang tài khoản: ${label}`);
  });

  document.getElementById("weekSelector").addEventListener("change", (e) => {
    currentWeek = e.target.value;
    renderAll(false);
    showToast(`Đang xem ${WEEK_LABELS[currentWeek]}`);
  });

  document.getElementById("btnOpenAddMember").addEventListener("click", () => {
    if (!isAdminAccount()) {
      showToast("Chỉ tài khoản Quản lý mới có quyền thêm thành viên");
      return;
    }
    document.getElementById("formAddMember").reset();
    openModal("modalAddMember");
  });

  document.getElementById("formAddMember").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("memberNameInput").value.trim();
    const role = document.getElementById("memberRoleInput").value.trim();
    const email = document.getElementById("memberEmailInput").value.trim();
    const permission = document.getElementById("memberPermInput").value;
    const template = document.getElementById("memberTemplateInput").value;
    if (!name || !role || !email) return;

    const newId = `member_${Date.now()}`;
    const shortRole = role.split("/")[0].trim().slice(0, 18);
    const descMap = {
      content: "Trọng tâm: Số lượng bài đăng tuần, tổng Views quy đổi (× 1.5), ER%, kịch bản và tiến độ xuất bản.",
      video: "Trọng tâm: Số lượng video edit hoàn thiện, điểm Views từng clip (× 1.5), đúng deadline và tỷ lệ duyệt nhanh.",
      ads: "Trọng tâm: Lượng Mess, Leads B2B, tối ưu CPL (thấp hơn mục tiêu là tốt), ROAS và CTR trung bình.",
      general: "Trọng tâm: Hoàn thành các đầu mục công việc Marketing hàng tuần đúng tiến độ và đạt chất lượng."
    };

    appState.members.push({
      id: newId,
      name,
      shortRole,
      role,
      email,
      permission,
      template,
      description: descMap[template] || descMap.general,
      builtIn: false
    });

    Object.keys(WEEK_LABELS).forEach(wk => {
      appState.weeks[wk][newId] = createMemberWeekData(template, 0);
    });

    closeModal("modalAddMember");
    activeTab = newId;
    renderAll(true);
    showToast(`Đã thêm thành viên ${name} vào team!`);
  });

  document.getElementById("btnOpenSync").addEventListener("click", () => {
    document.getElementById("syncImportText").value = "";
    openModal("modalSync");
  });

  document.getElementById("btnCopySyncCode").addEventListener("click", async () => {
    const payload = JSON.stringify(appState);
    try {
      await navigator.clipboard.writeText(payload);
      showToast("Đã sao chép mã đồng bộ JSON vào clipboard!");
    } catch (_) {
      document.getElementById("syncImportText").value = payload;
      document.getElementById("syncImportText").select();
      showToast("Đã hiển thị mã JSON trong ô bên dưới để bạn sao chép");
    }
  });

  document.getElementById("btnDownloadSyncFile").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VOIDO_KPI_Sync_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải xuống file đồng bộ .json!");
  });

  document.getElementById("syncFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      document.getElementById("syncImportText").value = ev.target.result;
      showToast("Đã nạp nội dung file JSON, nhấn 'Gộp dữ liệu vào bảng'");
    };
    reader.readAsText(file);
  });

  document.getElementById("btnMergeSyncData").addEventListener("click", () => {
    const raw = document.getElementById("syncImportText").value.trim();
    if (!raw) {
      showToast("Vui lòng dán mã JSON hoặc chọn file đồng bộ trước");
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      mergeRemoteState(parsed);
      closeModal("modalSync");
      showToast("Đã gộp dữ liệu từ tài khoản khác thành công!");
    } catch (err) {
      showToast("Lỗi: Mã JSON đồng bộ không hợp lệ");
    }
  });

  document.getElementById("btnExportCSV").addEventListener("click", exportCSV);

  document.getElementById("btnResetWeek").addEventListener("click", () => {
    if (!confirm(`Khôi phục dữ liệu mẫu mặc định cho ${WEEK_LABELS[currentWeek]}?`)) return;
    const weekIdx = Object.keys(WEEK_LABELS).indexOf(currentWeek);
    const offset = weekIdx === 3 ? 0 : Math.max(0, weekIdx);
    appState.members.forEach(m => {
      appState.weeks[currentWeek][m.id] = createMemberWeekData(m.template, offset);
    });
    renderAll(true);
    showToast("Đã khôi phục dữ liệu mẫu cho tuần này");
  });

  renderAll(true);
});
