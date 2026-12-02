/**
 * VOIDO COFFEE ROASTER — Google Apps Script Cầu Nối Đồng Bộ 2 Chiều (Chống xung đột dòng & Tự động sinh công thức)
 * Spreadsheet ID: 1uVppseNQxgqNll9yR4hQ0ywkL5MCDONYQH2ceXkmfh4
 *
 * Cơ chế hoạt động:
 * - Khi thành viên thêm/xóa dòng công việc hoặc quản lý thêm/xóa hạng mục KPI trên Web App,
 *   script tự động co giãn đúng số dòng trên Google Sheet, gắn lại toàn bộ công thức (ROUND, COUNTIFS,
 *   SUMIFS, AVERAGEIFS, INDEX/MATCH, MIN, SUM), Data Validation, định dạng màu ô (xanh/đỏ) và cập nhật
 *   toàn bộ tọa độ liên kết trên tab "Tổng quan Team" — hoàn toàn không xảy ra xung đột dòng hay lỗi #REF!.
 *
 * Hướng dẫn cập nhật:
 * 1. Mở Google Sheet -> Tiện ích mở rộng (Extensions) -> Apps Script.
 * 2. Dán toàn bộ mã này vào file Code.gs và nhấn Lưu (Ctrl+S).
 * 3. Nhấn Triển khai (Deploy) -> Quản lý các tệp triển khai (Manage deployments) -> Chỉnh sửa (Edit)
 *    -> Phiên bản (Version): Phiên bản mới (New version) -> Triển khai (Deploy).
 */

const WEEK_LABELS_GS = {
  w1: "Tuần 1 (01/12 - 07/12/2026)",
  w2: "Tuần 2 (08/12 - 14/12/2026)",
  w3: "Tuần 3 (15/12 - 21/12/2026)",
  w4: "Tuần 4 (22/12 - 28/12/2026)"
};

const LABEL_TO_WEEK_KEY = {
  "Tuần 1 (01/12 - 07/12/2026)": "w1",
  "Tuần 2 (08/12 - 14/12/2026)": "w2",
  "Tuần 3 (15/12 - 21/12/2026)": "w3",
  "Tuần 4 (22/12 - 28/12/2026)": "w4"
};

const ALL_WEEK_LABELS_LIST = [
  "Tuần 1 (01/12 - 07/12/2026)",
  "Tuần 2 (08/12 - 14/12/2026)",
  "Tuần 3 (15/12 - 21/12/2026)",
  "Tuần 4 (22/12 - 28/12/2026)"
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("VOIDO KPI Sync")
    .addItem("Đồng bộ lại toàn bộ dòng & công thức", "rebuildAllFormulasFromSheet")
    .addItem("Kiểm tra cấu trúc dữ liệu đồng bộ", "testBuildPullState")
    .addToUi();
}

function testBuildPullState() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const state = buildStateFromSpreadsheet_(ss);
  SpreadsheetApp.getUi().alert("Đã đọc thành công " + state.members.length + " thành viên từ Google Sheet!");
}

function rebuildAllFormulasFromSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const state = buildStateFromSpreadsheet_(ss);
  const overview = findSheetByTrimmedName_(ss, "Tổng quan Team");
  const curLabel = overview ? String(overview.getRange("C4").getValue() || "").trim() : "";
  const activeWk = LABEL_TO_WEEK_KEY[curLabel] || "w1";
  writeStateToSpreadsheet_(ss, state, activeWk);
  SpreadsheetApp.getUi().alert("Đã tái tạo toàn bộ dòng, công thức và liên kết trên Google Sheet!");
}

/**
 * GET: Web App kéo toàn bộ cấu hình & dữ liệu từ Google Sheet (Database Quản lý)
 */
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = buildStateFromSpreadsheet_(ss);
    return jsonResponse_({
      status: "ok",
      source: "google_sheet",
      updatedAt: new Date().toISOString(),
      state: state
    });
  } catch (err) {
    return jsonResponse_({
      status: "error",
      message: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * POST: Web App đẩy dữ liệu nhập liệu của thành viên về Google Sheet (tự động thêm/xóa dòng & sinh công thức)
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);
    const incomingState = payload.state || payload;

    if (!incomingState || !Array.isArray(incomingState.members) || !incomingState.weeks) {
      throw new Error("Payload đồng bộ thiếu members hoặc weeks");
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    writeStateToSpreadsheet_(ss, incomingState, payload.activeWeek || "w1");
    SpreadsheetApp.flush();

    return jsonResponse_({
      status: "ok",
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({
      status: "error",
      message: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function findSheetByTrimmedName_(ss, targetName) {
  const cleanTarget = String(targetName || "").trim().toLowerCase();
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (sheets[i].getName().trim().toLowerCase() === cleanTarget) {
      return sheets[i];
    }
  }
  return null;
}

function inferTemplateFromText_(text) {
  const s = String(text || "").toLowerCase();
  if (s.indexOf("content") !== -1) return "content";
  if (s.indexOf("video") !== -1) return "video";
  if (s.indexOf("ads") !== -1 || s.indexOf("performance") !== -1) return "ads";
  return "general";
}

function inferMemberId_(name, email, template) {
  const em = String(email || "").toLowerCase();
  if (em.indexOf("hanh") !== -1 || (template === "content" && String(name).toLowerCase().indexOf("hạnh") !== -1)) return "hanh";
  if (em.indexOf("anh.video") !== -1 || String(name).toLowerCase().indexOf("hồng anh") !== -1) return "anh";
  if (em.indexOf("huong") !== -1 || String(name).toLowerCase().indexOf("hương") !== -1) return "huong";
  return "member_" + Utilities.base64EncodeWebSafe(em || name).replace(/[^a-zA-Z0-9]/g, "").slice(0, 14);
}

/**
 * Đọc toàn bộ dữ liệu từ Google Sheet thành đối tượng appState cho Web App
 */
function buildStateFromSpreadsheet_(ss) {
  const permSheet = findSheetByTrimmedName_(ss, "Thành viên & Phân quyền");
  let owner = {
    email: "admin@voidocoffee.vn",
    name: "Quản lý Marketing Voido",
    permission: "owner"
  };

  const members = [];
  if (permSheet) {
    const values = permSheet.getDataRange().getValues();
    let headerRow = -1;
    for (let r = 0; r < values.length; r++) {
      if (String(values[r][0]).trim() === "Họ và tên" && String(values[r][2]).trim() === "Email đăng nhập") {
        headerRow = r;
        break;
      }
    }
    if (headerRow !== -1) {
      for (let r = headerRow + 1; r < values.length; r++) {
        const name = String(values[r][0] || "").trim();
        const role = String(values[r][1] || "").trim();
        const email = String(values[r][2] || "").trim().toLowerCase();
        const permRaw = String(values[r][3] || "").trim().toLowerCase();
        const templateRaw = String(values[r][4] || "").trim();
        const tabName = String(values[r][5] || "").trim();
        const desc = String(values[r][6] || "").trim();

        if (!name || !email) continue;
        if (name.indexOf("Quy tắc") === 0) break;

        if (permRaw.indexOf("owner") !== -1 || permRaw.indexOf("chủ sở hữu") !== -1) {
          owner = { email: email, name: name, permission: "owner" };
          continue;
        }

        const template = inferTemplateFromText_(templateRaw + " " + role);
        const id = inferMemberId_(name, email, template);
        const permission = permRaw.indexOf("quản lý") !== -1 || permRaw.indexOf("admin") !== -1
          ? "admin"
          : (permRaw.indexOf("xem") !== -1 || permRaw.indexOf("viewer") !== -1 ? "viewer" : "editor");

        members.push({
          id: id,
          sheetName: tabName || name,
          name: name,
          shortRole: role.split("/")[0].trim().slice(0, 18),
          role: role,
          email: email,
          permission: permission,
          template: template,
          description: desc || "Theo dõi KPI tuần & đồng bộ trực tiếp với Google Sheet.",
          builtIn: (id === "hanh" || id === "anh" || id === "huong")
        });
      }
    }
  }

  const weeks = { w1: {}, w2: {}, w3: {}, w4: {} };
  members.forEach(m => {
    const sheet = findSheetByTrimmedName_(ss, m.sheetName) || findSheetByTrimmedName_(ss, m.name);
    const parsedByWeek = parseMemberSheet_(sheet, m.template);
    Object.keys(WEEK_LABELS_GS).forEach(wk => {
      weeks[wk][m.id] = parsedByWeek[wk];
    });
  });

  return {
    version: "v7_sheet_sync",
    updatedAt: new Date().toISOString(),
    owner: owner,
    generalAccess: "link_edit",
    members: members,
    weeks: weeks
  };
}

function parseMemberSheet_(sheet, template) {
  const result = {
    w1: { kpis: [], posts: [], clips: [], campaigns: [], subtasks: [] },
    w2: { kpis: [], posts: [], clips: [], campaigns: [], subtasks: [] },
    w3: { kpis: [], posts: [], clips: [], campaigns: [], subtasks: [] },
    w4: { kpis: [], posts: [], clips: [], campaigns: [], subtasks: [] }
  };
  if (!sheet) return result;

  const values = sheet.getDataRange().getValues();
  const formulas = sheet.getDataRange().getFormulas();

  let kpiHeaderIdx = -1;
  let weeklyHeaderIdx = -1;
  let logHeaderIdx = -1;

  for (let r = 0; r < values.length; r++) {
    const colA = String(values[r][0] || "").trim();
    const colB = String(values[r][1] || "").trim();
    if (colA === "Hạng mục KPI" && colB === "Đơn vị") kpiHeaderIdx = r;
    if (colA === "Chỉ số theo tuần" && colB === "Mục tiêu tuần") weeklyHeaderIdx = r;
    if (colA === "Tuần" && (colB === "Thuộc Task KPI" || colB === "Tên chiến dịch")) logHeaderIdx = r;
  }

  // 1. Đọc bảng KPI có trọng số
  const baseKpis = [];
  if (kpiHeaderIdx !== -1) {
    for (let r = kpiHeaderIdx + 1; r < values.length; r++) {
      const kName = String(values[r][0] || "").trim();
      if (!kName || kName === "TỔNG ĐIỂM KPI" || kName.indexOf("3.") === 0 || kName.indexOf("BẢNG") === 0) break;

      const unit = String(values[r][1] || "").trim();
      const dir = String(values[r][2] || "").trim();
      const targetRaw = Number(values[r][3]) || 0;
      const actualRaw = Number(values[r][4]) || 0;
      const weightRaw = Number(values[r][5]) || 0;
      const weightPct = weightRaw <= 1 ? Math.round(weightRaw * 100) : Math.round(weightRaw);
      const id = mapKpiNameToId_(kName, template, r);
      const isAuto = isCoreAutoKpi_(id, template);

      // Chuẩn hóa giá trị % (trên Sheet lưu 0.045 -> Web App dùng 4.5)
      const target = (unit === "%" && targetRaw > 0 && targetRaw <= 1) ? +(targetRaw * 100).toFixed(2) : targetRaw;
      const actualVal = (unit === "%" && actualRaw > 0 && actualRaw <= 1) ? +(actualRaw * 100).toFixed(2) : actualRaw;

      baseKpis.push({
        id: id,
        name: kName,
        unit: unit,
        target: target,
        actual: actualVal,
        weight: weightPct,
        auto: isAuto,
        custom: id.indexOf("weekly_") === 0,
        mode: dir === "<= Mục tiêu" ? "lower" : "higher"
      });
    }
  }

  // 2. Đọc bảng tổng hợp 4 tuần để lấy số liệu thực tế thủ công từng tuần w1..w4
  const weeklyManualMap = { w1: {}, w2: {}, w3: {}, w4: {} };
  if (weeklyHeaderIdx !== -1) {
    for (let r = weeklyHeaderIdx + 1; r < values.length; r++) {
      const label = String(values[r][0] || "").trim();
      if (!label || label === "TỔNG ĐIỂM KPI TUẦN (%)" || label.indexOf("BẢNG") === 0) break;
      weeklyManualMap.w1[label] = Number(values[r][2]) || 0;
      weeklyManualMap.w2[label] = Number(values[r][3]) || 0;
      weeklyManualMap.w3[label] = Number(values[r][4]) || 0;
      weeklyManualMap.w4[label] = Number(values[r][5]) || 0;
    }
  }

  Object.keys(WEEK_LABELS_GS).forEach(wk => {
    result[wk].kpis = baseKpis.map(k => {
      const copy = JSON.parse(JSON.stringify(k));
      if (!copy.auto) {
        Object.keys(weeklyManualMap[wk]).forEach(wLabel => {
          if (
            wLabel.indexOf(copy.name) === 0 ||
            (copy.id === "er" && wLabel.indexOf("ER") !== -1) ||
            (copy.id === "scripts" && wLabel.indexOf("Kịch bản") !== -1) ||
            (copy.id === "ontime" && wLabel.indexOf("tiến độ") !== -1) ||
            (copy.id === "deadline" && wLabel.indexOf("deadline") !== -1) ||
            (copy.id === "firstPass" && wLabel.indexOf("duyệt ngay") !== -1)
          ) {
            const rawV = weeklyManualMap[wk][wLabel];
            copy.actual = (copy.unit === "%" && rawV > 0 && rawV <= 1) ? +(rawV * 100).toFixed(2) : rawV;
          }
        });
      }
      return copy;
    });
  });

  // 3. Đọc bảng Hạng mục công việc trong tuần (Phần 1 ở trên cùng)
  if (logHeaderIdx !== -1) {
    for (let r = logHeaderIdx + 1; r < values.length; r++) {
      const weekStr = String(values[r][0] || "").trim();
      if (weekStr.indexOf("2.") === 0 || weekStr.indexOf("BẢNG TỔNG KẾT") === 0) break;
      const wk = LABEL_TO_WEEK_KEY[weekStr];
      if (!wk) continue;

      if (template === "content") {
        const kpiName = String(values[r][1] || "").trim();
        const title = String(values[r][2] || "").trim();
        if (!title) continue;
        const matchedKpi = baseKpis.find(k => k.name === kpiName);
        result[wk].posts.push({
          kpiId: matchedKpi ? matchedKpi.id : "posts",
          title: title,
          channel: String(values[r][3] || "Facebook").trim(),
          date: formatSheetDate_(values[r][4]),
          views: Number(values[r][5]) || 0,
          status: String(values[r][7] || "Đã đăng").trim()
        });
      } else if (template === "video") {
        const kpiName = String(values[r][1] || "").trim();
        const title = String(values[r][2] || "").trim();
        if (!title) continue;
        const matchedKpi = baseKpis.find(k => k.name === kpiName);
        result[wk].clips.push({
          kpiId: matchedKpi ? matchedKpi.id : "completed",
          title: title,
          platform: String(values[r][3] || "TikTok").trim(),
          status: String(values[r][4] || "Hoàn thiện").trim(),
          views: Number(values[r][5]) || 0,
          duration: formatDurationVal_(values[r][7])
        });
      } else if (template === "ads") {
        const campName = String(values[r][1] || "").trim();
        if (!campName) continue;
        const ctrRaw = Number(values[r][8]) || 0;
        const ctrVal = (ctrRaw > 0 && ctrRaw <= 1) ? +(ctrRaw * 100).toFixed(2) : ctrRaw;
        result[wk].campaigns.push({
          name: campName,
          channel: String(values[r][2] || "Facebook Ads").trim(),
          spend: Number(values[r][3]) || 0,
          revenue: Number(values[r][4]) || 0,
          mess: Number(values[r][5]) || 0,
          leads: Number(values[r][6]) || 0,
          ctr: ctrVal
        });
      } else {
        const kpiName = String(values[r][1] || "").trim();
        const title = String(values[r][2] || "").trim();
        if (!title) continue;
        const matchedKpi = baseKpis.find(k => k.name === kpiName);
        result[wk].subtasks.push({
          kpiId: matchedKpi ? matchedKpi.id : "tasksDone",
          title: title,
          channel: String(values[r][3] || "Marketing").trim(),
          date: formatSheetDate_(values[r][4]),
          qty: Number(values[r][5]) || 1,
          status: String(values[r][7] || "Hoàn thành").trim()
        });
      }
    }
  }

  return result;
}


function detectAdsChannelKpiRuleGs_(kpi, logRows) {
  const nameLower = String(kpi.name || "").toLowerCase().trim();
  if (!nameLower) return null;

  const stopWords = { ads: 1, "quảng": 1, "cáo": 1, "kênh": 1, channel: 1, marketing: 1, campaign: 1, "chiến": 1, "dịch": 1 };
  const candidates = {};
  ["shopee", "tiktok", "facebook", "google", "zalo", "lazada", "youtube", "instagram"].forEach(function(kw) {
    candidates[kw] = kw.charAt(0).toUpperCase() + kw.slice(1);
  });

  (logRows || []).forEach(function(item) {
    const ch = String(item.channel || "").trim();
    if (!ch) return;
    const chLower = ch.toLowerCase();
    candidates[chLower] = ch;
    chLower.split(/[\s\-_/]+/).forEach(function(tok) {
      if (tok.length >= 3 && !stopWords[tok]) {
        candidates[tok] = tok.charAt(0).toUpperCase() + tok.slice(1);
      }
    });
  });

  const keys = Object.keys(candidates).sort(function(a, b) { return b.length - a.length; });
  let matchedKw = null;
  let displayKw = null;
  for (let i = 0; i < keys.length; i++) {
    if (nameLower.indexOf(keys[i]) !== -1) {
      matchedKw = keys[i];
      displayKw = candidates[keys[i]];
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

  return { keyword: matchedKw, displayKeyword: displayKw, metric: metric };
}

function isCoreAutoKpi_(id, template) {
  if (template === "content") return id === "posts" || id === "views15";
  if (template === "video") return id === "completed" || id === "clipViews15";
  if (template === "ads") return ["mess", "leads", "cpl", "roas", "ctr"].indexOf(id) !== -1;
  return id === "tasksDone";
}

function mapKpiNameToId_(name, template, rowIdx) {
  const n = String(name || "").toLowerCase();
  if (template === "content") {
    if (n.indexOf("bài đăng") !== -1) return "posts";
    if (n.indexOf("views") !== -1) return "views15";
    if (n.indexOf("tương tác") !== -1 || n.indexOf("er") !== -1) return "er";
    if (n.indexOf("kịch bản") !== -1) return "scripts";
    if (n.indexOf("tiến độ") !== -1) return "ontime";
  } else if (template === "video") {
    if (n.indexOf("hoàn thiện") !== -1) return "completed";
    if (n.indexOf("views") !== -1) return "clipViews15";
    if (n.indexOf("deadline") !== -1) return "deadline";
    if (n.indexOf("duyệt ngay") !== -1) return "firstPass";
  } else if (template === "ads") {
    if (n.indexOf("mess") !== -1) return "mess";
    if (n.indexOf("leads") !== -1 && n.indexOf("cpl") === -1) return "leads";
    if (n.indexOf("cpl") !== -1 || n.indexOf("chi phí") !== -1) return "cpl";
    if (n.indexOf("roas") !== -1) return "roas";
    if (n.indexOf("ctr") !== -1) return "ctr";
  } else if (n.indexOf("hoàn thành") !== -1) {
    return "tasksDone";
  }
  return "weekly_sheet_" + rowIdx;
}

function formatSheetDate_(val) {
  if (!val) return "2026-12-01";
  if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return String(val).trim();
}

function formatDurationVal_(val) {
  if (!val) return "0:45";
  if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "mm:ss");
  }
  return String(val).trim();
}

/**
 * Ghi dữ liệu từ Web App vào Google Sheet:
 * Tự động thêm/xóa dòng ở Phần 1, tự động sinh toàn bộ công thức & cập nhật liên kết trên "Tổng quan Team".
 */
function writeStateToSpreadsheet_(ss, state, activeWeekKey) {
  const overviewSheet = findSheetByTrimmedName_(ss, "Tổng quan Team");
  if (overviewSheet && WEEK_LABELS_GS[activeWeekKey]) {
    overviewSheet.getRange("C4").setValue(WEEK_LABELS_GS[activeWeekKey]);
  }

  // 1. Cập nhật danh sách thành viên trong "Thành viên & Phân quyền"
  const permSheet = findSheetByTrimmedName_(ss, "Thành viên & Phân quyền");
  if (permSheet) {
    const values = permSheet.getDataRange().getValues();
    let headerRow = -1;
    for (let r = 0; r < values.length; r++) {
      if (String(values[r][0]).trim() === "Họ và tên" && String(values[r][2]).trim() === "Email đăng nhập") {
        headerRow = r;
        break;
      }
    }
    if (headerRow !== -1) {
      const existingEmails = {};
      for (let r = headerRow + 1; r < values.length; r++) {
        const em = String(values[r][2] || "").trim().toLowerCase();
        if (em) existingEmails[em] = r + 1;
      }
      state.members.forEach(m => {
        const em = String(m.email || "").trim().toLowerCase();
        if (!em) return;
        const permLabel = m.permission === "admin"
          ? "Quản lý (Admin)"
          : (m.permission === "viewer" ? "Người xem (Viewer)" : "Chỉnh sửa (Editor)");

        if (existingEmails[em]) {
          const rowIdx = existingEmails[em];
          permSheet.getRange(rowIdx, 1, 1, 7).setValues([[
            m.name,
            m.role,
            m.email,
            permLabel,
            m.template,
            m.sheetName || m.name,
            m.description || ""
          ]]);
        } else {
          let insertRow = headerRow + 2;
          for (let r = headerRow + 1; r < values.length; r++) {
            if (String(values[r][0]).trim().indexOf("Quy tắc") === 0 || !String(values[r][0]).trim()) {
              insertRow = r + 1;
              break;
            }
          }
          permSheet.insertRowBefore(insertRow);
          const newRange = permSheet.getRange(insertRow, 1, 1, 7);
          newRange.setValues([[
            m.name,
            m.role,
            m.email,
            permLabel,
            m.template,
            m.sheetName || m.name,
            m.description || ""
          ]]);
          newRange.setFontFamily("Montserrat").setFontSize(10).setBackground("#FFFFFF");
        }
      });
    }
  }

  // 2. Tái dựng hoàn chỉnh từng tab nhân sự (Phần 1: Task tuần -> Phần 2: KPI trọng số -> Phần 3: Tổng hợp 4 tuần)
  const memberCoordsMap = {};
  state.members.forEach(member => {
    const tabTitle = member.sheetName || member.name;
    let sheet = findSheetByTrimmedName_(ss, tabTitle) || findSheetByTrimmedName_(ss, member.name);
    if (!sheet) {
      sheet = ss.insertSheet(tabTitle);
    }
    memberCoordsMap[member.id] = rebuildMemberSheetWithFormulas_(sheet, member, state.weeks, activeWeekKey);
  });

  // 3. Cập nhật toàn bộ công thức liên kết trên tab "Tổng quan Team" theo đúng tọa độ mới
  if (overviewSheet) {
    updateOverviewTeamLinks_(overviewSheet, state.members, memberCoordsMap);
  }
}

/**
 * Tái dựng toàn bộ 3 phần trên tab nhân sự:
 * - Tự động co giãn đúng số dòng task (không bao giờ xung đột dòng)
 * - Tự động viết công thức tính toán từng dòng & công thức tổng hợp (không bao giờ lỗi #REF!)
 * - Tự động gắn Data Validation, Conditional Formatting & tô màu ô Thành viên (#F0F7FF) / Quản lý (#FFF1F2)
 */
function rebuildMemberSheetWithFormulas_(sheet, member, weeksObj, activeWeekKey) {
  const maxCol = member.template === "ads" ? 9 : 8;
  const activeWeekData = (weeksObj[activeWeekKey] && weeksObj[activeWeekKey][member.id]) || createFallbackWeekData_(member.template);
  const kpis = Array.isArray(activeWeekData.kpis) && activeWeekData.kpis.length > 0
    ? activeWeekData.kpis
    : createFallbackWeekData_(member.template).kpis;

  // Chuẩn hóa giá trị % để lưu đúng định dạng phần trăm trên Google Sheet (vd: 4.5% -> 0.045)
  const normVal = (val, unit) => {
    const num = Number(val) || 0;
    return unit === "%" ? num / 100 : num;
  };

  // Xóa toàn bộ nội dung, merge cũ và validation cũ để dựng sạch sẽ 100% không xung đột
  const prevMaxRows = Math.max(sheet.getMaxRows(), 60);
  const prevMaxCols = Math.max(sheet.getMaxColumns(), 10);
  const fullRange = sheet.getRange(1, 1, prevMaxRows, prevMaxCols);
  fullRange.breakApart();
  fullRange.clearContent();
  fullRange.clearFormat();
  fullRange.clearDataValidations();

  // --- BANNER (Hàng 1 - 2) ---
  sheet.getRange(1, 1, 1, maxCol).merge()
    .setValue("VOIDO COFFEE ROASTER — " + member.name.toUpperCase() + " (" + member.role.toUpperCase() + ")")
    .setBackground("#A30000").setFontColor("#FFFFFF").setFontFamily("Montserrat").setFontSize(13).setFontWeight("bold")
    .setVerticalAlignment("middle");
  sheet.setRowHeight(1, 34);

  sheet.getRange(2, 1, 1, maxCol).merge()
    .setValue("Email: " + member.email + " • Điền task công việc trong tuần ở bảng trên cùng; các bảng KPI phía dưới tự động tổng hợp")
    .setBackground("#7A0000").setFontColor("#FFFFFF").setFontFamily("Montserrat").setFontSize(9.5)
    .setVerticalAlignment("middle");
  sheet.setRowHeight(2, 24);
  sheet.setRowHeight(3, 12);

  // --- THANH KỲ ĐÁNH GIÁ & ĐIỂM TỔNG (Hàng 4) ---
  // Tạm tính vị trí kpiTotalRow trước để gắn công thức F4 / G4
  // Thu thập toàn bộ dòng công việc 4 tuần (Phần 1)
  const kpiNameById = {};
  kpis.forEach(k => { kpiNameById[k.id] = k.name; });

  const logRows = [];
  ["w1", "w2", "w3", "w4"].forEach(wk => {
    const wLabel = WEEK_LABELS_GS[wk];
    const wData = (weeksObj[wk] && weeksObj[wk][member.id]) || {};

    if (member.template === "content") {
      const posts = Array.isArray(wData.posts) ? wData.posts : [];
      posts.forEach(p => {
        logRows.push({
          week: wLabel,
          kpiName: kpiNameById[p.kpiId] || kpis[0].name,
          title: p.title || "",
          channel: p.channel || "Facebook",
          date: p.date || "2026-12-01",
          views: Number(p.views) || 0,
          status: p.status || "Đã đăng"
        });
      });
    } else if (member.template === "video") {
      const clips = Array.isArray(wData.clips) ? wData.clips : [];
      clips.forEach(c => {
        logRows.push({
          week: wLabel,
          kpiName: kpiNameById[c.kpiId] || kpis[0].name,
          title: c.title || "",
          platform: c.platform || "TikTok",
          status: c.status || "Hoàn thiện",
          views: Number(c.views) || 0,
          duration: c.duration || "0:45"
        });
      });
    } else if (member.template === "ads") {
      const camps = Array.isArray(wData.campaigns) ? wData.campaigns : [];
      camps.forEach(c => {
        logRows.push({
          week: wLabel,
          name: c.name || "",
          channel: c.channel || "Facebook Ads",
          spend: Number(c.spend) || 0,
          revenue: Number(c.revenue) || 0,
          mess: Number(c.mess) || 0,
          leads: Number(c.leads) || 0,
          ctr: (Number(c.ctr) || 0) / 100
        });
      });
    } else {
      const subtasks = Array.isArray(wData.subtasks) ? wData.subtasks : [];
      subtasks.forEach(st => {
        logRows.push({
          week: wLabel,
          kpiName: kpiNameById[st.kpiId] || kpis[0].name,
          title: st.title || "",
          channel: st.channel || "Marketing",
          date: st.date || "2026-12-01",
          qty: Number(st.qty) || 1,
          status: st.status || "Hoàn thành"
        });
      });
    }
  });

  // Đảm bảo luôn có ít nhất 1 dòng trống mẫu nếu chưa có task nào
  if (logRows.length === 0) {
    if (member.template === "content") {
      logRows.push({ week: WEEK_LABELS_GS.w1, kpiName: kpis[0].name, title: "Bài đăng mới", channel: "Facebook", date: "2026-12-01", views: 0, status: "Đã đăng" });
    } else if (member.template === "video") {
      logRows.push({ week: WEEK_LABELS_GS.w1, kpiName: kpis[0].name, title: "Clip mới", platform: "TikTok", status: "Hoàn thiện", views: 0, duration: "0:45" });
    } else if (member.template === "ads") {
      logRows.push({ week: WEEK_LABELS_GS.w1, name: "Chiến dịch mới", channel: "Facebook Ads", spend: 0, revenue: 0, mess: 0, leads: 0, ctr: 0 });
    } else {
      logRows.push({ week: WEEK_LABELS_GS.w1, kpiName: kpis[0].name, title: "Đầu việc mới", channel: "Marketing", date: "2026-12-01", qty: 1, status: "Hoàn thành" });
    }
  }

  // Tính toán chính xác toàn bộ tọa độ động của 3 phần
  const sec1BannerRow = 6;
  const sec1HeaderRow = 7;
  const logStartRow = 8;
  const logEndRow = logStartRow + logRows.length - 1;

  const sec2BannerRow = logEndRow + 2;
  const sec2HeaderRow = sec2BannerRow + 1;
  const kpiStartRow = sec2HeaderRow + 1;
  const kpiEndRow = kpiStartRow + kpis.length - 1;
  const kpiTotalRow = kpiEndRow + 1;

  const sec3BannerRow = kpiTotalRow + 2;
  const sec3HeaderRow = sec3BannerRow + 1;
  const sec3StartRow = sec3HeaderRow + 1;
  const sec3EndRow = sec3StartRow + kpis.length - 1;
  const sec3TotalRow = sec3EndRow + 1;

  // Render Row 4 (Control & Score Bar)
  sheet.setRowHeight(4, 28);
  sheet.getRange(4, 1, 1, 2).merge().setValue("Kỳ đánh giá chi tiết:")
    .setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setBackground("#F8F7F6").setVerticalAlignment("middle");
  sheet.getRange(4, 3).setFormula("='Tổng quan Team'!C4")
    .setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setFontColor("#A30000").setBackground("#FDF2F2").setVerticalAlignment("middle");

  if (member.template === "ads") {
    sheet.getRange(4, 4, 1, 2).merge().setValue("🟦 Xanh = Thành viên điền | 🟥 Đỏ = Quản lý chỉnh")
      .setFontFamily("Montserrat").setFontSize(9).setFontColor("#6B6260").setVerticalAlignment("middle");
    sheet.getRange(4, 6).setValue("Tổng điểm KPI kỳ đang xem:")
      .setFontFamily("Montserrat").setFontSize(9.5).setFontWeight("bold").setHorizontalAlignment("right").setVerticalAlignment("middle");
    sheet.getRange(4, 7).setFormula("=H" + kpiTotalRow)
      .setFontFamily("Montserrat").setFontSize(11).setFontWeight("bold").setFontColor("#A30000").setNumberFormat("0.0%").setHorizontalAlignment("center").setVerticalAlignment("middle");
    sheet.getRange(4, 8, 1, 2).merge().setFormula('=IF(G4>=1,"Xuất sắc",IF(G4>=0.85,"Tốt",IF(G4>=0.7,"Đạt","Cần cải thiện")))')
      .setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");
  } else {
    sheet.getRange(4, 4).setValue("🟦 Xanh = Thành viên điền | 🟥 Đỏ = Quản lý chỉnh")
      .setFontFamily("Montserrat").setFontSize(9).setFontColor("#6B6260").setVerticalAlignment("middle");
    sheet.getRange(4, 5).setValue("Tổng điểm KPI kỳ đang xem:")
      .setFontFamily("Montserrat").setFontSize(9.5).setFontWeight("bold").setHorizontalAlignment("right").setVerticalAlignment("middle");
    sheet.getRange(4, 6).setFormula("=H" + kpiTotalRow)
      .setFontFamily("Montserrat").setFontSize(11).setFontWeight("bold").setFontColor("#A30000").setNumberFormat("0.0%").setHorizontalAlignment("center").setVerticalAlignment("middle");
    sheet.getRange(4, 7, 1, 2).merge().setFormula('=IF(F4>=1,"Xuất sắc",IF(F4>=0.85,"Tốt",IF(F4>=0.7,"Đạt","Cần cải thiện")))')
      .setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");
  }

  // =========================================================================
  // PHẦN 1 (TRÊN CÙNG): BẢNG HẠNG MỤC CÔNG VIỆC TRONG TUẦN
  // =========================================================================
  const sec1Title = member.template === "content"
    ? "1. HẠNG MỤC CÔNG VIỆC TRONG TUẦN — NHẬT KÝ BÀI ĐĂNG & TASK CONTENT (THÀNH VIÊN ĐIỀN TẠI ĐÂY)"
    : (member.template === "video"
      ? "1. HẠNG MỤC CÔNG VIỆC TRONG TUẦN — THEO DÕI CLIP-BY-CLIP (THÀNH VIÊN ĐIỀN TẠI ĐÂY)"
      : (member.template === "ads"
        ? "1. HẠNG MỤC CÔNG VIỆC TRONG TUẦN — THEO DÕI CHIẾN DỊCH ADS (THÀNH VIÊN ĐIỀN TẠI ĐÂY)"
        : "1. HẠNG MỤC CÔNG VIỆC TRONG TUẦN — CHI TIẾT ĐẦU MỤC CÔNG VIỆC (THÀNH VIÊN ĐIỀN TẠI ĐÂY)"));

  sheet.getRange(sec1BannerRow, 1, 1, maxCol).merge().setValue(sec1Title)
    .setBackground("#A30000").setFontColor("#FFFFFF").setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setVerticalAlignment("middle");
  sheet.setRowHeight(sec1BannerRow, 28);

  const sec1Headers = member.template === "content"
    ? ["Tuần", "Thuộc Task KPI", "Tiêu đề bài đăng / Nội dung công việc", "Kênh", "Ngày đăng", "Views / SL", "Điểm Views (× 1.5)", "Trạng thái"]
    : (member.template === "video"
      ? ["Tuần", "Thuộc Task KPI", "Tên Clip / Chủ đề", "Nền tảng", "Trạng thái", "Views thực tế", "Điểm Views (× 1.5)", "Thời lượng"]
      : (member.template === "ads"
        ? ["Tuần", "Tên chiến dịch", "Kênh Ads", "Chi phí (VNĐ)", "Doanh thu (VNĐ)", "Mess", "Leads", "CPL (VNĐ)", "CTR (%)"]
        : ["Tuần", "Thuộc Task KPI", "Tên đầu mục công việc", "Kênh / Bộ phận", "Ngày thực hiện", "Kết quả / SL", "SL Hoàn thành", "Trạng thái"]));

  sheet.getRange(sec1HeaderRow, 1, 1, maxCol).setValues([sec1Headers])
    .setBackground("#FDF2F2").setFontColor("#A30000").setFontFamily("Montserrat").setFontSize(9.5).setFontWeight("bold").setVerticalAlignment("middle");
  sheet.setRowHeight(sec1HeaderRow, 26);

  const sec1Matrix = logRows.map((item, idx) => {
    const r = logStartRow + idx;
    if (member.template === "content") {
      return [item.week, item.kpiName, item.title, item.channel, item.date, item.views, "=ROUND(F" + r + "*1.5,0)", item.status];
    }
    if (member.template === "video") {
      return [item.week, item.kpiName, item.title, item.platform, item.status, item.views, "=ROUND(F" + r + "*1.5,0)", item.duration];
    }
    if (member.template === "ads") {
      return [item.week, item.name, item.channel, item.spend, item.revenue, item.mess, item.leads, "=IF(G" + r + ">0,ROUND(D" + r + "/G" + r + ",0),0)", item.ctr];
    }
    return [item.week, item.kpiName, item.title, item.channel, item.date, item.qty, '=IF(H' + r + '="Hoàn thành",F' + r + ',0)', item.status];
  });

  const sec1DataRange = sheet.getRange(logStartRow, 1, logRows.length, maxCol);
  sec1DataRange.setValues(sec1Matrix)
    .setFontFamily("Montserrat").setFontSize(10).setFontColor("#1F1B1A")
    .setBackground("#F0F7FF")
    .setBorder(true, true, true, true, true, true, "#D6E4F0", SpreadsheetApp.BorderStyle.SOLID);

  // Định dạng riêng cột công thức & số trong Phần 1
  if (member.template === "content" || member.template === "video" || member.template === "general") {
    sheet.getRange(logStartRow, 6, logRows.length, 2).setNumberFormat("#,##0");
    sheet.getRange(logStartRow, 7, logRows.length, 1).setBackground("#F8F7F6").setFontWeight("bold").setFontColor("#A30000");
    if (member.template !== "video") {
      sheet.getRange(logStartRow, 5, logRows.length, 1).setNumberFormat("yyyy-mm-dd");
    }
  } else if (member.template === "ads") {
    sheet.getRange(logStartRow, 4, logRows.length, 5).setNumberFormat("#,##0");
    sheet.getRange(logStartRow, 8, logRows.length, 1).setBackground("#F8F7F6").setFontWeight("bold").setFontColor("#A30000");
    sheet.getRange(logStartRow, 9, logRows.length, 1).setNumberFormat("0.0%");
  }

  // Gắn Data Validation cho Phần 1
  const weekRule = SpreadsheetApp.newDataValidation().requireValueInList(ALL_WEEK_LABELS_LIST, true).setAllowInvalid(true).build();
  sheet.getRange(logStartRow, 1, logRows.length, 1).setDataValidation(weekRule);

  if (member.template === "content") {
    const kpiRefRule = SpreadsheetApp.newDataValidation().requireValueInRange(sheet.getRange(kpiStartRow, 1, kpis.length, 1), true).setAllowInvalid(true).build();
    const chList = ["Facebook", "TikTok", "Zalo OA", "Website", "YouTube", "Threads"];
    logRows.forEach(function(lr) { if (lr.channel && chList.indexOf(lr.channel) === -1) chList.push(lr.channel); });
    const chRule = SpreadsheetApp.newDataValidation().requireValueInList(chList, true).setAllowInvalid(true).build();
    const stRule = SpreadsheetApp.newDataValidation().requireValueInList(["Đã đăng", "Đang duyệt"], true).setAllowInvalid(true).build();
    sheet.getRange(logStartRow, 2, logRows.length, 1).setDataValidation(kpiRefRule);
    sheet.getRange(logStartRow, 4, logRows.length, 1).setDataValidation(chRule);
    sheet.getRange(logStartRow, 8, logRows.length, 1).setDataValidation(stRule);
  } else if (member.template === "video") {
    const kpiRefRule = SpreadsheetApp.newDataValidation().requireValueInRange(sheet.getRange(kpiStartRow, 1, kpis.length, 1), true).setAllowInvalid(true).build();
    const plList = ["TikTok", "Reels", "Shorts", "YouTube"];
    logRows.forEach(function(lr) { if (lr.platform && plList.indexOf(lr.platform) === -1) plList.push(lr.platform); });
    const plRule = SpreadsheetApp.newDataValidation().requireValueInList(plList, true).setAllowInvalid(true).build();
    const stRule = SpreadsheetApp.newDataValidation().requireValueInList(["Hoàn thiện", "Đang sửa", "Đang edit"], true).setAllowInvalid(true).build();
    sheet.getRange(logStartRow, 2, logRows.length, 1).setDataValidation(kpiRefRule);
    sheet.getRange(logStartRow, 4, logRows.length, 1).setDataValidation(plRule);
    sheet.getRange(logStartRow, 5, logRows.length, 1).setDataValidation(stRule);
  } else if (member.template === "ads") {
    const chList = ["Facebook Ads", "TikTok Ads", "Google Ads", "Zalo Ads", "Shopee Ads"];
    logRows.forEach(function(lr) { if (lr.channel && chList.indexOf(lr.channel) === -1) chList.push(lr.channel); });
    const chRule = SpreadsheetApp.newDataValidation().requireValueInList(chList, true).setAllowInvalid(true).build();
    sheet.getRange(logStartRow, 3, logRows.length, 1).setDataValidation(chRule);
  } else {
    const kpiRefRule = SpreadsheetApp.newDataValidation().requireValueInRange(sheet.getRange(kpiStartRow, 1, kpis.length, 1), true).setAllowInvalid(true).build();
    const stRule = SpreadsheetApp.newDataValidation().requireValueInList(["Hoàn thành", "Đang làm"], true).setAllowInvalid(true).build();
    sheet.getRange(logStartRow, 2, logRows.length, 1).setDataValidation(kpiRefRule);
    sheet.getRange(logStartRow, 8, logRows.length, 1).setDataValidation(stRule);
  }

  // =========================================================================
  // PHẦN 2 (GIỮA): BẢNG TỔNG KẾT CHẤM ĐIỂM KPI CÓ TRỌNG SỐ
  // =========================================================================
  sheet.getRange(sec2BannerRow, 1, 1, 8).merge()
    .setValue("2. BẢNG TỔNG KẾT CHẤM ĐIỂM KPI CÓ TRỌNG SỐ (TỰ ĐỘNG TỔNG HỢP TỪ BẢNG CÔNG VIỆC PHÍA TRÊN)")
    .setBackground("#A30000").setFontColor("#FFFFFF").setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setVerticalAlignment("middle");
  sheet.setRowHeight(sec2BannerRow, 28);

  const sec2Headers = ["Hạng mục KPI", "Đơn vị", "Chiều đánh giá", "Mục tiêu (QL)", "Thực tế", "Trọng số % (QL)", "Hoàn thành (%)", "Điểm quy đổi (%)"];
  sheet.getRange(sec2HeaderRow, 1, 1, 8).setValues([sec2Headers])
    .setBackground("#FDF2F2").setFontColor("#A30000").setFontFamily("Montserrat").setFontSize(9.5).setFontWeight("bold").setVerticalAlignment("middle");
  sheet.setRowHeight(sec2HeaderRow, 26);

  // Xác định hàng của "leads" nếu là Ads để tính CPL
  let leadsKpiRow = kpiStartRow + 1;
  kpis.forEach((k, idx) => {
    if (k.id === "leads") leadsKpiRow = kpiStartRow + idx;
  });

  const sec2Matrix = kpis.map((k, idx) => {
    const r = kpiStartRow + idx;
    const sec3Row = sec3StartRow + idx;
    const dirStr = k.mode === "lower" ? "<= Mục tiêu" : ">= Mục tiêu";
    const targetSheetVal = normVal(k.target, k.unit);
    const weightSheetVal = (Number(k.weight) || 0) / 100;

    let actualFormula = "";
    if (member.template === "content") {
      if (k.id === "posts") {
        actualFormula = '=COUNTIFS($A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ',$H$' + logStartRow + ':$H$' + logEndRow + ',"Đã đăng")';
      } else if (k.id === "views15") {
        actualFormula = '=ROUND(SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)*1.5,0)';
      } else {
        actualFormula = '=IF(COUNTIFS($B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ')>0,COUNTIFS($A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ',$H$' + logStartRow + ':$H$' + logEndRow + ',"Đã đăng"),INDEX(C' + sec3Row + ':F' + sec3Row + ',1,MATCH($C$4,$C$' + sec3HeaderRow + ':$F$' + sec3HeaderRow + ',0)))';
      }
    } else if (member.template === "video") {
      if (k.id === "completed") {
        actualFormula = '=COUNTIFS($A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ',$E$' + logStartRow + ':$E$' + logEndRow + ',"Hoàn thiện")';
      } else if (k.id === "clipViews15") {
        actualFormula = '=ROUND(SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)*1.5,0)';
      } else {
        actualFormula = '=IF(COUNTIFS($B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ')>0,COUNTIFS($A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ',$E$' + logStartRow + ':$E$' + logEndRow + ',"Hoàn thiện"),INDEX(C' + sec3Row + ':F' + sec3Row + ',1,MATCH($C$4,$C$' + sec3HeaderRow + ':$F$' + sec3HeaderRow + ',0)))';
      }
    } else if (member.template === "ads") {
      if (k.id === "mess") {
        actualFormula = '=SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)';
      } else if (k.id === "leads") {
        actualFormula = '=SUMIFS($G$' + logStartRow + ':$G$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)';
      } else if (k.id === "cpl") {
        actualFormula = '=IF(E' + leadsKpiRow + '>0,ROUND(SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)/E' + leadsKpiRow + ',0),0)';
      } else if (k.id === "roas") {
        actualFormula = '=IF(SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)>0,ROUND(SUMIFS($E$' + logStartRow + ':$E$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4)/SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4),2),0)';
      } else if (k.id === "ctr") {
        actualFormula = '=IFERROR(AVERAGEIFS($I$' + logStartRow + ':$I$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4),0)';
      } else {
        const chRule = detectAdsChannelKpiRuleGs_(k, logRows);
        if (chRule) {
          const pat = '"*' + chRule.displayKeyword.replace(/"/g, "") + '*"';
          if (chRule.metric === "revenue") {
            actualFormula = '=SUMIFS($E$' + logStartRow + ':$E$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + ')';
          } else if (chRule.metric === "spend") {
            actualFormula = '=SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + ')';
          } else if (chRule.metric === "mess") {
            actualFormula = '=SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + ')';
          } else if (chRule.metric === "leads") {
            actualFormula = '=SUMIFS($G$' + logStartRow + ':$G$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + ')';
          } else if (chRule.metric === "ctr") {
            actualFormula = '=IFERROR(AVERAGEIFS($I$' + logStartRow + ':$I$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + '),0)';
          } else if (chRule.metric === "roas") {
            actualFormula = '=IF(SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + ')>0,ROUND(SUMIFS($E$' + logStartRow + ':$E$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + ')/SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat + '),2),0)';
          } else {
            actualFormula = '=INDEX(C' + sec3Row + ':F' + sec3Row + ',1,MATCH($C$4,$C$' + sec3HeaderRow + ':$F$' + sec3HeaderRow + ',0))';
          }
        } else {
          actualFormula = '=INDEX(C' + sec3Row + ':F' + sec3Row + ',1,MATCH($C$4,$C$' + sec3HeaderRow + ':$F$' + sec3HeaderRow + ',0))';
        }
      }
    } else {
      actualFormula = '=IF(COUNTIFS($B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + ')>0,SUMIFS($G$' + logStartRow + ':$G$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',$C$4,$B$' + logStartRow + ':$B$' + logEndRow + ',A' + r + '),INDEX(C' + sec3Row + ':F' + sec3Row + ',1,MATCH($C$4,$C$' + sec3HeaderRow + ':$F$' + sec3HeaderRow + ',0)))';
    }

    const compFormula = '=IF(D' + r + '>0,IF(C' + r + '="<= Mục tiêu",IF(E' + r + '>0,D' + r + '/E' + r + ',0),E' + r + '/D' + r + '),0)';
    const scoreFormula = '=MIN(G' + r + ',1.5)*F' + r;

    return [k.name, k.unit, dirStr, targetSheetVal, actualFormula, weightSheetVal, compFormula, scoreFormula];
  });

  const sec2Range = sheet.getRange(kpiStartRow, 1, kpis.length, 8);
  sec2Range.setValues(sec2Matrix)
    .setFontFamily("Montserrat").setFontSize(10).setFontColor("#1F1B1A")
    .setBackground("#FFFFFF")
    .setBorder(true, true, true, true, true, true, "#E8E3E1", SpreadsheetApp.BorderStyle.SOLID);

  sheet.getRange(kpiStartRow, 1, kpis.length, 1).setFontWeight("bold");
  // Tô màu đỏ nhạt (#FFF1F2) cho ô tham số Mục tiêu & Trọng số của Quản lý
  sheet.getRange(kpiStartRow, 4, kpis.length, 1).setBackground("#FFF1F2").setFontColor("#7A0000").setFontWeight("bold");
  sheet.getRange(kpiStartRow, 6, kpis.length, 1).setBackground("#FFF1F2").setFontColor("#7A0000").setFontWeight("bold").setNumberFormat("0.0%");
  sheet.getRange(kpiStartRow, 5, kpis.length, 1).setFontWeight("bold").setFontColor("#A30000");
  sheet.getRange(kpiStartRow, 7, kpis.length, 2).setNumberFormat("0.0%");
  sheet.getRange(kpiStartRow, 8, kpis.length, 1).setFontWeight("bold").setFontColor("#A30000");

  // Định dạng số từng dòng KPI theo đơn vị
  kpis.forEach((k, idx) => {
    const r = kpiStartRow + idx;
    const fmt = k.unit === "%" ? "0.0%" : (k.unit === "x" ? '0.00"x"' : "#,##0");
    sheet.getRange(r, 4).setNumberFormat(fmt);
    sheet.getRange(r, 5).setNumberFormat(fmt);
  });

  // Hàng Tổng kết KPI (kpiTotalRow)
  sheet.getRange(kpiTotalRow, 1, 1, 8).setValues([[
    "TỔNG ĐIỂM KPI", "%", "", "", "", "=SUM(F" + kpiStartRow + ":F" + kpiEndRow + ")", "", "=SUM(H" + kpiStartRow + ":H" + kpiEndRow + ")"
  ]])
    .setBackground("#FDF2F2").setFontColor("#A30000").setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold")
    .setBorder(true, true, true, true, true, true, "#F2CACA", SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(kpiTotalRow, 6).setNumberFormat("0.0%");
  sheet.getRange(kpiTotalRow, 8).setNumberFormat("0.0%");

  // =========================================================================
  // PHẦN 3 (DƯỚI CÙNG): BẢNG TỔNG HỢP CHỈ SỐ 4 TUẦN (THÁNG 12/2026)
  // =========================================================================
  sheet.getRange(sec3BannerRow, 1, 1, 6).merge()
    .setValue("3. BẢNG TỔNG HỢP CHỈ SỐ 4 TUẦN (THÁNG 12/2026)")
    .setBackground("#A30000").setFontColor("#FFFFFF").setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold").setVerticalAlignment("middle");
  sheet.setRowHeight(sec3BannerRow, 28);

  const sec3Headers = ["Chỉ số theo tuần", "Mục tiêu tuần"].concat(ALL_WEEK_LABELS_LIST);
  sheet.getRange(sec3HeaderRow, 1, 1, 6).setValues([sec3Headers])
    .setBackground("#FDF2F2").setFontColor("#A30000").setFontFamily("Montserrat").setFontSize(9.5).setFontWeight("bold").setVerticalAlignment("middle");
  sheet.setRowHeight(sec3HeaderRow, 26);

  const weekOrder = ["w1", "w2", "w3", "w4"];
  let sec3LeadsRow = sec3StartRow + 1;
  kpis.forEach((k, idx) => {
    if (k.id === "leads") sec3LeadsRow = sec3StartRow + idx;
  });

  const sec3Matrix = kpis.map((k, idx) => {
    const kpiRow = kpiStartRow + idx;
    const rowLabel = k.name + " (" + k.unit + ")";
    const targetRef = "=D" + kpiRow;

    const weekCells = weekOrder.map((wk, wIdx) => {
      const colLetter = String.fromCharCode(67 + wIdx); // C, D, E, F
      const headerCell = colLetter + "$" + sec3HeaderRow;

      if (member.template === "content") {
        if (k.id === "posts") {
          return '=COUNTIFS($A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$B$' + logStartRow + ':$B$' + logEndRow + ',$A$' + kpiRow + ',$H$' + logStartRow + ':$H$' + logEndRow + ',"Đã đăng")';
        }
        if (k.id === "views15") {
          return '=ROUND(SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')*1.5,0)';
        }
      } else if (member.template === "video") {
        if (k.id === "completed") {
          return '=COUNTIFS($A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$B$' + logStartRow + ':$B$' + logEndRow + ',$A$' + kpiRow + ',$E$' + logStartRow + ':$E$' + logEndRow + ',"Hoàn thiện")';
        }
        if (k.id === "clipViews15") {
          return '=ROUND(SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')*1.5,0)';
        }
      } else if (member.template === "ads") {
        if (k.id === "mess") {
          return '=SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')';
        }
        if (k.id === "leads") {
          return '=SUMIFS($G$' + logStartRow + ':$G$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')';
        }
        if (k.id === "cpl") {
          return '=IF(' + colLetter + sec3LeadsRow + '>0,ROUND(SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')/' + colLetter + sec3LeadsRow + ',0),0)';
        }
        if (k.id === "roas") {
          return '=IF(SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')>0,ROUND(SUMIFS($E$' + logStartRow + ':$E$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ')/SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + '),2),0)';
        }
        if (k.id === "ctr") {
          return '=IFERROR(AVERAGEIFS($I$' + logStartRow + ':$I$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + '),0)';
        }
        const chRule3 = detectAdsChannelKpiRuleGs_(k, logRows);
        if (chRule3) {
          const pat3 = '"*' + chRule3.displayKeyword.replace(/"/g, "") + '*"';
          if (chRule3.metric === "revenue") {
            return '=SUMIFS($E$' + logStartRow + ':$E$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + ')';
          }
          if (chRule3.metric === "spend") {
            return '=SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + ')';
          }
          if (chRule3.metric === "mess") {
            return '=SUMIFS($F$' + logStartRow + ':$F$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + ')';
          }
          if (chRule3.metric === "leads") {
            return '=SUMIFS($G$' + logStartRow + ':$G$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + ')';
          }
          if (chRule3.metric === "ctr") {
            return '=IFERROR(AVERAGEIFS($I$' + logStartRow + ':$I$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + '),0)';
          }
          if (chRule3.metric === "roas") {
            return '=IF(SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + ')>0,ROUND(SUMIFS($E$' + logStartRow + ':$E$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + ')/SUMIFS($D$' + logStartRow + ':$D$' + logEndRow + ',$A$' + logStartRow + ':$A$' + logEndRow + ',' + headerCell + ',$C$' + logStartRow + ':$C$' + logEndRow + ',' + pat3 + '),2),0)';
          }
        }
      }

      // Giá trị nhập tay theo tuần (hoặc đếm sub-task nếu có)
      const wData = (weeksObj[wk] && weeksObj[wk][member.id]) || {};
      const wKpi = Array.isArray(wData.kpis) ? wData.kpis.find(x => x.id === k.id || x.name === k.name) : null;
      const val = wKpi ? wKpi.actual : k.actual;
      return normVal(val, k.unit);
    });

    return [rowLabel, targetRef].concat(weekCells);
  });

  const sec3Range = sheet.getRange(sec3StartRow, 1, kpis.length, 6);
  sec3Range.setValues(sec3Matrix)
    .setFontFamily("Montserrat").setFontSize(10).setFontColor("#1F1B1A")
    .setBackground("#FFFFFF")
    .setBorder(true, true, true, true, true, true, "#E8E3E1", SpreadsheetApp.BorderStyle.SOLID);

  sheet.getRange(sec3StartRow, 1, kpis.length, 1).setFontWeight("bold");
  kpis.forEach((k, idx) => {
    const r = sec3StartRow + idx;
    const fmt = k.unit === "%" ? "0.0%" : (k.unit === "x" ? '0.00"x"' : "#,##0");
    sheet.getRange(r, 2, 1, 5).setNumberFormat(fmt);
    const isAutoKpiRow = isCoreAutoKpi_(k.id, member.template) || (member.template === "ads" && Boolean(detectAdsChannelKpiRuleGs_(k, logRows)));
    if (!isAutoKpiRow) {
      sheet.getRange(r, 3, 1, 4).setBackground("#F0F7FF");
    }
  });

  // Hàng TỔNG ĐIỂM KPI TUẦN (%) ở cuối Phần 3
  const weekTotalFormulas = weekOrder.map((wk, wIdx) => {
    const colLetter = String.fromCharCode(67 + wIdx);
    const terms = kpis.map((k, idx) => {
      const kpiRow = kpiStartRow + idx;
      const s3Row = sec3StartRow + idx;
      const ratioExpr = k.mode === "lower"
        ? "IF(" + colLetter + s3Row + ">0,$B" + s3Row + "/" + colLetter + s3Row + ",0)"
        : "IF($B" + s3Row + ">0," + colLetter + s3Row + "/$B" + s3Row + ",0)";
      return "MIN(" + ratioExpr + ",1.5)*$F$" + kpiRow;
    });
    return "=" + terms.join("+");
  });

  sheet.getRange(sec3TotalRow, 1, 1, 6).setValues([
    ["TỔNG ĐIỂM KPI TUẦN (%)", 1].concat(weekTotalFormulas)
  ])
    .setBackground("#FDF2F2").setFontColor("#A30000").setFontFamily("Montserrat").setFontSize(10).setFontWeight("bold")
    .setBorder(true, true, true, true, true, true, "#F2CACA", SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(sec3TotalRow, 2, 1, 5).setNumberFormat("0.0%");

  // Auto-resize cột cho dễ nhìn
  const colWidths = member.template === "ads"
    ? [230, 290, 140, 130, 140, 110, 110, 120, 100]
    : [230, 250, 320, 130, 130, 130, 150, 135];
  colWidths.forEach((w, i) => sheet.setColumnWidth(i + 1, w));

  // Trả về tọa độ chính xác để "Tổng quan Team" liên kết động
  const coords = {
    sheetName: sheet.getName(),
    kpiStartRow: kpiStartRow,
    kpiEndRow: kpiEndRow,
    kpiTotalRow: kpiTotalRow,
    sec3TotalRow: sec3TotalRow
  };
  kpis.forEach((k, idx) => {
    coords[k.id + "Row"] = kpiStartRow + idx;
  });
  return coords;
}

/**
 * Cập nhật tự động toàn bộ công thức liên kết trên tab "Tổng quan Team"
 * để khi số dòng trên các tab nhân sự thay đổi, Tổng quan Team luôn trỏ đúng ô 100%
 */
function updateOverviewTeamLinks_(overviewSheet, members, coordsMap) {
  const hanh = coordsMap["hanh"];
  const anh = coordsMap["anh"];
  const huong = coordsMap["huong"];

  if (hanh && anh) {
    const hPosts = "'Hồng Hạnh'!E" + (hanh.postsRow || hanh.kpiStartRow);
    const hViews = "'Hồng Hạnh'!E" + (hanh.views15Row || (hanh.kpiStartRow + 1));
    const aClips = "'Hồng Anh'!E" + (anh.completedRow || anh.kpiStartRow);
    const aViews = "'Hồng Anh'!E" + (anh.clipViews15Row || (anh.kpiStartRow + 1));

    // Thẻ 2: Tổng Điểm Views (× 1.5)
    overviewSheet.getRange("D7").setFormula("=" + hViews + "+" + aViews);
    overviewSheet.getRange("D8").setFormula('="Content: "&TEXT(' + hViews + ',"#,##0")&" • Video: "&TEXT(' + aViews + ',"#,##0")');

    // Thẻ 4: Sản Phẩm Hoàn Thiện
    overviewSheet.getRange("H7").setFormula("=" + hPosts + "+" + aClips);
    overviewSheet.getRange("H8").setFormula('="Bài đăng: "&' + hPosts + '&" bài • Video: "&' + aClips + '&" clip"');
  }

  if (huong) {
    const uMess = "'Thùy Hương'!E" + (huong.messRow || huong.kpiStartRow);
    const uLeads = "'Thùy Hương'!E" + (huong.leadsRow || (huong.kpiStartRow + 1));
    const uCpl = "'Thùy Hương'!E" + (huong.cplRow || (huong.kpiStartRow + 2));
    const uRoas = "'Thùy Hương'!E" + (huong.roasRow || (huong.kpiStartRow + 3));

    // Thẻ 3: Hiệu Quả Ads (Mess / Leads)
    overviewSheet.getRange("F7").setFormula("=" + uMess + '&" Mess / "&' + uLeads + '&" Leads"');
    overviewSheet.getRange("F8").setFormula('="CPL: "&TEXT(' + uCpl + ',"#,##0")&" VNĐ • ROAS: "&TEXT(' + uRoas + ',"0.00")&"x"');
  }

  // Cập nhật Bảng Xếp Hạng Hiệu Suất Tuần (Hàng 12 - 14) & Bảng Tổng Hợp 4 Tuần (Hàng 18 - 20)
  if (hanh) {
    const hPosts = "'Hồng Hạnh'!E" + (hanh.postsRow || hanh.kpiStartRow);
    const hViews = "'Hồng Hạnh'!E" + (hanh.views15Row || (hanh.kpiStartRow + 1));
    overviewSheet.getRange("D12").setFormula('="Bài đăng: "&' + hPosts + '&" • Views (×1.5): "&TEXT(' + hViews + ',"#,##0")');
    overviewSheet.getRange("E12").setFormula("='Hồng Hạnh'!H" + hanh.kpiTotalRow);
    overviewSheet.getRange("G12").setFormula('=IF(ROUND(\'Hồng Hạnh\'!F' + hanh.kpiTotalRow + ',2)=1,"Đạt chuẩn 100%","Lệch trọng số ("&TEXT(\'Hồng Hạnh\'!F' + hanh.kpiTotalRow + ',"0%")&")")');
    ["C", "D", "E", "F"].forEach(col => {
      overviewSheet.getRange(col + "18").setFormula("='Hồng Hạnh'!" + col + hanh.sec3TotalRow);
    });
  }

  if (anh) {
    const aClips = "'Hồng Anh'!E" + (anh.completedRow || anh.kpiStartRow);
    const aViews = "'Hồng Anh'!E" + (anh.clipViews15Row || (anh.kpiStartRow + 1));
    overviewSheet.getRange("D13").setFormula('="Video: "&' + aClips + '&" • Views (×1.5): "&TEXT(' + aViews + ',"#,##0")');
    overviewSheet.getRange("E13").setFormula("='Hồng Anh'!H" + anh.kpiTotalRow);
    overviewSheet.getRange("G13").setFormula('=IF(ROUND(\'Hồng Anh\'!F' + anh.kpiTotalRow + ',2)=1,"Đạt chuẩn 100%","Lệch trọng số ("&TEXT(\'Hồng Anh\'!F' + anh.kpiTotalRow + ',"0%")&")")');
    ["C", "D", "E", "F"].forEach(col => {
      overviewSheet.getRange(col + "19").setFormula("='Hồng Anh'!" + col + anh.sec3TotalRow);
    });
  }

  if (huong) {
    const uMess = "'Thùy Hương'!E" + (huong.messRow || huong.kpiStartRow);
    const uLeads = "'Thùy Hương'!E" + (huong.leadsRow || (huong.kpiStartRow + 1));
    const uCpl = "'Thùy Hương'!E" + (huong.cplRow || (huong.kpiStartRow + 2));
    overviewSheet.getRange("D14").setFormula('="Mess: "&' + uMess + '&" • Leads: "&' + uLeads + '&" • CPL: "&TEXT(' + uCpl + ',"#,##0")&"đ"');
    overviewSheet.getRange("E14").setFormula("='Thùy Hương'!H" + huong.kpiTotalRow);
    overviewSheet.getRange("G14").setFormula('=IF(ROUND(\'Thùy Hương\'!F' + huong.kpiTotalRow + ',2)=1,"Đạt chuẩn 100%","Lệch trọng số ("&TEXT(\'Thùy Hương\'!F' + huong.kpiTotalRow + ',"0%")&")")');
    ["C", "D", "E", "F"].forEach(col => {
      overviewSheet.getRange(col + "20").setFormula("='Thùy Hương'!" + col + huong.sec3TotalRow);
    });
  }
}

function createFallbackWeekData_(template) {
  if (template === "video") {
    return {
      kpis: [
        { id: "completed", name: "Số lượng video edit hoàn thiện", unit: "video", target: 8, actual: 0, weight: 35, mode: "higher" },
        { id: "clipViews15", name: "Tổng điểm Views theo từng clip (× 1.5)", unit: "điểm", target: 60000, actual: 0, weight: 40, mode: "higher" },
        { id: "deadline", name: "Tỷ lệ bàn giao clip đúng deadline", unit: "%", target: 95, actual: 95, weight: 15, mode: "higher" },
        { id: "firstPass", name: "Tỷ lệ duyệt ngay (≤ 2 vòng chỉnh sửa)", unit: "%", target: 85, actual: 88, weight: 10, mode: "higher" }
      ],
      clips: []
    };
  }
  if (template === "ads") {
    return {
      kpis: [
        { id: "mess", name: "Số lượng Tin nhắn (Mess) khách hỏi sỉ", unit: "mess", target: 180, actual: 0, weight: 25, mode: "higher" },
        { id: "leads", name: "Số lượng Leads chủ quán chất lượng", unit: "leads", target: 60, actual: 0, weight: 30, mode: "higher" },
        { id: "cpl", name: "Chi phí trung bình trên 1 Lead (CPL)", unit: "VNĐ", target: 85000, actual: 0, weight: 20, mode: "lower" },
        { id: "roas", name: "Tỷ suất hoàn vốn quảng cáo (ROAS)", unit: "x", target: 4.0, actual: 0, weight: 15, mode: "higher" },
        { id: "ctr", name: "Tỷ lệ nhấp quảng cáo trung bình (CTR)", unit: "%", target: 2.2, actual: 0, weight: 10, mode: "higher" }
      ],
      campaigns: []
    };
  }
  return {
    kpis: [
      { id: "posts", name: "Số lượng bài đăng trong tuần", unit: "bài", target: 10, actual: 0, weight: 25, mode: "higher" },
      { id: "views15", name: "Tổng lượng Views quy đổi (× 1.5)", unit: "điểm", target: 45000, actual: 0, weight: 35, mode: "higher" },
      { id: "er", name: "Tỷ lệ tương tác trung bình (ER)", unit: "%", target: 4.5, actual: 4.8, weight: 15, mode: "higher" },
      { id: "scripts", name: "Kịch bản video / bài PR B2B hoàn thiện", unit: "kịch bản", target: 5, actual: 5, weight: 15, mode: "higher" },
      { id: "ontime", name: "Tỷ lệ đăng bài đúng tiến độ kế hoạch", unit: "%", target: 95, actual: 96, weight: 10, mode: "higher" }
    ],
    posts: []
  };
}
