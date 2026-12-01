/* VOIDO COFFEE ROASTER — Marketing KPI Tracker Logic (v2) */

const STORAGE_KEY = "voido_kpi_tracker_v3";
const LOGO_STORAGE_KEY = "voido_custom_logo_v2";

let appData = loadData();
let currentWeek = "w1";
let kpiBarChart = null;
let viewsDoughnutChart = null;
let pendingFocusKpi = null;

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
  window._toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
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

  if (pendingFocusKpi) {
    const inputEl = document.getElementById(`kpi-name-${pendingFocusKpi.memberKey}-${pendingFocusKpi.idx}`);
    if (inputEl) {
      inputEl.focus();
      inputEl.select();
    }
    pendingFocusKpi = null;
  }
}

function renderOverview(weekObj) {
  document.getElementById("currentWeekBadge").textContent = WEEK_LABELS[currentWeek];

  const hanhScore = calcMemberScore(weekObj.hanh.kpis);
  const anhScore = calcMemberScore(weekObj.anh.kpis);
  const huongScore = calcMemberScore(weekObj.huong.kpis);
  const teamAvg = +((hanhScore + anhScore + huongScore) / 3).toFixed(1);

  const hanhViewsItem = weekObj.hanh.kpis.find(k => k.id === "views15");
  const anhViewsItem = weekObj.anh.kpis.find(k => k.id === "clipViews15");
  const hanhViews15 = hanhViewsItem ? hanhViewsItem.actual : 0;
  const anhViews15 = anhViewsItem ? anhViewsItem.actual : 0;
  const totalViews15 = hanhViews15 + anhViews15;

  const messItem = weekObj.huong.kpis.find(k => k.id === "mess");
  const leadsItem = weekObj.huong.kpis.find(k => k.id === "leads");
  const cplItem = weekObj.huong.kpis.find(k => k.id === "cpl");
  const roasItem = weekObj.huong.kpis.find(k => k.id === "roas");
  const mess = messItem ? messItem.actual : 0;
  const leads = leadsItem ? leadsItem.actual : 0;
  const cpl = cplItem ? cplItem.actual : 0;
  const roas = roasItem ? roasItem.actual : 0;

  const postsItem = weekObj.hanh.kpis.find(k => k.id === "posts");
  const clipsItem = weekObj.anh.kpis.find(k => k.id === "completed");
  const postsDone = postsItem ? postsItem.actual : 0;
  const clipsDone = clipsItem ? clipsItem.actual : 0;

  const customCount =
    weekObj.hanh.kpis.filter(k => k.custom).length +
    weekObj.anh.kpis.filter(k => k.custom).length +
    weekObj.huong.kpis.filter(k => k.custom).length;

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
      <div class="meta">CPL: ${formatNum(cpl)} VNĐ • ROAS: ${roas}x</div>
    </div>
    <div class="summary-card">
      <div class="label">Sản Phẩm & Đầu Việc Tuần</div>
      <div class="value">${postsDone + clipsDone} SP</div>
      <div class="meta">${postsDone} bài • ${clipsDone} clip • ${customCount} KPI tuần thêm</div>
    </div>
  `;
  document.getElementById("overviewCards").innerHTML = cardsHtml;

  const members = [
    {
      tab: "hanh",
      name: "Hồng Hạnh",
      role: "Content Marketing",
      focus: `${postsDone} bài đăng • ${formatNum(hanhViews15)} điểm Views (×1.5) • ${weekObj.hanh.kpis.length} hạng mục`,
      score: hanhScore
    },
    {
      tab: "anh",
      name: "Hồng Anh",
      role: "CTV Edit Video",
      focus: `${clipsDone} video hoàn thiện • ${formatNum(anhViews15)} điểm Views (×1.5) • ${weekObj.anh.kpis.length} hạng mục`,
      score: anhScore
    },
    {
      tab: "huong",
      name: "Thùy Hương",
      role: "Performance Ads",
      focus: `${mess} Mess • ${leads} Leads • ROAS ${roas}x • ${weekObj.huong.kpis.length} hạng mục`,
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

function renderKpiRows(memberKey, kpis, tbodyId, scoreId, rankId, weightBadgeId) {
  const totalScore = calcMemberScore(kpis);
  const rank = getRank(totalScore);
  const weightSum = +kpis.reduce((s, k) => s + (Number(k.weight) || 0), 0).toFixed(1);

  document.getElementById(scoreId).textContent = `${totalScore}%`;
  document.getElementById(rankId).textContent = rank.label;

  const badgeEl = document.getElementById(weightBadgeId);
  if (Math.abs(weightSum - 100) < 0.05) {
    badgeEl.textContent = `Tổng trọng số: ${weightSum}% ✓`;
    badgeEl.className = "weight-pill valid";
  } else {
    const diff = +(100 - weightSum).toFixed(1);
    const diffText = diff > 0 ? `thiếu ${diff}%` : `dư ${Math.abs(diff)}%`;
    badgeEl.textContent = `Tổng trọng số: ${weightSum}% (${diffText})`;
    badgeEl.className = "weight-pill invalid";
  }

  document.getElementById(tbodyId).innerHTML = kpis.map((item, idx) => {
    const res = calcKpiItem(item);
    const isCustom = Boolean(item.custom);

    const nameCell = `
      <div class="kpi-name-cell">
        <input
          id="kpi-name-${memberKey}-${idx}"
          type="text"
          class="table-input ${isCustom ? "" : "table-input-bold"}"
          value="${escapeHtml(item.name)}"
          placeholder="Nhập tên đầu mục công việc tuần..."
          onchange="updateKpiField('${memberKey}', ${idx}, 'name', this.value)"
        />
        ${item.auto ? '<span class="auto-tag">Tự động</span>' : ""}
        ${isCustom ? '<span class="weekly-tag">Tuần</span>' : ""}
      </div>
    `;

    const unitCell = `
      <input
        type="text"
        class="table-input table-input-unit"
        value="${escapeHtml(item.unit)}"
        placeholder="Đơn vị"
        onchange="updateKpiField('${memberKey}', ${idx}, 'unit', this.value)"
      />
    `;

    const modeCell = `
      <select class="table-input" onchange="updateKpiField('${memberKey}', ${idx}, 'mode', this.value)">
        <option value="higher" ${item.mode !== "lower" ? "selected" : ""}>≥ Mục tiêu</option>
        <option value="lower" ${item.mode === "lower" ? "selected" : ""}>≤ Mục tiêu</option>
      </select>
    `;

    const actualCell = item.auto
      ? `<strong class="highlight-val">${formatNum(item.actual)}</strong>`
      : `<input type="number" step="any" class="table-input table-input-num" value="${item.actual}" onchange="updateKpiField('${memberKey}', ${idx}, 'actual', this.value)" />`;

    const actionCell = `
      <div class="action-cell">
        <button class="btn btn-ghost btn-xs" title="Nhân bản đầu mục này sang tất cả 4 tuần" onclick="cloneKpiToAllWeeks('${memberKey}', ${idx})">Copy 4 tuần</button>
        ${isCustom
          ? `<button class="btn-icon-del" title="Xóa đầu mục tuần" onclick="deleteWeeklyKpi('${memberKey}', ${idx})">✕</button>`
          : ""}
      </div>
    `;

    return `
      <tr class="${isCustom ? "weekly-custom-row" : ""}">
        <td>${nameCell}</td>
        <td>${unitCell}</td>
        <td>${modeCell}</td>
        <td><input type="number" step="any" class="table-input table-input-num" value="${item.target}" onchange="updateKpiField('${memberKey}', ${idx}, 'target', this.value)" /></td>
        <td>${actualCell}</td>
        <td><input type="number" step="1" class="table-input table-input-num" value="${item.weight}" onchange="updateKpiField('${memberKey}', ${idx}, 'weight', this.value)" /></td>
        <td><strong>${res.completion}%</strong></td>
        <td><strong class="highlight-val">${res.weightedScore}%</strong></td>
        <td>${actionCell}</td>
      </tr>
    `;
  }).join("");
}

function renderHanh(weekObj) {
  renderKpiRows("hanh", weekObj.hanh.kpis, "hanhKpiBody", "hanhTotalScore", "hanhRankBadge", "hanhWeightBadge");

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
  renderKpiRows("anh", weekObj.anh.kpis, "anhKpiBody", "anhTotalScore", "anhRankBadge", "anhWeightBadge");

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
  renderKpiRows("huong", weekObj.huong.kpis, "huongKpiBody", "huongTotalScore", "huongRankBadge", "huongWeightBadge");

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

/* Handlers quản lý đầu mục KPI hàng tuần */
window.addWeeklyKpi = function(memberKey) {
  const kpis = appData[currentWeek][memberKey].kpis;
  const currentSum = kpis.reduce((s, k) => s + (Number(k.weight) || 0), 0);
  const suggestedWeight = Math.max(0, Math.round(100 - currentSum));

  const newItem = {
    id: `weekly_${Date.now()}`,
    name: "Đầu mục công việc tuần mới",
    unit: "hạng mục",
    target: 1,
    actual: 0,
    weight: suggestedWeight,
    auto: false,
    custom: true,
    mode: "higher"
  };

  kpis.push(newItem);
  pendingFocusKpi = { memberKey, idx: kpis.length - 1 };
  renderAll();
  showToast("Đã thêm đầu mục KPI tuần mới");
};

window.deleteWeeklyKpi = function(memberKey, idx) {
  const kpis = appData[currentWeek][memberKey].kpis;
  if (kpis.length <= 1) {
    showToast("Cần giữ lại ít nhất 1 hạng mục KPI");
    return;
  }
  kpis.splice(idx, 1);
  renderAll();
  showToast("Đã xóa đầu mục KPI tuần");
};

window.rebalanceWeights = function(memberKey) {
  const kpis = appData[currentWeek][memberKey].kpis;
  if (!kpis.length) return;
  const base = Math.floor(100 / kpis.length);
  let remainder = 100 - base * kpis.length;
  kpis.forEach((k) => {
    k.weight = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
  });
  renderAll();
  showToast("Đã cân bằng tổng trọng số về đúng 100%");
};

window.cloneKpiToAllWeeks = function(memberKey, idx) {
  const sourceItem = appData[currentWeek][memberKey].kpis[idx];
  if (!sourceItem) return;

  Object.keys(WEEK_LABELS).forEach((wk) => {
    if (wk === currentWeek) return;
    const targetList = appData[wk][memberKey].kpis;
    const existingIdx = targetList.findIndex(item => item.id === sourceItem.id || item.name === sourceItem.name);
    if (existingIdx >= 0) {
      targetList[existingIdx].name = sourceItem.name;
      targetList[existingIdx].unit = sourceItem.unit;
      targetList[existingIdx].target = sourceItem.target;
      targetList[existingIdx].weight = sourceItem.weight;
      targetList[existingIdx].mode = sourceItem.mode;
    } else {
      targetList.push({
        ...deepClone(sourceItem),
        actual: sourceItem.auto ? 0 : sourceItem.actual
      });
    }
  });

  saveData();
  showToast(`Đã sao chép "${sourceItem.name}" sang cả 4 tuần!`);
};

/* Handlers cập nhật dữ liệu */
window.updateKpiField = function(memberKey, idx, field, value) {
  const numericFields = ["target", "actual", "weight"];
  appData[currentWeek][memberKey].kpis[idx][field] = numericFields.includes(field)
    ? (Number(value) || 0)
    : value;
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
    ["Nhân sự", "Vị trí", "Loại KPI", "Hạng mục KPI", "Đơn vị", "Chiều đánh giá", "Mục tiêu", "Thực tế", "Trọng số (%)", "Hoàn thành (%)", "Điểm quy đổi (%)"]
  ];

  const memberMeta = [
    { key: "hanh", name: "Hồng Hạnh", role: "Content Marketing" },
    { key: "anh", name: "Hồng Anh", role: "CTV Edit Video" },
    { key: "huong", name: "Thùy Hương", role: "Performance Marketing" }
  ];

  memberMeta.forEach(m => {
    weekObj[m.key].kpis.forEach(item => {
      const res = calcKpiItem(item);
      const typeLabel = item.custom ? "Đầu việc tuần" : "KPI cố định";
      const modeLabel = item.mode === "lower" ? "<= Mục tiêu" : ">= Mục tiêu";
      rows.push([
        m.name,
        m.role,
        typeLabel,
        item.name,
        item.unit,
        modeLabel,
        item.target,
        item.actual,
        item.weight,
        res.completion,
        res.weightedScore
      ]);
    });
    rows.push([m.name, m.role, "", "TỔNG ĐIỂM KPI", "%", "", 100, "", 100, "", calcMemberScore(weekObj[m.key].kpis)]);
    rows.push([]);
  });

  const csvContent = "﻿" + rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("
");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `VOIDO_KPI_Marketing_${currentWeek}_v2.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Đã xuất file CSV báo cáo đầy đủ!");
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
