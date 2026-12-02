/* VOIDO COFFEE ROASTER — Marketing KPI Tracker (2-Way Google Sheets Sync + Email Auth) */

const STORAGE_KEY = "voido_kpi_tracker_v7_sync";
const CLOUD_URL_STORAGE_KEY = "voido_sheet_webapp_url_v7";
const LOGIN_EMAIL_KEY = "voido_logged_in_email_v7";
const LOGIN_NAME_KEY = "voido_logged_in_name_v7";
const LOGO_STORAGE_KEY = "voido_custom_logo_v2";
const BROADCAST_CHANNEL_NAME = "voido_kpi_google_sheet_sync_v7";

let appState = loadInitialOrSharedState();
let currentWeek = "w1";
let activeTab = "overview";
let currentUserEmail = (localStorage.getItem(LOGIN_EMAIL_KEY) || OWNER_ACCOUNT.email).toLowerCase();
let currentUserName = localStorage.getItem(LOGIN_NAME_KEY) || OWNER_ACCOUNT.name;
let pendingFocusId = null;
let kpiBarChart = null;
let viewsDoughnutChart = null;
let syncChannel = null;
let pushDebounceTimer = null;
let isSyncingNow = false;
let hasPendingLocalChanges = false;
let lastLocalMutationAt = 0;
let lastCloudSyncTime = "";

if ("BroadcastChannel" in window) {
  syncChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  syncChannel.onmessage = (event) => {
    if (event.data && event.data.type === "SHEET_SYNC_UPDATE") {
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

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeModal("modalLogin");
    closeModal("modalShare");
  }
});

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getActiveCloudUrl() {
  return (
    appState.cloudSyncUrl ||
    localStorage.getItem(CLOUD_URL_STORAGE_KEY) ||
    DEFAULT_SHEET_SYNC_URL ||
    ""
  ).trim();
}

function setActiveCloudUrl(url) {
  const clean = (url || "").trim();
  appState.cloudSyncUrl = clean;
  try {
    localStorage.setItem(CLOUD_URL_STORAGE_KEY, clean);
  } catch (_) {}
}

function encodeSharePayload(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

function decodeSharePayload(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

function loadInitialOrSharedState() {
  let state = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("voido_kpi_tracker_v6");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.members) && parsed.weeks) {
        state = parsed;
      }
    }
  } catch (e) {
    console.warn("Không thể đọc localStorage:", e);
  }
  if (!state) state = createInitialState();

  const savedUrl = localStorage.getItem(CLOUD_URL_STORAGE_KEY);
  if (savedUrl && !state.cloudSyncUrl) {
    state.cloudSyncUrl = savedUrl;
  }

  // Hỗ trợ mở link chia sẻ (#sync=...) chứa cả cloudSyncUrl và dữ liệu
  try {
    const hash = window.location.hash || "";
    if (hash.startsWith("#sync=")) {
      const encoded = decodeURIComponent(hash.slice(6));
      const sharedState = decodeSharePayload(encoded);
      if (sharedState && Array.isArray(sharedState.members) && sharedState.weeks) {
        state = mergeTwoStates(state, sharedState);
        if (sharedState.cloudSyncUrl) {
          localStorage.setItem(CLOUD_URL_STORAGE_KEY, sharedState.cloudSyncUrl);
        }
        history.replaceState(null, "", window.location.pathname + window.location.search);
        setTimeout(() => showToast("Đã đồng bộ dữ liệu & cấu hình kết nối từ liên kết chia sẻ!"), 400);
      }
    }
  } catch (err) {
    console.warn("Không thể giải mã link chia sẻ:", err);
  }
  return state;
}

function mergeTwoStates(localSt, remoteSt) {
  const merged = deepClone(localSt);
  if (remoteSt.generalAccess) merged.generalAccess = remoteSt.generalAccess;
  if (remoteSt.cloudSyncUrl) merged.cloudSyncUrl = remoteSt.cloudSyncUrl;
  if (remoteSt.owner && remoteSt.owner.email) merged.owner = deepClone(remoteSt.owner);

  // Đồng bộ danh sách thành viên (Google Sheet là nguồn chuẩn của Quản lý)
  const remoteMembers = Array.isArray(remoteSt.members) ? remoteSt.members : [];
  remoteMembers.forEach(rm => {
    const idx = merged.members.findIndex(
      m => m.id === rm.id || (m.email && rm.email && m.email.toLowerCase() === rm.email.toLowerCase())
    );
    if (idx === -1) {
      merged.members.push(deepClone(rm));
    } else {
      merged.members[idx] = { ...merged.members[idx], ...deepClone(rm) };
    }
  });

  Object.keys(WEEK_LABELS).forEach(wk => {
    if (!merged.weeks[wk]) merged.weeks[wk] = {};
    const rWeek = (remoteSt.weeks && remoteSt.weeks[wk]) || {};
    merged.members.forEach(m => {
      if (rWeek[m.id]) {
        merged.weeks[wk][m.id] = deepClone(rWeek[m.id]);
      } else if (!merged.weeks[wk][m.id]) {
        merged.weeks[wk][m.id] = createMemberWeekData(m.template, 0);
      }
    });
  });

  merged.updatedAt = remoteSt.updatedAt || new Date().toISOString();
  return merged;
}

function updateSyncStatusUI(stateType, text) {
  const badge = document.getElementById("syncStatusBadge");
  if (!badge) return;
  badge.className = "sync-status-pill";
  if (stateType === "connected") badge.classList.add("connected");
  else if (stateType === "syncing") badge.classList.add("syncing");
  else if (stateType === "error") badge.classList.add("error");
  badge.textContent = text;
}

function saveState(shouldPushToSheet = true) {
  appState.updatedAt = new Date().toISOString();
  if (shouldPushToSheet) {
    hasPendingLocalChanges = true;
    lastLocalMutationAt = Date.now();
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (e) {
    console.warn("Không thể lưu localStorage:", e);
  }

  if (syncChannel) {
    try {
      syncChannel.postMessage({ type: "SHEET_SYNC_UPDATE", state: appState });
    } catch (_) {}
  }

  const cloudUrl = getActiveCloudUrl();
  if (!cloudUrl) {
    updateSyncStatusUI("local", "● Lưu cục bộ (Chưa gắn Sheet URL)");
    return;
  }

  if (shouldPushToSheet) {
    schedulePushToGoogleSheet();
  }
}

/* Đẩy dữ liệu từ Web App về Google Sheet (Debounce 1.2s để gõ mượt) */
function schedulePushToGoogleSheet() {
  const cloudUrl = getActiveCloudUrl();
  if (!cloudUrl) return;
  updateSyncStatusUI("syncing", "↻ Đang chờ đẩy về Sheet...");
  clearTimeout(pushDebounceTimer);
  pushDebounceTimer = setTimeout(() => {
    pushToGoogleSheet(false);
  }, 1200);
}

async function pushToGoogleSheet(manualToast = false) {
  const cloudUrl = getActiveCloudUrl();
  if (!cloudUrl) {
    if (manualToast) showToast("Vui lòng nhập URL Google Apps Script trong mục 'Kết nối Sheet & Team'");
    return false;
  }

  isSyncingNow = true;
  updateSyncStatusUI("syncing", "↻ Đang đẩy về Google Sheet...");

  try {
    const weekObj = appState.weeks[currentWeek];
    syncWeekMetrics(weekObj);

    const payload = {
      action: "sync_from_webapp",
      updatedAt: new Date().toISOString(),
      updatedBy: currentUserEmail,
      activeWeek: currentWeek,
      state: appState
    };

    // Dùng text/plain để tránh CORS preflight khi gọi Apps Script từ Netlify
    const res = await fetch(cloudUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });

    const result = await res.json();
    if (result && result.status === "ok") {
      hasPendingLocalChanges = false;
      lastLocalMutationAt = Date.now();
      lastCloudSyncTime = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      updateSyncStatusUI("connected", `● Đã đồng bộ Sheet (${lastCloudSyncTime})`);
      if (manualToast) showToast("Đã đồng bộ dòng & công thức lên Google Sheet thành công!");
      isSyncingNow = false;
      return true;
    } else {
      throw new Error((result && result.message) || "Phản hồi không hợp lệ từ Google Sheet");
    }
  } catch (err) {
    console.warn("Lỗi đẩy dữ liệu lên Google Sheet:", err);
    updateSyncStatusUI("error", "● Lỗi đồng bộ Sheet (Kiểm tra URL)");
    if (manualToast) showToast("Không thể kết nối Google Sheet. Kiểm tra lại URL Apps Script.");
    isSyncingNow = false;
    return false;
  }
}

/* Kéo toàn bộ dữ liệu từ Google Sheet (Database Quản lý) lên Web App */
async function pullFromGoogleSheet(manualToast = false) {
  const cloudUrl = getActiveCloudUrl();
  if (!cloudUrl) {
    updateSyncStatusUI("local", "● Lưu cục bộ (Chưa gắn Sheet URL)");
    if (manualToast) showToast("Vui lòng dán Google Apps Script URL để đồng bộ");
    return false;
  }

  // Tránh xung đột dòng: không kéo đè dữ liệu khi đang có thay đổi cục bộ chưa đẩy xong hoặc đang nhập liệu
  if (!manualToast) {
    if (isSyncingNow || hasPendingLocalChanges || (Date.now() - lastLocalMutationAt < 6000)) {
      return false;
    }
    if (document.activeElement && ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      return false;
    }
  }

  isSyncingNow = true;
  updateSyncStatusUI("syncing", "↻ Đang tải từ Google Sheet...");

  try {
    const sep = cloudUrl.includes("?") ? "&" : "?";
    const res = await fetch(`${cloudUrl}${sep}action=pull&t=${Date.now()}`);
    const data = await res.json();

    if (data && data.status === "ok" && data.state && Array.isArray(data.state.members)) {
      const preservedUrl = cloudUrl;
      appState = mergeTwoStates(appState, data.state);
      appState.cloudSyncUrl = preservedUrl;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));

      lastCloudSyncTime = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      updateSyncStatusUI("connected", `● Đã đồng bộ Sheet (${lastCloudSyncTime})`);
      renderAll(false);
      if (manualToast) showToast("Đã đồng bộ dữ liệu mới nhất từ Google Sheet!");
      isSyncingNow = false;
      return true;
    } else {
      throw new Error((data && data.message) || "Dữ liệu trả về không đúng định dạng");
    }
  } catch (err) {
    console.warn("Lỗi kéo dữ liệu từ Google Sheet:", err);
    updateSyncStatusUI("error", "● Lỗi kết nối Sheet");
    if (manualToast) showToast("Không thể tải dữ liệu từ Google Sheet. Hãy kiểm tra quyền truy cập Web App (Anyone).");
    isSyncingNow = false;
    return false;
  }
}

window.syncNowWithGoogleSheet = async function() {
  const cloudUrl = getActiveCloudUrl();
  if (!cloudUrl) {
    openShareModal();
    showToast("Dán Google Apps Script URL để kích hoạt đồng bộ 2 chiều");
    return;
  }
  await pullFromGoogleSheet(true);
};

window.pushAllToCloudNow = async function() {
  await pushToGoogleSheet(true);
};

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
  if (!el) return;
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

/* Cơ chế phân quyền theo Email */
function getCurrentUserContext() {
  const email = (currentUserEmail || "").trim().toLowerCase();
  if (email === appState.owner.email.toLowerCase()) {
    return { email, name: appState.owner.name, role: "owner", memberId: null };
  }
  const matchedMember = appState.members.find(m => (m.email || "").trim().toLowerCase() === email);
  if (matchedMember) {
    return {
      email,
      name: matchedMember.name,
      role: matchedMember.permission || "editor",
      memberId: matchedMember.id
    };
  }
  if (appState.generalAccess === "link_edit") {
    return { email, name: currentUserName || email.split("@")[0], role: "editor_link", memberId: null };
  }
  if (appState.generalAccess === "link_view") {
    return { email, name: currentUserName || email.split("@")[0], role: "viewer", memberId: null };
  }
  return { email, name: currentUserName || email.split("@")[0], role: "restricted", memberId: null };
}

function isOwnerOrAdmin() {
  const ctx = getCurrentUserContext();
  return ctx.role === "owner" || ctx.role === "admin";
}

function canEditMemberTab(memberId) {
  const ctx = getCurrentUserContext();
  if (ctx.role === "owner" || ctx.role === "admin" || ctx.role === "editor_link") return true;
  if (ctx.role === "editor" && ctx.memberId === memberId) return true;
  return false;
}

function getRoleDisplayLabel(role) {
  const map = {
    owner: "Chủ sở hữu (Quản lý)",
    admin: "Quản lý",
    editor: "Thành viên (Nhập liệu)",
    editor_link: "Chỉnh sửa qua link",
    viewer: "Người xem",
    restricted: "Chưa cấp quyền"
  };
  return map[role] || "Người xem";
}

/* Tự động chia lại phần trăm tỷ trọng về đúng 100% */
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


/* Trích xuất danh sách Kênh / Nền tảng động từ toàn bộ 4 tuần để không bao giờ mất kênh mới (vd: Shopee Ads) */
function getDynamicOptionsForMember(memberId, fieldType) {
  const defaultsMap = {
    content_channel: ["Facebook", "TikTok", "Zalo OA", "Website", "YouTube", "Threads"],
    video_platform: ["TikTok", "Reels", "Shorts", "YouTube"],
    ads_channel: ["Facebook Ads", "TikTok Ads", "Google Ads", "Zalo Ads", "Shopee Ads"]
  };
  const set = new Set(defaultsMap[fieldType] || []);
  Object.keys(WEEK_LABELS).forEach(wk => {
    const mW = appState.weeks[wk] && appState.weeks[wk][memberId];
    if (!mW) return;
    if (fieldType === "content_channel" && Array.isArray(mW.posts)) {
      mW.posts.forEach(p => { if (p.channel && String(p.channel).trim()) set.add(String(p.channel).trim()); });
    } else if (fieldType === "video_platform" && Array.isArray(mW.clips)) {
      mW.clips.forEach(c => { if (c.platform && String(c.platform).trim()) set.add(String(c.platform).trim()); });
    } else if (fieldType === "ads_channel" && Array.isArray(mW.campaigns)) {
      mW.campaigns.forEach(c => { if (c.channel && String(c.channel).trim()) set.add(String(c.channel).trim()); });
    }
  });
  return Array.from(set);
}

/* Nhận diện tự động KPI bổ sung theo từng kênh Ads (vd: "Doanh thu shopee", "Chi phí TikTok Ads", "Leads Google") */
function detectAdsChannelKpiRule(kpi, campaigns) {
  const nameLower = String(kpi.name || "").toLowerCase().trim();
  if (!nameLower) return null;

  const stopWords = new Set(["ads", "quảng", "cáo", "kênh", "channel", "marketing", "campaign", "chiến", "dịch"]);
  const keywordCandidates = new Map(); // keywordLower -> displayKeyword

  ["shopee", "tiktok", "facebook", "google", "zalo", "lazada", "youtube", "instagram"].forEach(kw => {
    keywordCandidates.set(kw, kw.charAt(0).toUpperCase() + kw.slice(1));
  });

  (campaigns || []).forEach(c => {
    const ch = String(c.channel || "").trim();
    if (!ch) return;
    const chLower = ch.toLowerCase();
    keywordCandidates.set(chLower, ch);
    chLower.split(/[\s\-_/]+/).forEach(tok => {
      if (tok.length >= 3 && !stopWords.has(tok)) {
        keywordCandidates.set(tok, tok.charAt(0).toUpperCase() + tok.slice(1));
      }
    });
  });

  // Ưu tiên từ khóa dài nhất khớp trong tên KPI
  const sortedCandidates = Array.from(keywordCandidates.entries()).sort((a, b) => b[0].length - a[0].length);
  let matchedKw = null;
  let displayKw = null;
  for (const [kw, disp] of sortedCandidates) {
    if (nameLower.includes(kw)) {
      matchedKw = kw;
      displayKw = disp;
      break;
    }
  }
  if (!matchedKw) return null;

  let metric = "revenue";
  if (/chi phí|ngân sách|spend|cost/i.test(nameLower) && !/cpl/i.test(nameLower)) {
    metric = "spend";
  } else if (/mess|tin nhắn/i.test(nameLower)) {
    metric = "mess";
  } else if (/lead/i.test(nameLower)) {
    metric = "leads";
  } else if (/ctr|nhấp/i.test(nameLower) || kpi.unit === "%") {
    metric = "ctr";
  } else if (/roas|hoàn vốn/i.test(nameLower) || kpi.unit === "x") {
    metric = "roas";
  } else if (/doanh thu|revenue|gmv|sales/i.test(nameLower) || kpi.unit === "VNĐ") {
    metric = "revenue";
  }

  return { keyword: matchedKw, displayKeyword: displayKw, metric };
}

/* ĐỒNG BỘ HAI CHIỀU GIỮA TASK KPI PHÍA TRÊN VÀ ĐẦU MỤC CHIA NHỎ PHÍA DƯỚI */
function syncWeekMetrics(weekObj) {
  appState.members.forEach(member => {
    const mData = weekObj[member.id];
    if (!mData) return;

    if (member.template === "content" && Array.isArray(mData.posts)) {
      const posts = mData.posts;
      const corePosts = posts.filter(p => !p.kpiId || p.kpiId === "posts" || p.kpiId === "views15");
      const publishedCore = corePosts.filter(p => p.status === "Đã đăng");
      const totalCoreViews = corePosts.reduce((sum, p) => sum + (Number(p.views) || 0), 0);

      mData.kpis.forEach(k => {
        if (k.id === "posts") {
          k.actual = publishedCore.length;
          k.syncedCount = corePosts.length;
        } else if (k.id === "views15") {
          k.actual = Math.round(totalCoreViews * 1.5);
          k.syncedCount = corePosts.length;
        } else {
          const linked = posts.filter(p => p.kpiId === k.id);
          if (linked.length > 0) {
            const doneLinked = linked.filter(p => p.status === "Đã đăng");
            const isViewsUnit = /điểm|view/i.test(k.unit || "");
            k.actual = isViewsUnit
              ? Math.round(doneLinked.reduce((s, p) => s + (Number(p.views) || 0), 0) * 1.5)
              : doneLinked.reduce((s, p) => s + (Number(p.views) > 0 ? Number(p.views) : 1), 0);
            k.syncedCount = linked.length;
          } else {
            k.syncedCount = 0;
          }
        }
      });
    } else if (member.template === "video" && Array.isArray(mData.clips)) {
      const clips = mData.clips;
      const coreClips = clips.filter(c => !c.kpiId || c.kpiId === "completed" || c.kpiId === "clipViews15");
      const completedCore = coreClips.filter(c => c.status === "Hoàn thiện");
      const totalCoreViews = coreClips.reduce((sum, c) => sum + (Number(c.views) || 0), 0);

      mData.kpis.forEach(k => {
        if (k.id === "completed") {
          k.actual = completedCore.length;
          k.syncedCount = coreClips.length;
        } else if (k.id === "clipViews15") {
          k.actual = Math.round(totalCoreViews * 1.5);
          k.syncedCount = coreClips.length;
        } else {
          const linked = clips.filter(c => c.kpiId === k.id);
          if (linked.length > 0) {
            const doneLinked = linked.filter(c => c.status === "Hoàn thiện");
            const isViewsUnit = /điểm|view/i.test(k.unit || "");
            k.actual = isViewsUnit
              ? Math.round(doneLinked.reduce((s, c) => s + (Number(c.views) || 0), 0) * 1.5)
              : doneLinked.reduce((s, c) => s + (Number(c.views) > 0 ? Number(c.views) : 1), 0);
            k.syncedCount = linked.length;
          } else {
            k.syncedCount = 0;
          }
        }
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

      const subtasks = mData.subtasks || [];
      mData.kpis.forEach(k => {
        k.channelAuto = false;
        if (k.id === "mess") { k.actual = totalMess; k.syncedCount = camps.length; }
        else if (k.id === "leads") { k.actual = totalLeads; k.syncedCount = camps.length; }
        else if (k.id === "cpl") { k.actual = totalLeads > 0 ? Math.round(totalSpend / totalLeads) : 0; k.syncedCount = camps.length; }
        else if (k.id === "roas") { k.actual = totalSpend > 0 ? +(totalRevenue / totalSpend).toFixed(2) : 0; k.syncedCount = camps.length; }
        else if (k.id === "ctr") { k.actual = +avgCtr.toFixed(2); k.syncedCount = camps.length; }
        else {
          const linked = subtasks.filter(st => st.kpiId === k.id);
          if (linked.length > 0) {
            const doneLinked = linked.filter(st => st.status === "Hoàn thành");
            k.actual = doneLinked.reduce((s, st) => s + (Number(st.qty) || 0), 0);
            k.syncedCount = linked.length;
          } else {
            const chRule = detectAdsChannelKpiRule(k, camps);
            if (chRule) {
              const matchedCamps = camps.filter(c => String(c.channel || "").toLowerCase().includes(chRule.keyword));
              const chSpend = matchedCamps.reduce((s, c) => s + (Number(c.spend) || 0), 0);
              const chRev = matchedCamps.reduce((s, c) => s + (Number(c.revenue) || 0), 0);
              const chMess = matchedCamps.reduce((s, c) => s + (Number(c.mess) || 0), 0);
              const chLeads = matchedCamps.reduce((s, c) => s + (Number(c.leads) || 0), 0);
              const chCtr = matchedCamps.length
                ? matchedCamps.reduce((s, c) => s + (Number(c.ctr) || 0), 0) / matchedCamps.length
                : 0;

              if (chRule.metric === "revenue") k.actual = chRev;
              else if (chRule.metric === "spend") k.actual = chSpend;
              else if (chRule.metric === "mess") k.actual = chMess;
              else if (chRule.metric === "leads") k.actual = chLeads;
              else if (chRule.metric === "ctr") k.actual = +chCtr.toFixed(2);
              else if (chRule.metric === "roas") k.actual = chSpend > 0 ? +(chRev / chSpend).toFixed(2) : 0;

              k.channelAuto = true;
              k.channelLabel = chRule.displayKeyword;
              k.syncedCount = matchedCamps.length;
            } else {
              k.syncedCount = 0;
            }
          }
        }
      });
    } else if (member.template === "general") {
      const subtasks = mData.subtasks || [];
      mData.kpis.forEach(k => {
        const linked = subtasks.filter(st => st.kpiId === k.id);
        if (linked.length > 0 || k.id === "tasksDone") {
          const doneLinked = linked.filter(st => st.status === "Hoàn thành");
          k.actual = doneLinked.reduce((s, st) => s + (Number(st.qty) || 0), 0);
          k.syncedCount = linked.length;
        } else {
          k.syncedCount = 0;
        }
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

/* Render Header User Pill & Tabs */
function renderUserHeaderAndTabs() {
  const ctx = getCurrentUserContext();
  const initial = (ctx.name || ctx.email || "U").trim().charAt(0).toUpperCase();
  const avatarEl = document.getElementById("currentUserAvatar");
  const emailEl = document.getElementById("currentUserEmail");
  const roleEl = document.getElementById("currentUserRoleLabel");
  if (avatarEl) avatarEl.textContent = initial;
  if (emailEl) emailEl.textContent = ctx.email;
  if (roleEl) roleEl.textContent = getRoleDisplayLabel(ctx.role);

  if (activeTab !== "overview" && !appState.members.some(m => m.id === activeTab)) {
    activeTab = "overview";
  }

  const navTabs = document.getElementById("navTabs");
  if (navTabs) {
    navTabs.innerHTML = [
      `<button type="button" class="tab-btn ${activeTab === "overview" ? "active" : ""}" data-tab="overview" onclick="switchTab('overview')">Tổng quan Team</button>`,
      ...appState.members.map(m => `
        <button type="button" class="tab-btn ${activeTab === m.id ? "active" : ""}" data-tab="${m.id}" onclick="switchTab('${m.id}')">
          ${escapeHtml(m.name)} <span>${escapeHtml(m.shortRole)}</span>
        </button>
      `)
    ].join("");
  }
}

/* Render tổng thể */
function renderAll(shouldSave = true) {
  const weekObj = appState.weeks[currentWeek];
  syncWeekMetrics(weekObj);
  if (shouldSave) saveState(true);

  renderUserHeaderAndTabs();
  renderOverview(weekObj);
  renderMemberPanels(weekObj);

  document.querySelectorAll(".tab-panel").forEach(p => {
    p.classList.toggle("active", p.id === `tab-${activeTab}`);
  });

  if (pendingFocusId) {
    const el = document.getElementById(pendingFocusId);
    if (el) {
      el.focus();
      el.select();
    }
    pendingFocusId = null;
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
  return `${tasksDone} đầu mục hoàn thành • ${mData.kpis.length} task KPI`;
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

  let hanhViews15 = 0;
  let anhViews15 = 0;
  let totalMess = 0;
  let totalLeads = 0;
  let cplVal = 0;
  let postsDone = 0;
  let clipsDone = 0;

  memberStats.forEach(({ member, mData }) => {
    if (member.template === "content") {
      hanhViews15 += (mData.kpis.find(k => k.id === "views15") || {}).actual || 0;
      postsDone += (mData.kpis.find(k => k.id === "posts") || {}).actual || 0;
    } else if (member.template === "video") {
      anhViews15 += (mData.kpis.find(k => k.id === "clipViews15") || {}).actual || 0;
      clipsDone += (mData.kpis.find(k => k.id === "completed") || {}).actual || 0;
    } else if (member.template === "ads") {
      totalMess += (mData.kpis.find(k => k.id === "mess") || {}).actual || 0;
      totalLeads += (mData.kpis.find(k => k.id === "leads") || {}).actual || 0;
      cplVal = (mData.kpis.find(k => k.id === "cpl") || {}).actual || 0;
    } else if (member.template === "general") {
      postsDone += (mData.kpis.find(k => k.id === "tasksDone") || {}).actual || 0;
    }
  });

  const totalViews15 = hanhViews15 + anhViews15;

  document.getElementById("overviewCards").innerHTML = `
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
      <div class="value">${formatNum(totalMess)} / ${formatNum(totalLeads)}</div>
      <div class="meta">CPL: ${formatNum(cplVal)} VNĐ</div>
    </div>
    <div class="summary-card">
      <div class="label">Sản Phẩm Hoàn Thiện</div>
      <div class="value">${postsDone + clipsDone}</div>
      <div class="meta">${postsDone} bài / đầu việc • ${clipsDone} video hoàn thiện</div>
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
        <td><button type="button" class="btn btn-outline btn-sm" onclick="switchTab('${item.member.id}')">Mở bảng</button></td>
      </tr>
    `;
  }).join("");

  renderTeamFourWeeksTable();
  renderCharts(memberStats, hanhViews15, anhViews15);
}

function renderTeamFourWeeksTable() {
  const tbody = document.getElementById("teamFourWeeksBody");
  if (!tbody) return;

  const weekKeys = ["w1", "w2", "w3", "w4"];
  const rowsHtml = appState.members.map(member => {
    const scores = weekKeys.map(wk => {
      const wObj = appState.weeks[wk];
      if (!wObj || !wObj[member.id]) return 0;
      syncWeekMetrics(wObj);
      return calcMemberScore(wObj[member.id].kpis);
    });
    const avgMonth = scores.length
      ? +(scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(1)
      : 0;

    return `
      <tr>
        <td><strong>${escapeHtml(member.name)}</strong></td>
        <td>${escapeHtml(member.role)}</td>
        ${scores.map((sc, i) => {
          const isCur = weekKeys[i] === currentWeek;
          return `<td class="${isCur ? "active-week-col" : ""}"><strong>${sc}%</strong></td>`;
        }).join("")}
        <td><strong class="highlight-val">${avgMonth}%</strong></td>
      </tr>
    `;
  }).join("");

  const teamWeekAvgs = weekKeys.map(wk => {
    const wObj = appState.weeks[wk];
    if (!appState.members.length) return 0;
    const sum = appState.members.reduce((acc, m) => acc + calcMemberScore(wObj[m.id].kpis), 0);
    return +(sum / appState.members.length).toFixed(1);
  });
  const totalMonthAvg = teamWeekAvgs.length
    ? +(teamWeekAvgs.reduce((s, v) => s + v, 0) / teamWeekAvgs.length).toFixed(1)
    : 0;

  tbody.innerHTML = rowsHtml + `
    <tr class="summary-row-highlight">
      <td colspan="2">KPI TRUNG BÌNH TEAM</td>
      ${teamWeekAvgs.map((avg, i) => `<td class="${weekKeys[i] === currentWeek ? "active-week-col" : ""}">${avg}%</td>`).join("")}
      <td>${totalMonthAvg}%</td>
    </tr>
  `;
}

function renderCharts(memberStats, hanhViews15, anhViews15) {
  if (typeof Chart === "undefined") return;
  const ctxBar = document.getElementById("kpiBarChart").getContext("2d");
  if (kpiBarChart) kpiBarChart.destroy();
  const colors = ["#A30000", "#C93B3B", "#5C1111", "#8C2D2D", "#D97777"];

  kpiBarChart = new Chart(ctxBar, {
    type: "bar",
    data: {
      labels: memberStats.map(s => `${s.member.name} (${s.member.shortRole})`),
      datasets: [{
        label: "% Hoàn thành KPI",
        data: memberStats.map(s => s.score),
        backgroundColor: memberStats.map((_, i) => colors[i % colors.length]),
        borderRadius: 8,
        maxBarThickness: 56
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, max: Math.max(120, Math.ceil(Math.max(...memberStats.map(s => s.score), 100) / 10) * 10) }
      }
    }
  });

  const ctxDoughnut = document.getElementById("viewsDoughnutChart").getContext("2d");
  if (viewsDoughnutChart) viewsDoughnutChart.destroy();
  viewsDoughnutChart = new Chart(ctxDoughnut, {
    type: "doughnut",
    data: {
      labels: ["Content (×1.5)", "Video (×1.5)"],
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
      plugins: { legend: { position: "bottom" } }
    }
  });
}

/* Render các Tab Nhân Sự — Khớp 100% bố cục Google Sheet:
   Phần 1 (Trên cùng): Hạng mục công việc trong tuần (Thành viên nhập liệu — ô xanh)
   Phần 2 (Giữa): Bảng tổng kết chấm điểm KPI có trọng số (Tham số Quản lý — ô đỏ)
   Phần 3 (Dưới cùng): Bảng tổng hợp chỉ số 4 tuần Tháng 12/2026 */
function renderMemberPanels(weekObj) {
  const container = document.getElementById("memberPanelsContainer");
  container.innerHTML = appState.members.map(member => {
    const mData = weekObj[member.id];
    const totalScore = calcMemberScore(mData.kpis);
    const rank = getRank(totalScore);
    const weightSum = mData.kpis.reduce((s, k) => s + (Number(k.weight) || 0), 0);
    const editable = canEditMemberTab(member.id);
    const adminEditable = isOwnerOrAdmin();
    const disAttr = editable ? "" : "disabled";
    const mgrDisAttr = adminEditable ? "" : "disabled";

    // PHẦN 1 (TRÊN CÙNG): Bảng hạng mục công việc trong tuần để thành viên điền task
    const topTaskCardHtml = renderWeeklyTaskInputCard(member, mData, editable, disAttr);

    // PHẦN 2 (PHÍA DƯỚI): Bảng tổng kết chấm điểm KPI có trọng số
    const kpiRowsHtml = mData.kpis.map((item, idx) => {
      const res = calcKpiItem(item);
      const isSyncedFromTop = item.auto || item.channelAuto || (Number(item.syncedCount) > 0);
      const canBreakDown = editable && !["views15", "clipViews15", "cpl", "roas", "ctr"].includes(item.id);

      const breakDownBtnHtml = canBreakDown
        ? `<button type="button" class="btn btn-outline btn-xs" title="Thêm dòng task phía trên đồng bộ vào hạng mục KPI này" onclick="addSubItemForKpi('${member.id}', '${item.id}')">+ Thêm task</button>`
        : "";

      const nameCell = item.custom
        ? `<div class="custom-kpi-name-wrap">
            <input id="kpi-name-${member.id}-${idx}" type="text" class="table-input table-input-bold input-manager-cell" value="${escapeHtml(item.name)}" placeholder="Tên đầu mục KPI tuần..." ${mgrDisAttr} onchange="updateKpiText('${member.id}', ${idx}, 'name', this.value)" />
            ${breakDownBtnHtml}
            ${adminEditable ? `<button type="button" class="btn-icon-del" title="Xóa đầu mục KPI" onclick="deleteWeeklyKpi('${member.id}', ${idx})">✕</button>` : ""}
          </div>`
        : `<div class="kpi-name-cell-flex">
            <div><strong>${escapeHtml(item.name)}</strong>${item.mode === "lower" ? ' <span class="auto-tag">Thấp hơn là tốt</span>' : ""}</div>
            ${breakDownBtnHtml}
          </div>`;

      const unitCell = item.custom
        ? `<input type="text" class="table-input table-input-bold input-manager-cell" style="max-width:85px" value="${escapeHtml(item.unit)}" ${mgrDisAttr} onchange="updateKpiText('${member.id}', ${idx}, 'unit', this.value)" />`
        : `<strong>${escapeHtml(item.unit)}</strong>`;

      const syncBadgeText = item.channelAuto
        ? `Kênh ${escapeHtml(item.channelLabel || "")} (${item.syncedCount})`
        : (item.auto ? "Tự động" : `Đồng bộ (${item.syncedCount})`);
      const actualCell = isSyncedFromTop
        ? `<strong class="highlight-val">${formatNum(item.actual)}</strong><span class="auto-tag">${syncBadgeText}</span>`
        : `<input type="number" step="any" class="table-input table-input-num input-member-cell" value="${item.actual}" ${disAttr} title="Chỉ số thực tế (Thành viên nhập)" onchange="updateKpiField('${member.id}', ${idx}, 'actual', this.value)" />`;

      return `
        <tr>
          <td>${nameCell}</td>
          <td>${unitCell}</td>
          <td><input type="number" step="any" class="table-input table-input-num input-manager-cell" value="${item.target}" ${mgrDisAttr} title="Tham số Mục tiêu (Quản lý điều chỉnh)" onchange="updateKpiField('${member.id}', ${idx}, 'target', this.value)" /></td>
          <td>${actualCell}</td>
          <td><input type="number" step="1" class="table-input table-input-num input-manager-cell" value="${item.weight}" ${mgrDisAttr} title="Tham số Trọng số % (Quản lý điều chỉnh)" onchange="updateKpiField('${member.id}', ${idx}, 'weight', this.value)" /></td>
          <td><strong>${res.completion}%</strong></td>
          <td><strong class="highlight-val">${res.weightedScore}%</strong></td>
        </tr>
      `;
    }).join("");

    // PHẦN 3 (DƯỚI CÙNG): Bảng tổng hợp chỉ số 4 tuần (Tháng 12/2026)
    const fourWeeksCardHtml = renderMemberFourWeeksCard(member, editable, disAttr);

    return `
      <section id="tab-${member.id}" class="tab-panel ${activeTab === member.id ? "active" : ""}">
        <div class="member-banner">
          <div>
            <span class="role-pill">${escapeHtml(member.role)}</span>
            <span class="member-email-tag">${escapeHtml(member.email)}</span>
            <h2>${escapeHtml(member.name)}</h2>
            <p>${escapeHtml(member.description)}</p>
          </div>
          <div class="score-box">
            <span class="score-label">Tổng điểm KPI (${WEEK_LABELS[currentWeek].split("(")[0].trim()})</span>
            <strong class="score-value">${totalScore}%</strong>
            <span class="score-rank">${rank.label}</span>
          </div>
        </div>

        ${!editable ? `<div class="readonly-banner">Bạn đang đăng nhập bằng email <strong>${escapeHtml(currentUserEmail)}</strong> (${getRoleDisplayLabel(getCurrentUserContext().role)}). Chỉ tài khoản <strong>${escapeHtml(member.email)}</strong> hoặc Quản lý mới có quyền chỉnh sửa tab này.</div>` : ""}

        <div class="role-legend-bar">
          <span class="legend-chip-member">🟦 Ô màu xanh: Thành viên điền task &amp; số liệu công việc trong tuần</span>
          <span class="legend-chip-manager">🟥 Ô màu đỏ: Tham số do Quản lý điều chỉnh (Mục tiêu, Trọng số %)</span>
        </div>

        <!-- PHẦN 1: BẢNG ĐIỀN TASK CÔNG VIỆC TRONG TUẦN (ĐƯA LÊN ĐẦU TIÊN) -->
        ${topTaskCardHtml}

        <!-- PHẦN 2: BẢNG TỔNG KẾT CHẤM ĐIỂM KPI CÓ TRỌNG SỐ -->
        <div class="card card-kpi-summary">
          <div class="card-header">
            <div>
              <h3><span class="section-step-badge">2</span>Bảng Tổng Kết Chấm Điểm KPI Có Trọng Số</h3>
              <p class="subtitle">Tự động tổng hợp số liệu từ bảng công việc phía trên • Quản lý điều chỉnh Mục tiêu &amp; Trọng số (ô đỏ)</p>
            </div>
            <div class="kpi-header-actions">
              <div class="weight-indicator">Tổng trọng số: <strong style="color:${weightSum === 100 ? "var(--success)" : "var(--danger)"}">${weightSum}%</strong></div>
              <button type="button" class="btn btn-primary btn-sm" ${mgrDisAttr} onclick="addWeeklyKpi('${member.id}')">+ Thêm đầu mục KPI</button>
            </div>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Hạng mục KPI</th>
                  <th>Đơn vị</th>
                  <th>Mục tiêu (QL)</th>
                  <th>Thực tế (TV)</th>
                  <th>Trọng số % (QL)</th>
                  <th>Hoàn thành</th>
                  <th>Điểm quy đổi</th>
                </tr>
              </thead>
              <tbody>
                ${kpiRowsHtml}
                <tr class="summary-row-highlight">
                  <td colspan="4">TỔNG ĐIỂM KPI KỲ ĐANG XEM</td>
                  <td>${weightSum}%</td>
                  <td>—</td>
                  <td>${totalScore}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- PHẦN 3: BẢNG TỔNG HỢP CHỈ SỐ 4 TUẦN (THÁNG 12/2026) -->
        ${fourWeeksCardHtml}
      </section>
    `;
  }).join("");
}

function buildKpiOptionsHtml(kpis, selectedId, excludeIds = []) {
  return kpis
    .filter(k => !excludeIds.includes(k.id))
    .map(k => `<option value="${k.id}" ${k.id === selectedId ? "selected" : ""}>${escapeHtml(k.name)}</option>`)
    .join("");
}

/* PHẦN 1 (ĐẦU TRANG): Bảng điền task công việc trong tuần của thành viên */
function renderWeeklyTaskInputCard(member, mData, editable, disAttr) {
  const weekTag = `<span class="badge-period">${WEEK_LABELS[currentWeek]}</span>`;

  if (member.template === "content") {
    const rows = (mData.posts || []).map((p, idx) => {
      const targetKpiId = p.kpiId || "posts";
      const isCorePost = targetKpiId === "posts" || targetKpiId === "views15";
      const syncedValDisplay = isCorePost
        ? formatNum(Math.round((Number(p.views) || 0) * 1.5))
        : formatNum(Number(p.views) > 0 ? Number(p.views) : 1);

      return `
        <tr>
          <td>
            <select class="table-input input-member-cell" style="min-width:175px" ${disAttr} onchange="updateLogField('${member.id}', 'posts', ${idx}, 'kpiId', this.value)">
              ${buildKpiOptionsHtml(mData.kpis, targetKpiId, ["views15"])}
            </select>
          </td>
          <td><input id="sub-item-${member.id}-${idx}" type="text" class="table-input input-member-cell" value="${escapeHtml(p.title)}" placeholder="Nhập tiêu đề bài đăng / task..." ${disAttr} onchange="updateLogField('${member.id}', 'posts', ${idx}, 'title', this.value)" /></td>
          <td>
            <input type="text" list="list-content-ch-${member.id}" class="table-input input-member-cell" style="min-width:120px" value="${escapeHtml(p.channel)}" placeholder="Chọn / nhập kênh..." ${disAttr} onchange="updateLogField('${member.id}', 'posts', ${idx}, 'channel', this.value)" />
          </td>
          <td><input type="date" class="table-input input-member-cell" value="${p.date}" ${disAttr} onchange="updateLogField('${member.id}', 'posts', ${idx}, 'date', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num input-member-cell" value="${p.views}" ${disAttr} onchange="updateLogField('${member.id}', 'posts', ${idx}, 'views', this.value)" /></td>
          <td><strong class="highlight-val">${syncedValDisplay}</strong></td>
          <td>
            <select class="table-input input-member-cell" ${disAttr} onchange="updateLogField('${member.id}', 'posts', ${idx}, 'status', this.value)">
              <option value="Đã đăng" ${p.status === "Đã đăng" ? "selected" : ""}>Đã đăng</option>
              <option value="Đang duyệt" ${p.status === "Đang duyệt" ? "selected" : ""}>Đang duyệt</option>
            </select>
          </td>
          <td>${editable ? `<button type="button" class="btn-icon-del" title="Xóa dòng" onclick="deleteLogRow('${member.id}', 'posts', ${idx})">✕</button>` : "—"}</td>
        </tr>
      `;
    }).join("");

    return `
      <div class="card card-task-primary">
        <div class="card-header">
          <div>
            <h3><span class="section-step-badge">1</span>Hạng Mục Công Việc Trong Tuần — Nhật Ký Bài Đăng &amp; Task Content</h3>
            <p class="subtitle">Thành viên điền trực tiếp công việc &amp; lượt Views tại các ô xanh; số liệu tự động tổng hợp xuống bảng KPI bên dưới và Google Sheet</p>
          </div>
          <div class="kpi-header-actions">
            ${weekTag}
            <button type="button" class="btn btn-primary" ${disAttr} onclick="addLogRow('${member.id}', 'posts')">+ Thêm bài đăng / task</button>
          </div>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Thuộc Task KPI</th>
                <th>Tiêu đề bài đăng / Nội dung công việc</th>
                <th>Kênh</th>
                <th>Ngày đăng</th>
                <th>Views / SL</th>
                <th>Điểm Views (× 1.5)</th>
                <th>Trạng thái</th>
                <th>Xóa</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <datalist id="list-content-ch-${member.id}">
            ${getDynamicOptionsForMember(member.id, "content_channel").map(ch => `<option value="${escapeHtml(ch)}"></option>`).join("")}
          </datalist>
        </div>
      </div>
    `;
  }

  if (member.template === "video") {
    const rows = (mData.clips || []).map((c, idx) => {
      const targetKpiId = c.kpiId || "completed";
      const isCoreClip = targetKpiId === "completed" || targetKpiId === "clipViews15";
      const syncedValDisplay = isCoreClip
        ? formatNum(Math.round((Number(c.views) || 0) * 1.5))
        : formatNum(Number(c.views) > 0 ? Number(c.views) : 1);

      return `
        <tr>
          <td>
            <select class="table-input input-member-cell" style="min-width:175px" ${disAttr} onchange="updateLogField('${member.id}', 'clips', ${idx}, 'kpiId', this.value)">
              ${buildKpiOptionsHtml(mData.kpis, targetKpiId, ["clipViews15"])}
            </select>
          </td>
          <td><input id="sub-item-${member.id}-${idx}" type="text" class="table-input input-member-cell" value="${escapeHtml(c.title)}" placeholder="Nhập tên clip / task video..." ${disAttr} onchange="updateLogField('${member.id}', 'clips', ${idx}, 'title', this.value)" /></td>
          <td>
            <input type="text" list="list-video-pl-${member.id}" class="table-input input-member-cell" style="min-width:115px" value="${escapeHtml(c.platform)}" placeholder="Chọn / nhập nền tảng..." ${disAttr} onchange="updateLogField('${member.id}', 'clips', ${idx}, 'platform', this.value)" />
          </td>
          <td><input type="text" class="table-input input-member-cell" style="max-width:85px" value="${escapeHtml(c.duration)}" ${disAttr} onchange="updateLogField('${member.id}', 'clips', ${idx}, 'duration', this.value)" /></td>
          <td>
            <select class="table-input input-member-cell" ${disAttr} onchange="updateLogField('${member.id}', 'clips', ${idx}, 'status', this.value)">
              <option value="Hoàn thiện" ${c.status === "Hoàn thiện" ? "selected" : ""}>Hoàn thiện</option>
              <option value="Đang sửa" ${c.status === "Đang sửa" ? "selected" : ""}>Đang sửa</option>
              <option value="Đang edit" ${c.status === "Đang edit" ? "selected" : ""}>Đang edit</option>
            </select>
          </td>
          <td><input type="number" class="table-input table-input-num input-member-cell" value="${c.views}" ${disAttr} onchange="updateLogField('${member.id}', 'clips', ${idx}, 'views', this.value)" /></td>
          <td><strong class="highlight-val">${syncedValDisplay}</strong></td>
          <td>${editable ? `<button type="button" class="btn-icon-del" title="Xóa dòng" onclick="deleteLogRow('${member.id}', 'clips', ${idx})">✕</button>` : "—"}</td>
        </tr>
      `;
    }).join("");

    return `
      <div class="card card-task-primary">
        <div class="card-header">
          <div>
            <h3><span class="section-step-badge">1</span>Hạng Mục Công Việc Trong Tuần — Theo Dõi Clip-by-Clip</h3>
            <p class="subtitle">Thành viên điền danh sách video edit &amp; Views tại các ô xanh; clip "Hoàn thiện" tự động tính KPI bên dưới</p>
          </div>
          <div class="kpi-header-actions">
            ${weekTag}
            <button type="button" class="btn btn-primary" ${disAttr} onclick="addLogRow('${member.id}', 'clips')">+ Thêm clip / task</button>
          </div>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Thuộc Task KPI</th>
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
          <datalist id="list-video-pl-${member.id}">
            ${getDynamicOptionsForMember(member.id, "video_platform").map(pl => `<option value="${escapeHtml(pl)}"></option>`).join("")}
          </datalist>
        </div>
      </div>
    `;
  }

  if (member.template === "ads") {
    const campRows = (mData.campaigns || []).map((c, idx) => {
      const cpl = c.leads > 0 ? Math.round(c.spend / c.leads) : 0;
      return `
        <tr>
          <td><input type="text" class="table-input input-member-cell" value="${escapeHtml(c.name)}" ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'name', this.value)" /></td>
          <td>
            <input type="text" list="list-ads-ch-${member.id}" class="table-input input-member-cell" style="min-width:140px" value="${escapeHtml(c.channel)}" placeholder="Chọn / nhập kênh Ads..." ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'channel', this.value)" />
          </td>
          <td><input type="number" class="table-input table-input-num input-member-cell" value="${c.spend}" ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'spend', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num input-member-cell" value="${c.revenue}" ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'revenue', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num input-member-cell" value="${c.mess}" ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'mess', this.value)" /></td>
          <td><input type="number" class="table-input table-input-num input-member-cell" value="${c.leads}" ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'leads', this.value)" /></td>
          <td><strong class="highlight-val">${formatNum(cpl)}</strong></td>
          <td><input type="number" step="0.1" class="table-input table-input-num input-member-cell" value="${c.ctr}" ${disAttr} onchange="updateLogField('${member.id}', 'campaigns', ${idx}, 'ctr', this.value)" /></td>
          <td>${editable ? `<button type="button" class="btn-icon-del" title="Xóa dòng" onclick="deleteLogRow('${member.id}', 'campaigns', ${idx})">✕</button>` : "—"}</td>
        </tr>
      `;
    }).join("");

    const subtasks = mData.subtasks || [];
    const customKpis = mData.kpis.filter(k => !["mess", "leads", "cpl", "roas", "ctr"].includes(k.id));
    const showSubtasksCard = subtasks.length > 0 || customKpis.length > 0;

    const subtaskCardHtml = showSubtasksCard ? `
      <div class="card card-task-primary">
        <div class="card-header">
          <div>
            <h3>Task Bổ Sung Trong Tuần (Chia Nhỏ Theo KPI Mới)</h3>
            <p class="subtitle">Đồng bộ số lượng đầu mục "Hoàn thành" xuống bảng tổng kết KPI bên dưới</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" ${disAttr} onclick="addLogRow('${member.id}', 'subtasks')">+ Thêm task con</button>
        </div>
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Thuộc Task KPI</th>
                <th>Tên đầu mục công việc</th>
                <th>Kênh / Ghi chú</th>
                <th>Ngày thực hiện</th>
                <th>Kết quả / SL</th>
                <th>Trạng thái</th>
                <th>Xóa</th>
              </tr>
            </thead>
            <tbody>
              ${subtasks.map((st, idx) => `
                <tr>
                  <td>
                    <select class="table-input input-member-cell" style="min-width:170px" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'kpiId', this.value)">
                      ${buildKpiOptionsHtml(customKpis.length ? customKpis : mData.kpis, st.kpiId)}
                    </select>
                  </td>
                  <td><input id="sub-item-${member.id}-${idx}" type="text" class="table-input input-member-cell" value="${escapeHtml(st.title)}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'title', this.value)" /></td>
                  <td><input type="text" class="table-input input-member-cell" value="${escapeHtml(st.channel)}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'channel', this.value)" /></td>
                  <td><input type="date" class="table-input input-member-cell" value="${st.date}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'date', this.value)" /></td>
                  <td><input type="number" step="any" class="table-input table-input-num input-member-cell" value="${st.qty}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'qty', this.value)" /></td>
                  <td>
                    <select class="table-input input-member-cell" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'status', this.value)">
                      <option value="Hoàn thành" ${st.status === "Hoàn thành" ? "selected" : ""}>Hoàn thành</option>
                      <option value="Đang làm" ${st.status === "Đang làm" ? "selected" : ""}>Đang làm</option>
                    </select>
                  </td>
                  <td>${editable ? `<button type="button" class="btn-icon-del" title="Xóa dòng" onclick="deleteLogRow('${member.id}', 'subtasks', ${idx})">✕</button>` : "—"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    ` : "";

    return `
      <div class="card card-task-primary">
        <div class="card-header">
          <div>
            <h3><span class="section-step-badge">1</span>Hạng Mục Công Việc Trong Tuần — Theo Dõi Chiến Dịch Ads</h3>
            <p class="subtitle">Thành viên nhập Chi phí, Doanh thu, Mess, Leads &amp; CTR tại các ô xanh; CPL &amp; ROAS tự động tổng hợp xuống dưới</p>
          </div>
          <div class="kpi-header-actions">
            ${weekTag}
            <button type="button" class="btn btn-primary" ${disAttr} onclick="addLogRow('${member.id}', 'campaigns')">+ Thêm chiến dịch</button>
          </div>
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
            <tbody>${campRows}</tbody>
          </table>
          <datalist id="list-ads-ch-${member.id}">
            ${getDynamicOptionsForMember(member.id, "ads_channel").map(ch => `<option value="${escapeHtml(ch)}"></option>`).join("")}
          </datalist>
        </div>
      </div>
      ${subtaskCardHtml}
    `;
  }

  const subtasks = mData.subtasks || [];
  return `
    <div class="card card-task-primary">
      <div class="card-header">
        <div>
          <h3><span class="section-step-badge">1</span>Hạng Mục Công Việc Trong Tuần (Thành viên điền task tại đây)</h3>
          <p class="subtitle">Điền đầu mục công việc tại các ô xanh; số liệu tự động cộng dồn xuống bảng tổng kết KPI bên dưới</p>
        </div>
        <div class="kpi-header-actions">
          ${weekTag}
          <button type="button" class="btn btn-primary" ${disAttr} onclick="addLogRow('${member.id}', 'subtasks')">+ Thêm task công việc</button>
        </div>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Thuộc Task KPI</th>
              <th>Tên đầu mục công việc</th>
              <th>Kênh / Bộ phận</th>
              <th>Ngày thực hiện</th>
              <th>Kết quả / SL</th>
              <th>Trạng thái</th>
              <th>Xóa</th>
            </tr>
          </thead>
          <tbody>
            ${subtasks.map((st, idx) => `
              <tr>
                <td>
                  <select class="table-input input-member-cell" style="min-width:170px" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'kpiId', this.value)">
                    ${buildKpiOptionsHtml(mData.kpis, st.kpiId)}
                  </select>
                </td>
                <td><input id="sub-item-${member.id}-${idx}" type="text" class="table-input input-member-cell" value="${escapeHtml(st.title)}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'title', this.value)" /></td>
                <td><input type="text" class="table-input input-member-cell" value="${escapeHtml(st.channel)}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'channel', this.value)" /></td>
                <td><input type="date" class="table-input input-member-cell" value="${st.date}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'date', this.value)" /></td>
                <td><input type="number" step="any" class="table-input table-input-num input-member-cell" value="${st.qty}" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'qty', this.value)" /></td>
                <td>
                  <select class="table-input input-member-cell" ${disAttr} onchange="updateLogField('${member.id}', 'subtasks', ${idx}, 'status', this.value)">
                    <option value="Hoàn thành" ${st.status === "Hoàn thành" ? "selected" : ""}>Hoàn thành</option>
                    <option value="Đang làm" ${st.status === "Đang làm" ? "selected" : ""}>Đang làm</option>
                  </select>
                </td>
                <td>${editable ? `<button type="button" class="btn-icon-del" title="Xóa dòng" onclick="deleteLogRow('${member.id}', 'subtasks', ${idx})">✕</button>` : "—"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* PHẦN 3 (DƯỚI CÙNG): Bảng tổng hợp chỉ số 4 tuần của từng thành viên (khớp 100% Google Sheet) */
function renderMemberFourWeeksCard(member, editable, disAttr) {
  const weekKeys = ["w1", "w2", "w3", "w4"];
  weekKeys.forEach(wk => {
    if (appState.weeks[wk]) syncWeekMetrics(appState.weeks[wk]);
  });

  const baseKpis = (appState.weeks[currentWeek][member.id] || {}).kpis || [];
  const weekTotals = weekKeys.map(wk => {
    const mW = appState.weeks[wk] && appState.weeks[wk][member.id];
    return mW ? calcMemberScore(mW.kpis) : 0;
  });

  const metricRowsHtml = baseKpis.map(kpiTemplate => {
    const isSynced = kpiTemplate.auto || kpiTemplate.channelAuto || (Number(kpiTemplate.syncedCount) > 0);
    const cellsHtml = weekKeys.map(wk => {
      const mW = appState.weeks[wk] && appState.weeks[wk][member.id];
      const item = mW && mW.kpis.find(k => k.id === kpiTemplate.id || k.name === kpiTemplate.name);
      const val = item ? item.actual : 0;
      const isCur = wk === currentWeek;

      if (isSynced) {
        return `<td class="${isCur ? "active-week-col" : ""}"><strong>${formatNum(val)}</strong></td>`;
      }
      return `
        <td class="${isCur ? "active-week-col" : ""}">
          <input type="number" step="any" class="table-input table-input-num input-member-cell" value="${val}" ${disAttr} onchange="updateSpecificWeekKpiActual('${member.id}', '${wk}', '${kpiTemplate.id}', this.value)" />
        </td>
      `;
    }).join("");

    return `
      <tr>
        <td><strong>${escapeHtml(kpiTemplate.name)}</strong> (${escapeHtml(kpiTemplate.unit)})</td>
        <td><strong>${formatNum(kpiTemplate.target)}</strong></td>
        ${cellsHtml}
      </tr>
    `;
  }).join("");

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h3><span class="section-step-badge">3</span>Bảng Tổng Hợp Chỉ Số 4 Tuần (Tháng 12/2026)</h3>
          <p class="subtitle">Đối chiếu kết quả thực tế qua 4 tuần • Các chỉ số nhập tay theo tuần (ô xanh) có thể chỉnh trực tiếp tại đây</p>
        </div>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Chỉ số theo tuần</th>
              <th>Mục tiêu tuần</th>
              <th class="${currentWeek === "w1" ? "active-week-col" : ""}">Tuần 1 (01/12 - 07/12)</th>
              <th class="${currentWeek === "w2" ? "active-week-col" : ""}">Tuần 2 (08/12 - 14/12)</th>
              <th class="${currentWeek === "w3" ? "active-week-col" : ""}">Tuần 3 (15/12 - 21/12)</th>
              <th class="${currentWeek === "w4" ? "active-week-col" : ""}">Tuần 4 (22/12 - 28/12)</th>
            </tr>
          </thead>
          <tbody>
            ${metricRowsHtml}
            <tr class="summary-row-highlight">
              <td>TỔNG ĐIỂM KPI TUẦN (%)</td>
              <td>100%</td>
              ${weekTotals.map((tot, i) => `<td class="${weekKeys[i] === currentWeek ? "active-week-col" : ""}">${tot}%</td>`).join("")}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

window.updateSpecificWeekKpiActual = function(memberId, weekKey, kpiId, value) {
  if (!canEditMemberTab(memberId)) return;
  const mW = appState.weeks[weekKey] && appState.weeks[weekKey][memberId];
  if (!mW) return;
  const targetItem = mW.kpis.find(k => k.id === kpiId);
  if (targetItem) {
    targetItem.actual = Number(value) || 0;
  }
  renderAll(true);
};

/* Handlers Thêm / Chia nhỏ / Sửa / Xóa Task KPI */
window.addWeeklyKpi = function(memberId) {
  if (!isOwnerOrAdmin()) {
    showToast("Chỉ Quản lý mới có quyền thêm/chỉnh sửa cấu trúc KPI");
    return;
  }
  const kpis = appState.weeks[currentWeek][memberId].kpis;
  const n = kpis.length;
  const initialWeight = Math.max(5, Math.round(100 / (n + 1)));
  const newKpiId = `weekly_${Date.now()}`;

  kpis.push({
    id: newKpiId,
    name: "Đầu mục công việc tuần mới",
    unit: "việc",
    target: 1,
    actual: 0,
    weight: initialWeight,
    auto: false,
    custom: true,
    mode: "higher",
    syncedCount: 0
  });

  const balanced = distributeWeightsTo100(kpis.map(k => k.weight));
  kpis.forEach((k, i) => { k.weight = balanced[i]; });

  pendingFocusId = `kpi-name-${memberId}-${kpis.length - 1}`;
  renderAll(true);
  showToast("Đã thêm Task KPI mới & tự động đồng bộ lên Google Sheet");
};

window.addSubItemForKpi = function(memberId, kpiId) {
  if (!canEditMemberTab(memberId)) return;
  const member = appState.members.find(m => m.id === memberId);
  const mData = appState.weeks[currentWeek][memberId];
  const targetKpi = mData.kpis.find(k => k.id === kpiId);
  const kpiLabel = targetKpi ? targetKpi.name : "Đầu mục công việc";

  if (member.template === "content") {
    mData.posts.push({
      kpiId,
      title: `Đầu mục con — ${kpiLabel}`,
      channel: "Facebook",
      date: "2026-12-07",
      views: kpiId === "posts" ? 0 : 1,
      status: "Đã đăng"
    });
    pendingFocusId = `sub-item-${memberId}-${mData.posts.length - 1}`;
  } else if (member.template === "video") {
    mData.clips.push({
      kpiId,
      title: `Clip / Đầu mục con — ${kpiLabel}`,
      platform: "TikTok",
      duration: "0:45",
      status: "Hoàn thiện",
      views: kpiId === "completed" ? 0 : 1
    });
    pendingFocusId = `sub-item-${memberId}-${mData.clips.length - 1}`;
  } else {
    if (!Array.isArray(mData.subtasks)) mData.subtasks = [];
    mData.subtasks.push({
      kpiId,
      title: `Đầu mục con — ${kpiLabel}`,
      channel: "Marketing",
      date: "2026-12-07",
      qty: 1,
      status: "Hoàn thành"
    });
    pendingFocusId = `sub-item-${memberId}-${mData.subtasks.length - 1}`;
  }

  renderAll(true);
  showToast(`Đã thêm đầu mục chia nhỏ đồng bộ với "${kpiLabel}"`);
};

window.deleteWeeklyKpi = function(memberId, idx) {
  if (!isOwnerOrAdmin()) return;
  const kpis = appState.weeks[currentWeek][memberId].kpis;
  if (kpis.length <= 1) {
    showToast("Cần giữ lại ít nhất 1 hạng mục KPI");
    return;
  }
  const removedId = kpis[idx].id;
  kpis.splice(idx, 1);

  const balanced = distributeWeightsTo100(kpis.map(k => k.weight));
  kpis.forEach((k, i) => { k.weight = balanced[i]; });

  const mData = appState.weeks[currentWeek][memberId];
  if (Array.isArray(mData.subtasks)) {
    mData.subtasks = mData.subtasks.filter(st => st.kpiId !== removedId);
  }

  renderAll(true);
  showToast("Đã xóa Task KPI & cân bằng lại tỷ trọng 100%");
};

window.updateKpiText = function(memberId, idx, field, value) {
  if (!isOwnerOrAdmin()) return;
  appState.weeks[currentWeek][memberId].kpis[idx][field] = value;
  renderAll(true);
};

window.updateKpiField = function(memberId, idx, field, value) {
  const kpis = appState.weeks[currentWeek][memberId].kpis;
  if (field === "weight" || field === "target") {
    if (!isOwnerOrAdmin()) {
      showToast("Chỉ Quản lý mới có quyền điều chỉnh Mục tiêu / Trọng số");
      renderAll(false);
      return;
    }
    if (field === "weight") {
      rebalanceWithFixedIndex(kpis, idx, Number(value) || 0);
    } else {
      kpis[idx].target = Number(value) || 0;
    }
  } else {
    if (!canEditMemberTab(memberId)) return;
    kpis[idx][field] = Number(value) || 0;
  }
  renderAll(true);
};

/* Handlers Bảng Chi Tiết Phía Dưới */
window.addLogRow = function(memberId, listKey) {
  if (!canEditMemberTab(memberId)) return;
  const mData = appState.weeks[currentWeek][memberId];
  if (!Array.isArray(mData[listKey])) mData[listKey] = [];

  if (listKey === "posts") {
    mData.posts.push({ kpiId: "posts", title: "Bài đăng mới", channel: "Facebook", date: "2026-12-07", views: 0, status: "Đã đăng" });
  } else if (listKey === "clips") {
    mData.clips.push({ kpiId: "completed", title: "Clip edit mới", platform: "TikTok", duration: "0:45", status: "Hoàn thiện", views: 0 });
  } else if (listKey === "campaigns") {
    mData.campaigns.push({ name: "Chiến dịch Ads mới", channel: "Facebook Ads", spend: 0, revenue: 0, mess: 0, leads: 0, ctr: 0 });
  } else if (listKey === "subtasks") {
    const defaultKpi = (mData.kpis[mData.kpis.length - 1] || mData.kpis[0] || {}).id || "tasksDone";
    mData.subtasks.push({ kpiId: defaultKpi, title: "Đầu mục công việc mới", channel: "Marketing", date: "2026-12-07", qty: 1, status: "Hoàn thành" });
  }
  renderAll(true);
};

window.updateLogField = function(memberId, listKey, idx, field, value) {
  if (!canEditMemberTab(memberId)) return;
  const numFields = ["views", "spend", "revenue", "mess", "leads", "ctr", "qty"];
  appState.weeks[currentWeek][memberId][listKey][idx][field] = numFields.includes(field)
    ? (Number(value) || 0)
    : value;
  renderAll(true);
};

window.deleteLogRow = function(memberId, listKey, idx) {
  if (!canEditMemberTab(memberId)) return;
  appState.weeks[currentWeek][memberId][listKey].splice(idx, 1);
  renderAll(true);
  showToast("Đã xóa dòng chi tiết & cập nhật Google Sheet");
};

/* Handlers Share, Cloud Sync & Email Login Modal */
window.openLoginModal = function() {
  renderLoginModalContent();
  openModal("modalLogin");
};

window.openShareModal = function() {
  renderShareModalContent();
  openModal("modalShare");
};

window.handleWeekChange = function(val) {
  currentWeek = val;
  renderAll(false);
  showToast(`Đang xem ${WEEK_LABELS[currentWeek]}`);
};

window.handleEmailLoginSubmit = function(e) {
  e.preventDefault();
  const email = document.getElementById("loginEmailInput").value;
  const name = document.getElementById("loginNameInput").value;
  loginWithEmail(email, name);
};

window.handleAddMemberSubmit = function(e) {
  e.preventDefault();
  if (!isOwnerOrAdmin()) {
    showToast("Chỉ Chủ sở hữu / Quản lý mới có quyền thêm thành viên");
    return;
  }
  const email = document.getElementById("memberEmailInput").value.trim().toLowerCase();
  const name = document.getElementById("memberNameInput").value.trim();
  const role = document.getElementById("memberRoleInput").value.trim();
  const template = document.getElementById("memberTemplateInput").value;
  const permission = document.getElementById("memberPermInput").value;
  if (!email || !name || !role) return;

  const existing = appState.members.find(m => m.email.toLowerCase() === email);
  if (existing) {
    existing.name = name;
    existing.role = role;
    existing.permission = permission;
    renderAll(true);
    renderShareModalContent();
    showToast(`Đã cập nhật thông tin & quyền cho ${email}`);
    return;
  }

  const newId = `member_${Date.now()}`;
  const shortRole = role.split("/")[0].trim().slice(0, 18);
  const descMap = {
    content: "Trọng tâm: Số lượng bài đăng tuần, tổng Views quy đổi (× 1.5), ER%, kịch bản và tiến độ xuất bản.",
    video: "Trọng tâm: Số lượng video edit hoàn thiện, điểm Views từng clip (× 1.5), đúng deadline và tỷ lệ duyệt nhanh.",
    ads: "Trọng tâm: Lượng Mess, Leads B2B, tối ưu CPL (thấp hơn mục tiêu là tốt), ROAS và CTR trung bình.",
    general: "Trọng tâm: Hoàn thành các Task KPI phía trên thông qua hệ thống đầu mục chia nhỏ đồng bộ phía dưới."
  };

  appState.members.push({
    id: newId,
    sheetName: name,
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

  document.getElementById("formAddMember").reset();
  renderAll(true);
  renderShareModalContent();
  showToast(`Đã thêm thành viên ${name} (${email}) & đồng bộ sang Google Sheet!`);
};

window.handleGeneralAccessChange = function(val) {
  if (!isOwnerOrAdmin()) return;
  appState.generalAccess = val;
  saveState(true);
  showToast("Đã cập nhật quyền truy cập chung");
};

window.copyShareLink = async function() {
  const baseUrl = window.location.href.split("#")[0];
  const encoded = encodeSharePayload(appState);
  const shareUrl = `${baseUrl}#sync=${encodeURIComponent(encoded)}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast("Đã sao chép link mời thành viên (bao gồm URL kết nối Google Sheet)!");
  } catch (_) {
    prompt("Sao chép đường liên kết bên dưới:", shareUrl);
  }
};

window.downloadSyncJson = function() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `VOIDO_KPI_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Đã tải file sao lưu .json!");
};

window.saveAndPullCloudUrl = async function() {
  const url = document.getElementById("cloudSyncUrlInput").value.trim();
  setActiveCloudUrl(url);
  if (!url) {
    updateSyncStatusUI("local", "● Lưu cục bộ (Chưa gắn Sheet URL)");
    renderShareModalContent();
    showToast("Đã xóa URL kết nối Google Sheet");
    return;
  }
  const ok = await pullFromGoogleSheet(true);
  if (!ok) {
    // Nếu Sheet mới chưa có dữ liệu, đẩy cấu trúc hiện tại lên Sheet
    await pushToGoogleSheet(true);
  }
  renderShareModalContent();
};

window.resetCurrentWeek = function() {
  if (!isOwnerOrAdmin()) {
    showToast("Chỉ Quản lý mới có quyền reset dữ liệu tuần");
    return;
  }
  if (!confirm(`Khôi phục dữ liệu mẫu mặc định cho ${WEEK_LABELS[currentWeek]}?`)) return;
  const weekIdx = Object.keys(WEEK_LABELS).indexOf(currentWeek);
  const offset = weekIdx === 3 ? 0 : Math.max(0, weekIdx);
  appState.members.forEach(m => {
    appState.weeks[currentWeek][m.id] = createMemberWeekData(m.template, offset);
  });
  renderAll(true);
  showToast("Đã khôi phục dữ liệu mẫu cho tuần này");
};

function renderShareModalContent() {
  const adminMode = isOwnerOrAdmin();
  const addForm = document.getElementById("formAddMember");
  if (addForm) {
    addForm.querySelectorAll("input, select, button").forEach(el => {
      el.disabled = !adminMode;
    });
  }

  document.getElementById("generalAccessSelect").value = appState.generalAccess || "link_edit";
  document.getElementById("generalAccessSelect").disabled = !adminMode;

  const activeUrl = getActiveCloudUrl();
  document.getElementById("cloudSyncUrlInput").value = activeUrl;
  const infoEl = document.getElementById("lastSyncInfoText");
  if (infoEl) {
    infoEl.textContent = activeUrl
      ? `Trạng thái: Đã cấu hình URL kết nối Google Sheet${lastCloudSyncTime ? ` • Lần đồng bộ gần nhất: ${lastCloudSyncTime}` : ""}`
      : "Trạng thái: Chưa dán URL Web App từ Google Apps Script.";
  }

  const peopleListEl = document.getElementById("accessPeopleList");
  const ownerRow = `
    <div class="access-person-row">
      <div class="access-person-meta">
        <span class="avatar-circle">Q</span>
        <div>
          <strong>${escapeHtml(appState.owner.name)}</strong>
          <small>${escapeHtml(appState.owner.email)}</small>
        </div>
      </div>
      <span class="rank-pill rank-excellent">Chủ sở hữu</span>
    </div>
  `;

  const memberRows = appState.members.map(m => {
    const initial = (m.name || "U").trim().charAt(0).toUpperCase();
    const permControl = adminMode
      ? `<select class="select-input" style="font-size:0.76rem; padding:5px 8px;" onchange="changeMemberPermission('${m.id}', this.value)">
          <option value="editor" ${m.permission === "editor" ? "selected" : ""}>Người chỉnh sửa</option>
          <option value="admin" ${m.permission === "admin" ? "selected" : ""}>Quản lý</option>
          <option value="viewer" ${m.permission === "viewer" ? "selected" : ""}>Người xem</option>
          ${!m.builtIn ? `<option value="remove">Xóa khỏi nhóm</option>` : ""}
        </select>`
      : `<span class="rank-pill rank-good">${getRoleDisplayLabel(m.permission)}</span>`;

    return `
      <div class="access-person-row">
        <div class="access-person-meta">
          <span class="avatar-circle">${initial}</span>
          <div>
            <strong>${escapeHtml(m.name)} • <span style="color:var(--voido-red)">${escapeHtml(m.role)}</span></strong>
            <small>${escapeHtml(m.email)} • Tab Sheet: ${escapeHtml(m.sheetName || m.name)}</small>
          </div>
        </div>
        ${permControl}
      </div>
    `;
  }).join("");

  peopleListEl.innerHTML = ownerRow + memberRows;
}

window.changeMemberPermission = function(memberId, newVal) {
  if (!isOwnerOrAdmin()) return;
  if (newVal === "remove") {
    const target = appState.members.find(m => m.id === memberId);
    if (!target || target.builtIn) return;
    if (!confirm(`Xóa quyền truy cập của ${target.name} (${target.email})?`)) {
      renderShareModalContent();
      return;
    }
    appState.members = appState.members.filter(m => m.id !== memberId);
    Object.keys(WEEK_LABELS).forEach(wk => delete appState.weeks[wk][memberId]);
    if (activeTab === memberId) activeTab = "overview";
    renderAll(true);
    renderShareModalContent();
    showToast(`Đã xóa ${target.name} khỏi danh sách chia sẻ`);
    return;
  }

  const m = appState.members.find(x => x.id === memberId);
  if (m) {
    m.permission = newVal;
    renderAll(true);
    renderShareModalContent();
    showToast(`Đã cập nhật quyền của ${m.name}: ${getRoleDisplayLabel(newVal)}`);
  }
};

function renderLoginModalContent() {
  document.getElementById("loginEmailInput").value = currentUserEmail;
  document.getElementById("loginNameInput").value = currentUserName;

  const accounts = [
    { email: appState.owner.email, name: appState.owner.name, roleLabel: "Chủ sở hữu (Quản lý)" },
    ...appState.members.map(m => ({
      email: m.email,
      name: `${m.name} (${m.role})`,
      roleLabel: getRoleDisplayLabel(m.permission)
    }))
  ];

  document.getElementById("quickAccountList").innerHTML = accounts.map(acc => {
    const isCurrent = acc.email.toLowerCase() === currentUserEmail.toLowerCase();
    const initial = (acc.name || "U").trim().charAt(0).toUpperCase();
    return `
      <div class="quick-account-item ${isCurrent ? "active-acc" : ""}" onclick="loginWithEmail('${escapeHtml(acc.email)}', '${escapeHtml(acc.name)}')">
        <div class="access-person-meta">
          <span class="avatar-circle">${initial}</span>
          <div>
            <strong>${escapeHtml(acc.name)}</strong>
            <small>${escapeHtml(acc.email)}</small>
          </div>
        </div>
        <span class="rank-pill ${isCurrent ? "rank-excellent" : "rank-good"}">${isCurrent ? "Đang đăng nhập" : acc.roleLabel}</span>
      </div>
    `;
  }).join("");
}

window.loginWithEmail = function(email, displayName = "") {
  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) return;
  currentUserEmail = cleanEmail;
  const matchedMember = appState.members.find(m => m.email.toLowerCase() === cleanEmail);
  if (cleanEmail === appState.owner.email.toLowerCase()) {
    currentUserName = appState.owner.name;
  } else if (matchedMember) {
    currentUserName = matchedMember.name;
  } else {
    currentUserName = displayName.trim() || cleanEmail.split("@")[0];
  }

  localStorage.setItem(LOGIN_EMAIL_KEY, currentUserEmail);
  localStorage.setItem(LOGIN_NAME_KEY, currentUserName);

  if (matchedMember) {
    activeTab = matchedMember.id;
  }

  closeModal("modalLogin");
  renderAll(false);
  showToast(`Đã đăng nhập với email: ${currentUserEmail}`);
};

window.switchTab = function(tabName) {
  activeTab = tabName;
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${tabName}`));
};

window.openModal = function(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("open");
};

window.closeModal = function(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("open");
};

/* Xuất báo cáo CSV chuẩn UTF-8 BOM cho Excel */
window.exportCSV = function() {
  const weekObj = appState.weeks[currentWeek];
  syncWeekMetrics(weekObj);

  const rows = [
    ["VOIDO COFFEE ROASTER — BÁO CÁO KPI MARKETING", WEEK_LABELS[currentWeek]],
    [],
    ["Nhân sự", "Vị trí", "Email", "Hạng mục KPI", "Đơn vị", "Mục tiêu", "Thực tế", "Trọng số (%)", "Hoàn thành (%)", "Điểm quy đổi (%)"]
  ];

  appState.members.forEach(m => {
    const mData = weekObj[m.id];
    mData.kpis.forEach(item => {
      const res = calcKpiItem(item);
      rows.push([m.name, m.role, m.email, item.name, item.unit, item.target, item.actual, item.weight, res.completion, res.weightedScore]);
    });
    rows.push([m.name, m.role, m.email, "TỔNG ĐIỂM KPI", "%", 100, "", 100, "", calcMemberScore(mData.kpis)]);
    rows.push([]);
  });

  const csvContent = "\uFEFF" + rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `VOIDO_KPI_Marketing_${currentWeek}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Đã xuất file CSV thành công!");
};

/* Khởi tạo sự kiện & Tự động đồng bộ 2 chiều với Google Sheet */
document.addEventListener("DOMContentLoaded", () => {
  const savedLogo = localStorage.getItem(LOGO_STORAGE_KEY);
  if (savedLogo) {
    document.getElementById("brandLogo").src = savedLogo;
  }

  const logoUploadEl = document.getElementById("logoUpload");
  if (logoUploadEl) {
    logoUploadEl.addEventListener("change", (e) => {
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
  }

  const syncFileEl = document.getElementById("syncJsonFileInput");
  if (syncFileEl) {
    syncFileEl.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const remote = JSON.parse(ev.target.result);
          appState = mergeTwoStates(appState, remote);
          renderAll(true);
          renderShareModalContent();
          showToast("Đã gộp & đồng bộ dữ liệu thành viên thành công!");
        } catch (_) {
          showToast("File JSON không hợp lệ");
        }
      };
      reader.readAsText(file);
    });
  }

  renderAll(false);

  // Tự động kéo dữ liệu mới nhất từ Google Sheet khi mở app & định kỳ mỗi 25 giây
  if (getActiveCloudUrl()) {
    pullFromGoogleSheet(false);
    setInterval(() => {
      if (!isSyncingNow && document.visibilityState === "visible") {
        pullFromGoogleSheet(false);
      }
    }, 25000);
  } else {
    updateSyncStatusUI("local", "● Lưu cục bộ (Chưa gắn Sheet URL)");
  }
});
