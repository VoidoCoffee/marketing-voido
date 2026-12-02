/**
 * VOIDO COFFEE ROASTER — Google Apps Script Cầu Nối Đồng Bộ 2 Chiều
 * Spreadsheet ID: 1uVppseNQxgqNll9yR4hQ0ywkL5MCDONYQH2ceXkmfh4
 *
 * Cơ chế hoạt động:
 * - Google Sheet là Database của Quản lý (tùy chỉnh mục tiêu, trọng số, thêm đầu mục KPI, thêm thành viên).
 * - Web App (marketing-voido.netlify.app) là giao diện để Thành viên nhập liệu công việc hàng ngày và đổ thẳng về Google Sheet.
 *
 * Hướng dẫn triển khai:
 * 1. Mở Google Sheet -> Tiện ích mở rộng (Extensions) -> Apps Script.
 * 2. Dán toàn bộ mã này vào file Code.gs và nhấn Lưu (Ctrl+S).
 * 3. Nhấn Triển khai (Deploy) -> Tùy chọn triển khai mới (New deployment) -> Loại: Ứng dụng web (Web app).
 *    - Thực thi dưới dạng (Execute as): Tôi (Me)
 *    - Người có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 4. Sao chép URL Web App (/exec) và dán vào nút "Kết nối Sheet & Team" trên Web App (hoặc DEFAULT_SHEET_SYNC_URL trong js/data.js).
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

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("VOIDO KPI Sync")
    .addItem("Kiểm tra cấu trúc dữ liệu đồng bộ", "testBuildPullState")
    .addToUi();
}

function testBuildPullState() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const state = buildStateFromSpreadsheet_(ss);
  Logger.log(JSON.stringify(state));
  SpreadsheetApp.getUi().alert("Đã đọc thành công " + state.members.length + " thành viên từ Google Sheet!");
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
 * POST: Web App đẩy dữ liệu nhập liệu của thành viên về Google Sheet
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);
    const incomingState = payload.state || payload;

    if (!incomingState || !Array.isArray(incomingState.members) || !incomingState.weeks) {
      throw new Error("Payload đồng bộ thiếu members hoặc weeks");
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    writeStateToSpreadsheet_(ss, incomingState, payload.activeWeek || "w1");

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
  if (em.indexOf("hanh") !== -1 || template === "content" && String(name).toLowerCase().indexOf("hạnh") !== -1) return "hanh";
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

  // 1. Đọc bảng KPI có trọng số (Hạng mục, Đơn vị, Chiều đánh giá, Mục tiêu, Thực tế, Trọng số %)
  const baseKpis = [];
  if (kpiHeaderIdx !== -1) {
    for (let r = kpiHeaderIdx + 1; r < values.length; r++) {
      const kName = String(values[r][0] || "").trim();
      if (!kName || kName === "TỔNG ĐIỂM KPI" || kName.indexOf("2.") === 0 || kName.indexOf("BẢNG") === 0) break;

      const unit = String(values[r][1] || "").trim();
      const dir = String(values[r][2] || "").trim();
      const target = Number(values[r][3]) || 0;
      const actualVal = Number(values[r][4]) || 0;
      const weightRaw = Number(values[r][5]) || 0;
      const weightPct = weightRaw <= 1 ? Math.round(weightRaw * 100) : Math.round(weightRaw);
      const hasFormula = Boolean(formulas[r][4]);
      const id = mapKpiNameToId_(kName, template, r);

      baseKpis.push({
        id: id,
        name: kName,
        unit: unit,
        target: target,
        actual: actualVal,
        weight: weightPct,
        auto: hasFormula,
        custom: id.indexOf("weekly_") === 0,
        mode: dir === "<= Mục tiêu" ? "lower" : "higher"
      });
    }
  }

  // 2. Đọc bảng tổng hợp 4 tuần để lấy số liệu thực tế thủ công cho từng tuần w1..w4
  const weeklyManualMap = { w1: {}, w2: {}, w3: {}, w4: {} };
  if (weeklyHeaderIdx !== -1) {
    for (let r = weeklyHeaderIdx + 1; r < values.length; r++) {
      const label = String(values[r][0] || "").trim();
      if (!label || label === "TỔNG ĐIỂM KPI TUẦN (%)" || label.indexOf("3.") === 0 || label.indexOf("NHẬT KÝ") === 0 || label.indexOf("THEO DÕI") === 0 || label.indexOf("BẢNG") === 0) break;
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
        // Khớp theo từ khóa chỉ số tuần
        Object.keys(weeklyManualMap[wk]).forEach(wLabel => {
          if (
            (copy.id === "er" && wLabel.indexOf("ER") !== -1) ||
            (copy.id === "scripts" && wLabel.indexOf("Kịch bản") !== -1) ||
            (copy.id === "ontime" && wLabel.indexOf("tiến độ") !== -1) ||
            (copy.id === "deadline" && wLabel.indexOf("deadline") !== -1) ||
            (copy.id === "firstPass" && wLabel.indexOf("duyệt ngay") !== -1)
          ) {
            copy.actual = weeklyManualMap[wk][wLabel];
          }
        });
      }
      return copy;
    });
  });

  // 3. Đọc bảng chi tiết phía dưới theo từng tuần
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
        result[wk].campaigns.push({
          name: campName,
          channel: String(values[r][2] || "Facebook Ads").trim(),
          spend: Number(values[r][3]) || 0,
          revenue: Number(values[r][4]) || 0,
          mess: Number(values[r][5]) || 0,
          leads: Number(values[r][6]) || 0,
          ctr: Number(values[r][8]) || 0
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
 * Ghi dữ liệu nhập liệu từ Web App vào Google Sheet mà vẫn giữ nguyên công thức & định dạng
 */
function writeStateToSpreadsheet_(ss, state, activeWeekKey) {
  // 1. Cập nhật kỳ báo cáo đang xem trên Tổng quan Team nếu có
  const overviewSheet = findSheetByTrimmedName_(ss, "Tổng quan Team");
  if (overviewSheet && WEEK_LABELS_GS[activeWeekKey]) {
    overviewSheet.getRange("C4").setValue(WEEK_LABELS_GS[activeWeekKey]);
  }

  // 2. Cập nhật bảng Thành viên & Phân quyền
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
        if (!em || existingEmails[em]) return;
        // Chèn thêm thành viên mới trước dòng "Quy tắc / Hướng dẫn"
        let insertRow = headerRow + 2;
        for (let r = headerRow + 1; r < values.length; r++) {
          if (String(values[r][0]).trim().indexOf("Quy tắc") === 0 || !String(values[r][0]).trim()) {
            insertRow = r + 1;
            break;
          }
        }
        permSheet.insertRowBefore(insertRow);
        const permLabel = m.permission === "admin" ? "Quản lý (Admin)" : (m.permission === "viewer" ? "Người xem (Viewer)" : "Chỉnh sửa (Editor)");
        permSheet.getRange(insertRow, 1, 1, 7).setValues([[
          m.name,
          m.role,
          m.email,
          permLabel,
          m.template,
          m.sheetName || m.name,
          m.description || ""
        ]]);
      });
    }
  }

  // 3. Cập nhật dữ liệu từng nhân sự
  state.members.forEach(member => {
    let sheet = findSheetByTrimmedName_(ss, member.sheetName) || findSheetByTrimmedName_(ss, member.name);
    if (!sheet) {
      // Nếu là thành viên mới chưa có tab, nhân bản từ tab Hồng Hạnh
      const templateSheet = findSheetByTrimmedName_(ss, "Hồng Hạnh");
      if (templateSheet) {
        sheet = templateSheet.copyTo(ss);
        sheet.setName(member.sheetName || member.name);
        sheet.getRange("A1").setValue("VOIDO COFFEE ROASTER — " + member.name.toUpperCase() + " (" + member.role.toUpperCase() + ")");
        sheet.getRange("A2").setValue("Email: " + member.email + " • " + (member.description || ""));
      }
    }
    if (!sheet) return;
    writeMemberSheetData_(sheet, member, state.weeks, activeWeekKey);
  });
}

function writeMemberSheetData_(sheet, member, weeksObj, activeWeekKey) {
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

  const activeWeekData = (weeksObj[activeWeekKey] && weeksObj[activeWeekKey][member.id]) || null;

  // A. Cập nhật Mục tiêu, Trọng số & Thực tế thủ công trên Bảng KPI (nếu không phải ô công thức)
  if (kpiHeaderIdx !== -1 && activeWeekData && Array.isArray(activeWeekData.kpis)) {
    for (let r = kpiHeaderIdx + 1; r < values.length; r++) {
      const kName = String(values[r][0] || "").trim();
      if (!kName || kName === "TỔNG ĐIỂM KPI" || kName.indexOf("2.") === 0 || kName.indexOf("BẢNG") === 0) break;

      const matched = activeWeekData.kpis.find(k => k.name === kName);
      if (matched) {
        sheet.getRange(r + 1, 3).setValue(matched.mode === "lower" ? "<= Mục tiêu" : ">= Mục tiêu");
        sheet.getRange(r + 1, 4).setValue(Number(matched.target) || 0);
        if (!formulas[r][4] && !matched.auto) {
          sheet.getRange(r + 1, 5).setValue(Number(matched.actual) || 0);
        }
        sheet.getRange(r + 1, 6).setValue((Number(matched.weight) || 0) / 100);
      }
    }
  }

  // B. Cập nhật các chỉ số thủ công trong Bảng 4 tuần
  if (weeklyHeaderIdx !== -1) {
    const weekOrder = ["w1", "w2", "w3", "w4"];
    for (let r = weeklyHeaderIdx + 1; r < values.length; r++) {
      const label = String(values[r][0] || "").trim();
      if (!label || label === "TỔNG ĐIỂM KPI TUẦN (%)" || label.indexOf("3.") === 0 || label.indexOf("NHẬT KÝ") === 0 || label.indexOf("THEO DÕI") === 0 || label.indexOf("BẢNG") === 0) break;

      weekOrder.forEach((wk, wIdx) => {
        if (formulas[r][2 + wIdx]) return; // Giữ nguyên công thức COUNTIFS / SUMIFS
        const wData = weeksObj[wk] && weeksObj[wk][member.id];
        if (!wData || !Array.isArray(wData.kpis)) return;

        wData.kpis.forEach(k => {
          if (
            (k.id === "er" && label.indexOf("ER") !== -1) ||
            (k.id === "scripts" && label.indexOf("Kịch bản") !== -1) ||
            (k.id === "ontime" && label.indexOf("tiến độ") !== -1) ||
            (k.id === "deadline" && label.indexOf("deadline") !== -1) ||
            (k.id === "firstPass" && label.indexOf("duyệt ngay") !== -1)
          ) {
            sheet.getRange(r + 1, 3 + wIdx).setValue(Number(k.actual) || 0);
          }
        });
      });
    }
  }

  // C. Ghi lại toàn bộ nhật ký chi tiết 4 tuần ở Phần 1 (phía trên) mà KHÔNG chạm vào Phần 2 & Phần 3 bên dưới
  if (logHeaderIdx !== -1) {
    const startRow = logHeaderIdx + 2; // 1-indexed
    let endLogRow = sheet.getLastRow();
    for (let r = logHeaderIdx + 1; r < values.length; r++) {
      const cellA = String(values[r][0] || "").trim();
      if (cellA.indexOf("2.") === 0 || cellA.indexOf("BẢNG TỔNG KẾT") === 0) {
        endLogRow = r; // 1-indexed row right before blank separator / section 2
        break;
      }
    }
    const availableSlots = Math.max(1, endLogRow - startRow);

    const rowsToWrite = [];
    const kpiLookup = {};
    if (activeWeekData && Array.isArray(activeWeekData.kpis)) {
      activeWeekData.kpis.forEach(k => { kpiLookup[k.id] = k.name; });
    }

    ["w1", "w2", "w3", "w4"].forEach(wk => {
      const wLabel = WEEK_LABELS_GS[wk];
      const wData = (weeksObj[wk] && weeksObj[wk][member.id]) || {};

      if (member.template === "content") {
        (wData.posts || []).forEach(p => {
          const rNum = startRow + rowsToWrite.length;
          rowsToWrite.push([
            wLabel,
            kpiLookup[p.kpiId] || "Số lượng bài đăng trong tuần",
            p.title,
            p.channel || "Facebook",
            p.date || "2026-12-01",
            Number(p.views) || 0,
            "=ROUND(F" + rNum + "*1.5,0)",
            p.status || "Đã đăng"
          ]);
        });
      } else if (member.template === "video") {
        (wData.clips || []).forEach(c => {
          const rNum = startRow + rowsToWrite.length;
          rowsToWrite.push([
            wLabel,
            kpiLookup[c.kpiId] || "Số lượng video edit hoàn thiện",
            c.title,
            c.platform || "TikTok",
            c.status || "Hoàn thiện",
            Number(c.views) || 0,
            "=ROUND(F" + rNum + "*1.5,0)",
            c.duration || "0:45"
          ]);
        });
      } else if (member.template === "ads") {
        (wData.campaigns || []).forEach(c => {
          const rNum = startRow + rowsToWrite.length;
          rowsToWrite.push([
            wLabel,
            c.name,
            c.channel || "Facebook Ads",
            Number(c.spend) || 0,
            Number(c.revenue) || 0,
            Number(c.mess) || 0,
            Number(c.leads) || 0,
            "=IF(G" + rNum + ">0,ROUND(D" + rNum + "/G" + rNum + ",0),0)",
            Number(c.ctr) || 0
          ]);
        });
      } else {
        (wData.subtasks || []).forEach(st => {
          rowsToWrite.push([
            wLabel,
            kpiLookup[st.kpiId] || "Số đầu mục công việc tuần hoàn thành",
            st.title,
            st.channel || "Marketing",
            st.date || "2026-12-01",
            Number(st.qty) || 1,
            Number(st.qty) || 1,
            st.status || "Hoàn thành"
          ]);
        });
      }
    });

    if (rowsToWrite.length > availableSlots) {
      const extraNeeded = rowsToWrite.length - availableSlots;
      sheet.insertRowsBefore(endLogRow, extraNeeded);
    }
    const clearRowsCount = Math.max(availableSlots, rowsToWrite.length);
    sheet.getRange(startRow, 1, clearRowsCount, 9).clearContent();

    if (rowsToWrite.length > 0) {
      const colCount = rowsToWrite[0].length;
      const targetRange = sheet.getRange(startRow, 1, rowsToWrite.length, colCount);
      targetRange.setValues(rowsToWrite);
      targetRange.setFontFamily("Montserrat");
      targetRange.setFontSize(10);
      targetRange.setBackground("#F0F7FF");
      if (member.template === "content" || member.template === "video") {
        sheet.getRange(startRow, 7, rowsToWrite.length, 1).setBackground("#F8F7F6");
      } else if (member.template === "ads") {
        sheet.getRange(startRow, 8, rowsToWrite.length, 1).setBackground("#F8F7F6");
      }
    }
    return;
  }
}
