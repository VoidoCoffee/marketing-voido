/* VOIDO COFFEE ROASTER — Marketing KPI Tracker Logic */

const STORAGE_KEY = "voido_kpi_tracker_v1_weekly";
let pendingFocusKpiId = null;
const LOGO_STORAGE_KEY = "voido_custom_logo_v2";

let appData = loadData();
let currentWeek = "w1";
let kpiBarChart = null;
let viewsDoughnutChart = null;

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.warn("Không thể đọc localStorage:", e);
  }
  return deepClone(DEFAULT_DATA);
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
  } catch (e) {
    console.warn("Không thể lưu localStorage:", e);
  }
}

function formatNum(n) {
  if (isNaN(n) || n === null) return "0";
  return Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

function getRank(score) {
  if (score >= 100) return { label: "Xuất sắc", cls: "rank-excellent" };
  if (score >= 85) return { label: "Tốt", cls: "rank-good" };
  if (score >= 70) return { label: "Đạt", cls: "rank-pass" };
  return { label: "Cần cải thiện", cls: "rank-low" };
}

/* Đồng bộ số liệu từ Nhật ký / Clip / Ads sang Bảng KPI */
function syncWeekMetrics(weekObj) {
  // 1. Hồng Hạnh
  const publishedPosts = weekObj.hanh.posts.filter(p => p.status === "Đã đăng");
  const totalPostViews = weekObj.hanh.posts.reduce((sum, p) => sum + (Number(p.views) || 0), 0);
  weekObj.hanh.kpis.forEach(k => {
    if (k.id === "posts") k.actual = publishedPosts.length;
    if (k.id === "views15") k.actual = Math.round(totalPostViews * 1.5);
  });

  // 2. Hồng Anh
  const completedClips = weekObj.anh.clips.filter(c => c.status === "Hoàn thiện");
  const totalClipViews = weekObj.anh.clips.reduce((sum, c) => sum + (Number(c.views) || 0), 0);
  weekObj.anh.kpis.forEach(k => {
    if (k.id === "completed") k.actual = completedClips.length;
    if (k.id === "clipViews15") k.actual = Math.round(totalClipViews * 1.5);
  });

  // 3. Thùy Hương
  const camps = weekObj.huong.campaigns;
  const totalMess = camps.reduce((s, c) => s + (Number(c.mess) || 0), 0);
  const totalLeads = camps.reduce((s, c) => s + (Number(c.leads) || 0), 0);
  const totalSpend = camps.reduce((s, c) => s + (Number(c.spend) || 0), 0);
  const totalRevenue = camps.reduce((s, c) => s + (Number(c.revenue) || 0), 0);
  const avgCtr = camps.length
    ? camps.reduce((s, c) => s + (Number(c.ctr) || 0), 0) / camps.length
    : 0;

  weekObj.huong.kpis.forEach(k => {
    if (k.id === "mess") k.actual = totalMess;
    if (k.id === "leads") k.actual = totalLeads;
    if (k.id === "cpl") k.actual = totalLeads > 0 ? Math.round(totalSpend / totalLeads) : 0;
    if (k.id === "roas") k.actual = totalSpend > 0 ? +(totalRevenue / totalSpend).toFixed(2) : 0;
    if (k.id === "ctr") k.actual = +avgCtr.toFixed(2);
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

/* Render tổng thể */
function renderAll() {
  const weekObj = appData[currentWeek];
  syncWeekMetrics(weekObj);
  saveData();

  renderOverview(weekObj);
  renderHanh(weekObj);
  renderAnh(weekObj);
  renderHuong(weekObj);

  if (pendingFocusKpiId) {
    const el = document.getElementById(pendingFocusKpiId);
    if (el) {
      el.focus();
      el.select();
    }
    pendingFocusKpiId = null;
  }
}

function renderOverview(weekObj) {
  document.getElementById("currentWeekBadge").textContent = WEEK_LABELS[currentWeek];

  const hanhScore = calcMemberScore(weekObj.hanh.kpis);
  const anhScore = calcMemberScore(weekObj.anh.kpis);
  const huongScore = calcMemberScore(weekObj.huong.kpis);
  const teamAvg = +((hanhScore + anhScore + huongScore) / 3).toFixed(1);

  const hanhViews15 = weekObj.hanh.kpis.find(k => k.id === "views15").actual;
  const anhViews15 = weekObj.anh.kpis.find(k => k.id === "clipViews15").actual;
  const totalViews15 = hanhViews15 + anhViews15;

  const mess = weekObj.huong.kpis.find(k => k.id === "mess").actual;
  const leads = weekObj.huong.kpis.find(k => k.id === "leads").actual;

  const postsDone = weekObj.hanh.kpis.find(k => k.id === "posts").actual;
  const clipsDone = weekObj.anh.kpis.find(k => k.id === "completed").actual;

  const cardsHtml = `
    <div class="summary-card">
      <div class="label">KPI Trung Bình Team</div>
      <div class="value">${teamAvg}%</div>
      <div class="meta">Xếp loại: ${getRank(teamAvg).label}</div>
    </div>
    <div class="summary-card">
      <div class="label">Tổng Điểm Views (× 1.5)</div>
      <div class="value">${formatNum(totalViews15)}</div>
      <div class="meta">Content: ${formatNum(hanhViews15)} • Video: ${formatNum(anhViews15)}</div>
    </div>
    <div class="summary-card">
      <div class="label">Hiệu Quả Ads (Mess / Leads)</div>
      <div class="value">${formatNum(mess)} / ${formatNum(leads)}</div>
      <div class="meta">CPL: ${formatNum(weekObj.huong.kpis.find(k => k.id === "cpl").actual)} VNĐ</div>
    </div>
    <div class="summary-card">
      <div class="label">Sản Phẩm Hoàn Thiện</div>
      <div class="value">${postsDone + clipsDone}</div>
      <div class="meta">${postsDone} bài đăng • ${clipsDone} video hoàn thiện</div>
    </div>
  `;
  document.getElementById("overviewCards").innerHTML = cardsHtml;

  const members = [
    {
      tab: "hanh",
      name: "Hồng Hạnh",
      role: "Content Marketing",
      focus: `${postsDone} bài đăng • ${formatNum(hanhViews15)} điểm Views (×1.5)`,
      score: hanhScore
    },
    {
      tab: "anh",
      name: "Hồng Anh",
      role: "CTV Edit Video",
      focus: `${clipsDone} video hoàn thiện • ${formatNum(anhViews15)} điểm Views (×1.5)`,
      score: anhScore
    },
    {
      tab: "huong",
      name: "Thùy Hương",
      role: "Performance Ads",
      focus: `${mess} Mess • ${leads} Leads • ROAS ${weekObj.huong.kpis.find(k => k.id === "roas").actual}x`,
      score: huongScore
    }
  ].sort((a, b) => b.score - a.score);

  document.getElementById("leaderboardBody").innerHTML = members.map(m => {
    const rank = getRank(m.score);
    const barWidth = Math.min(m.score, 100);
    return `
      <tr>
        <td><strong>${m.name}</strong></td>
        <td>${m.role}</td>
        <td>${m.focus}</td>
        <td>
          <div class="progress-wrap">
            <div class="progress-fill" style="width:${barWidth}%"></div>
          </div>
        </td>
        <td><strong class="highlight-val">${m.score}%</strong></td>
        <td><span class="rank-pill ${rank.cls}">${rank.label}</span></td>
        <td><button class="btn btn-outline btn-sm" onclick="switchTab('${m.tab}')">Mở bảng</button></td>
      </tr>
    `;
  }).join("");

  renderCharts(hanhScore, anhScore, huongScore, hanhViews15, anhViews15);
}

function renderCharts(hanhScore, anhScore, huongScore, hanhViews15, anhViews15) {
  const ctxBar = document.getElementById("kpiBarChart").getContext("2d");
  if (kpiBarChart) kpiBarChart.destroy();
  kpiBarChart = new Chart(ctxBar, {
    type: "bar",
    data: {
      labels: ["Hồng Hạnh (Content)", "Hồng Anh (Video)", "Thùy Hương (Ads)"],
      datasets: [{
        label: "% Hoàn thành KPI",
        data: [hanhScore, anhScore, huongScore],
        backgroundColor: ["#A30000", "#C93B3B", "#5C1111"],
        borderRadius: 8,
        maxBarThickness: 56
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, max: Math.max(120, Math.ceil(Math.max(hanhScore, anhScore, huongScore) / 10) * 10) }
      }
    }
  });

  const ctxDoughnut = document.getElementById("viewsDoughnutChart").getContext("2d");
  if (viewsDoughnutChart) viewsDoughnutChart.destroy();
  viewsDoughnutChart = new Chart(ctxDoughnut, {
    type: "doughnut",
    data: {
      labels: ["Hồng Hạnh (Content ×1.5)", "Hồng Anh (Video ×1.5)"],
      datasets: [{
        data: [hanhViews15, anhViews15],
        backgroundColor: ["#A30000", "#E2A6A6"],
        borderWidth: 2,
        borderColor: "#FFFFFF"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "bottom" }
      }
    }
  });
}

function renderKpiRows(memberKey, kpis, tbodyId, scoreId, rankId, weightSumId) {
  const totalScore = calcMemberScore(kpis);
  const rank = getRank(totalScore);
  const weightSum = kpis.reduce((s, k) => s + (Number(k.weight) || 0), 0);

  document.getElementById(scoreId).textContent = `${totalScore}%`;
  const rankEl = document.getElementById(rankId);
  rankEl.textContent = rank.label;
  const wEl = document.getElementById(weightSumId);
  wEl.textContent = `${weightSum}%`;
  wEl.style.color = weightSum === 100 ? "var(--success)" : "var(--danger)";

  document.getElementById(tbodyId).innerHTML = kpis.map((item, idx) => {
    const res = calcKpiItem(item);
    const nameCell = item.custom
      ? `<div class="custom-kpi-name-wrap">
          <input id="kpi-name-${memberKey}-${idx}" type="text" class="table-input" value="${escapeHtml(item.name)}" placeholder="Tên đầu mục công việc tuần..." onchange="updateKpiText('${memberKey}', ${idx}, 'name', this.value)" />
          <button type="button" class="btn-icon-del" title="Xóa đầu mục tuần" onclick="deleteWeeklyKpi('${memberKey}', ${idx})">✕</button>
        </div>`
      : `<strong>${item.name}</strong>${item.mode === "lower" ? ' <span class="auto-tag">Thấp hơn là tốt</span>' : ""}`;

    const unitCell = item.custom
      ? `<input type="text" class="table-input" style="max-width:85px" value="${escapeHtml(item.unit)}" onchange="updateKpiText('${memberKey}', ${idx}, 'unit', this.value)" />`
      : item.unit;

    const actualCell = item.auto
      ? `<strong class="highlight-val">${formatNum(item.actual)}</strong><span class="auto-tag">Tự động</span>`
      : `<input type="number" step="any" class="table-input table-input-num" value="${item.actual}" onchange="updateKpiField('${memberKey}', ${idx}, 'actual', this.value)" />`;

    return `
      <tr>
        <td>${nameCell}</td>
        <td>${unitCell}</td>
        <td><input type="number" step="any" class="table-input table-input-num" value="${item.target}" onchange="updateKpiField('${memberKey}', ${idx}, 'target', this.value)" /></td>
        <td>${actualCell}</td>
        <td><input type="number" step="1" class="table-input table-input-num" value="${item.weight}" onchange="updateKpiField('${memberKey}', ${idx}, 'weight', this.value)" /></td>
        <td><strong>${res.completion}%</strong></td>
        <td><strong class="highlight-val">${res.weightedScore}%</strong></td>
      </tr>
    `;
  }).join("");
}

function renderHanh(weekObj) {
  renderKpiRows("hanh", weekObj.hanh.kpis, "hanhKpiBody", "hanhTotalScore", "hanhRankBadge", "hanhWeightSum");

  document.getElementById("hanhPostsBody").innerHTML = weekObj.hanh.posts.map((p, idx) => `
    <tr>
      <td><input type="text" class="table-input" value="${escapeHtml(p.title)}" onchange="updatePost(${idx}, 'title', this.value)" /></td>
      <td>
        <select class="table-input" onchange="updatePost(${idx}, 'channel', this.value)">
          ${["Facebook", "TikTok", "Zalo OA", "Website"].map(ch => `<option value="${ch}" ${p.channel === ch ? "selected" : ""}>${ch}</option>`).join("")}
        </select>
      </td>
      <td><input type="date" class="table-input" value="${p.date}" onchange="updatePost(${idx}, 'date', this.value)" /></td>
      <td><input type="number" class="table-input table-input-num" value="${p.views}" onchange="updatePost(${idx}, 'views', this.value)" /></td>
      <td><strong class="highlight-val">${formatNum(Math.round((Number(p.views) || 0) * 1.5))}</strong></td>
      <td>
        <select class="table-input" onchange="updatePost(${idx}, 'status', this.value)">
          <option value="Đã đăng" ${p.status === "Đã đăng" ? "selected" : ""}>Đã đăng</option>
          <option value="Đang duyệt" ${p.status === "Đang duyệt" ? "selected" : ""}>Đang duyệt</option>
        </select>
      </td>
      <td><button class="btn-icon-del" title="Xóa dòng" onclick="deletePost(${idx})">✕</button></td>
    </tr>
  `).join("");
}

function renderAnh(weekObj) {
  renderKpiRows("anh", weekObj.anh.kpis, "anhKpiBody", "anhTotalScore", "anhRankBadge", "anhWeightSum");

  document.getElementById("anhClipsBody").innerHTML = weekObj.anh.clips.map((c, idx) => `
    <tr>
      <td><input type="text" class="table-input" value="${escapeHtml(c.title)}" onchange="updateClip(${idx}, 'title', this.value)" /></td>
      <td>
        <select class="table-input" onchange="updateClip(${idx}, 'platform', this.value)">
          ${["TikTok", "Reels", "Shorts", "YouTube"].map(pl => `<option value="${pl}" ${c.platform === pl ? "selected" : ""}>${pl}</option>`).join("")}
        </select>
      </td>
      <td><input type="text" class="table-input" style="max-width:85px" value="${escapeHtml(c.duration)}" onchange="updateClip(${idx}, 'duration', this.value)" /></td>
      <td>
        <select class="table-input" onchange="updateClip(${idx}, 'status', this.value)">
          <option value="Hoàn thiện" ${c.status === "Hoàn thiện" ? "selected" : ""}>Hoàn thiện</option>
          <option value="Đang sửa" ${c.status === "Đang sửa" ? "selected" : ""}>Đang sửa</option>
          <option value="Đang edit" ${c.status === "Đang edit" ? "selected" : ""}>Đang edit</option>
        </select>
      </td>
      <td><input type="number" class="table-input table-input-num" value="${c.views}" onchange="updateClip(${idx}, 'views', this.value)" /></td>
      <td><strong class="highlight-val">${formatNum(Math.round((Number(c.views) || 0) * 1.5))}</strong></td>
      <td><button class="btn-icon-del" title="Xóa dòng" onclick="deleteClip(${idx})">✕</button></td>
    </tr>
  `).join("");
}

function renderHuong(weekObj) {
  renderKpiRows("huong", weekObj.huong.kpis, "huongKpiBody", "huongTotalScore", "huongRankBadge", "huongWeightSum");

  document.getElementById("huongCampaignsBody").innerHTML = weekObj.huong.campaigns.map((c, idx) => {
    const cpl = c.leads > 0 ? Math.round(c.spend / c.leads) : 0;
    return `
      <tr>
        <td><input type="text" class="table-input" value="${escapeHtml(c.name)}" onchange="updateCampaign(${idx}, 'name', this.value)" /></td>
        <td>
          <select class="table-input" onchange="updateCampaign(${idx}, 'channel', this.value)">
            ${["Facebook Ads", "TikTok Ads", "Google Ads", "Zalo Ads"].map(ch => `<option value="${ch}" ${c.channel === ch ? "selected" : ""}>${ch}</option>`).join("")}
          </select>
        </td>
        <td><input type="number" class="table-input table-input-num" value="${c.spend}" onchange="updateCampaign(${idx}, 'spend', this.value)" /></td>
        <td><input type="number" class="table-input table-input-num" value="${c.revenue}" onchange="updateCampaign(${idx}, 'revenue', this.value)" /></td>
        <td><input type="number" class="table-input table-input-num" value="${c.mess}" onchange="updateCampaign(${idx}, 'mess', this.value)" /></td>
        <td><input type="number" class="table-input table-input-num" value="${c.leads}" onchange="updateCampaign(${idx}, 'leads', this.value)" /></td>
        <td><strong class="highlight-val">${formatNum(cpl)}</strong></td>
        <td><input type="number" step="0.1" class="table-input table-input-num" value="${c.ctr}" onchange="updateCampaign(${idx}, 'ctr', this.value)" /></td>
        <td><button class="btn-icon-del" title="Xóa dòng" onclick="deleteCampaign(${idx})">✕</button></td>
      </tr>
    `;
  }).join("");
}

function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* Handlers cập nhật dữ liệu */
window.addWeeklyKpi = function(memberKey) {
  const kpis = appData[currentWeek][memberKey].kpis;
  const currentSum = kpis.reduce((s, k) => s + (Number(k.weight) || 0), 0);
  const remainWeight = Math.max(0, Math.round(100 - currentSum));
  const newIdx = kpis.length;

  kpis.push({
    id: `weekly_${Date.now()}`,
    name: "Đầu mục công việc tuần",
    unit: "việc",
    target: 1,
    actual: 0,
    weight: remainWeight,
    auto: false,
    custom: true,
    mode: "higher"
  });

  pendingFocusKpiId = `kpi-name-${memberKey}-${newIdx}`;
  renderAll();
  showToast("Đã thêm đầu mục KPI công việc tuần");
};

window.deleteWeeklyKpi = function(memberKey, idx) {
  appData[currentWeek][memberKey].kpis.splice(idx, 1);
  renderAll();
  showToast("Đã xóa đầu mục KPI tuần");
};

window.updateKpiText = function(memberKey, idx, field, value) {
  appData[currentWeek][memberKey].kpis[idx][field] = value;
  saveData();
};

window.updateKpiField = function(memberKey, idx, field, value) {
  appData[currentWeek][memberKey].kpis[idx][field] = Number(value) || 0;
  renderAll();
};

window.updatePost = function(idx, field, value) {
  appData[currentWeek].hanh.posts[idx][field] = field === "views" ? (Number(value) || 0) : value;
  renderAll();
};

window.deletePost = function(idx) {
  appData[currentWeek].hanh.posts.splice(idx, 1);
  renderAll();
  showToast("Đã xóa bài đăng");
};

window.updateClip = function(idx, field, value) {
  appData[currentWeek].anh.clips[idx][field] = field === "views" ? (Number(value) || 0) : value;
  renderAll();
};

window.deleteClip = function(idx) {
  appData[currentWeek].anh.clips.splice(idx, 1);
  renderAll();
  showToast("Đã xóa clip");
};

window.updateCampaign = function(idx, field, value) {
  const numFields = ["spend", "revenue", "mess", "leads", "ctr"];
  appData[currentWeek].huong.campaigns[idx][field] = numFields.includes(field) ? (Number(value) || 0) : value;
  renderAll();
};

window.deleteCampaign = function(idx) {
  appData[currentWeek].huong.campaigns.splice(idx, 1);
  renderAll();
  showToast("Đã xóa chiến dịch Ads");
};

window.switchTab = function(tabName) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${tabName}`));
};

/* Xuất báo cáo CSV chuẩn UTF-8 BOM cho Excel */
function exportCSV() {
  const weekObj = appData[currentWeek];
  syncWeekMetrics(weekObj);

  const rows = [
    ["VOIDO COFFEE ROASTER — BÁO CÁO KPI MARKETING", WEEK_LABELS[currentWeek]],
    [],
    ["Nhân sự", "Vị trí", "Hạng mục KPI", "Đơn vị", "Mục tiêu", "Thực tế", "Trọng số (%)", "Hoàn thành (%)", "Điểm quy đổi (%)"]
  ];

  const memberMeta = [
    { key: "hanh", name: "Hồng Hạnh", role: "Content Marketing" },
    { key: "anh", name: "Hồng Anh", role: "CTV Edit Video" },
    { key: "huong", name: "Thùy Hương", role: "Performance Marketing" }
  ];

  memberMeta.forEach(m => {
    weekObj[m.key].kpis.forEach(item => {
      const res = calcKpiItem(item);
      rows.push([m.name, m.role, item.name, item.unit, item.target, item.actual, item.weight, res.completion, res.weightedScore]);
    });
    rows.push([m.name, m.role, "TỔNG ĐIỂM KPI", "%", 100, "", 100, "", calcMemberScore(weekObj[m.key].kpis)]);
    rows.push([]);
  });

  const csvContent = "﻿" + rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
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
  // Khôi phục logo tùy chỉnh nếu người dùng từng tải lên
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

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("weekSelector").addEventListener("change", (e) => {
    currentWeek = e.target.value;
    renderAll();
    showToast(`Đang xem ${WEEK_LABELS[currentWeek]}`);
  });

  document.getElementById("btnExportCSV").addEventListener("click", exportCSV);

  document.getElementById("btnResetWeek").addEventListener("click", () => {
    if (!confirm(`Khôi phục dữ liệu mẫu mặc định cho ${WEEK_LABELS[currentWeek]}?`)) return;
    appData[currentWeek] = deepClone(DEFAULT_DATA[currentWeek]);
    renderAll();
    showToast("Đã khôi phục dữ liệu mẫu cho tuần này");
  });

  document.getElementById("btnAddPost").addEventListener("click", () => {
    appData[currentWeek].hanh.posts.push({
      title: "Bài đăng mới",
      channel: "Facebook",
      date: "2026-12-07",
      views: 0,
      status: "Đã đăng"
    });
    renderAll();
  });

  document.getElementById("btnAddClip").addEventListener("click", () => {
    appData[currentWeek].anh.clips.push({
      title: "Clip edit mới",
      platform: "TikTok",
      duration: "0:45",
      status: "Hoàn thiện",
      views: 0
    });
    renderAll();
  });

  document.getElementById("btnAddCampaign").addEventListener("click", () => {
    appData[currentWeek].huong.campaigns.push({
      name: "Chiến dịch Ads mới",
      channel: "Facebook Ads",
      spend: 0,
      revenue: 0,
      mess: 0,
      leads: 0,
      ctr: 0
    });
    renderAll();
  });

  renderAll();
});
