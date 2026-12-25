/**
 * Google Apps Script สำหรับซิงค์ข้อมูลจาก Sheet สำรอง -> Sheet หลัก (รองรับโครงสร้าง 4 แท็บตาม Code.gs)
 * ตรงกับโครงสร้าง Form ล่าสุด (ผู้ติดตาม 5 คน, เด็ก 10 คน, สัญชาติ Dropdown + ระบุต่างชาติ, เพศ Dropdown)
 */

const MAIN_SHEET_ID = "ใส่_SPREADSHEET_ID_ของ_SHEET_หลัก";

const SHEET_REG = "Registrations";
const SHEET_FOLLOWERS = "Followers";
const SHEET_CHILD = "Children";
const SHEET_LOGS = "ScanLogs";

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("🔄 ระบบสำรอง (Backup)")
    .addItem("ซิงค์ข้อมูลลงทะเบียนเข้า Sheet หลัก", "syncRegistrationToMain")
    .addItem("ซิงค์ข้อมูลสแกนตั๋วเข้า Sheet หลัก", "syncCheckinToMain")
    .addToUi();
}

function generateBackupEPassId() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return "W5-70-BK" + code;
}

function resolveNationality(selectVal, otherVal, fallback) {
  const sel = String(selectVal || "").trim();
  const other = String(otherVal || "").trim();
  if (!sel) return fallback || "ไทย";
  if (sel.indexOf("ต่างชาติ") !== -1) {
    return other || "ต่างชาติ";
  }
  return sel;
}

/**
 * ซิงค์ข้อมูลลงทะเบียนจาก Backup Form -> Registrations, Followers, Children, ScanLogs
 */
function syncRegistrationToMain() {
  const ui = SpreadsheetApp.getUi();
  if (MAIN_SHEET_ID.includes("ใส่_")) {
    ui.alert("กรุณาใส่ MAIN_SHEET_ID ใน Apps Script ก่อนใช้งานครับ");
    return;
  }

  const backupSheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const mainSS = SpreadsheetApp.openById(MAIN_SHEET_ID);
  const regSheet = mainSS.getSheetByName(SHEET_REG);
  const followerSheet = mainSS.getSheetByName(SHEET_FOLLOWERS);
  const childSheet = mainSS.getSheetByName(SHEET_CHILD);
  const logSheet = mainSS.getSheetByName(SHEET_LOGS);

  if (!regSheet || !followerSheet || !childSheet) {
    ui.alert("ไม่พบแท็บ Registrations / Followers / Children ใน Sheet หลัก");
    return;
  }

  const backupData = backupSheet.getDataRange().getValues();
  if (backupData.length <= 1) {
    ui.alert("ยังไม่มีข้อมูลใหม่ให้ซิงค์");
    return;
  }

  const headers = backupData[0];
  let statusColIdx = headers.indexOf("Sync_Status");
  if (statusColIdx === -1) {
    statusColIdx = headers.length;
    backupSheet.getRange(1, statusColIdx + 1).setValue("Sync_Status");
  }

  // ดึงเบอร์โทรที่มีอยู่แล้วใน Sheet หลัก เพื่อกันซ้ำ (คอลัมน์ D / index 3)
  const mainRegData = regSheet.getDataRange().getValues();
  const existingPhones = new Set(
    mainRegData.slice(1).map((r) => String(r[3] || "").replace(/[^0-9]/g, "")).filter(Boolean)
  );

  let syncedCount = 0;
  let skippedCount = 0;

  for (let i = 1; i < backupData.length; i++) {
    const row = backupData[i];
    const currentStatus = String(row[statusColIdx] || "").trim();
    if (currentStatus === "SYNCED" || currentStatus === "DUPLICATE") continue;

    // โครงสร้างคอลัมน์จาก create_backup_form.gs (เวอร์ชัน ผู้ติดตาม 5 / เด็ก 10):
    // 0:Timestamp, 1:ชื่อหลัก, 2:เบอร์โทร, 3:เพศ, 4:สัญชาติ(Dropdown), 5:ระบุสัญชาติต่างชาติ
    // 6:จังหวัด, 7:อำเภอ, 8:ตำบล, 9:ประเภทรถ, 10:ยี่ห้อรถ, 11:สีรถ, 12:ทะเบียนรถ
    // 13:PDPA, 14:มีผู้ติดตาม/เด็กไหม
    // 15..34: ผู้ติดตาม 5 คน (คนละ 4 ช่อง: ชื่อ, เพศ, สัญชาติ, ระบุต่างชาติ)
    // 35..64: เด็ก 10 คน (คนละ 3 ช่อง: ชื่อ, อายุ, เพศ)
    const ts = row[0]
      ? Utilities.formatDate(new Date(row[0]), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss")
      : Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    const parentName = String(row[1] || "").trim();
    const phone = String(row[2] || "").replace(/[^0-9]/g, "");
    if (!parentName || !phone) continue;

    if (existingPhones.has(phone)) {
      backupSheet.getRange(i + 1, statusColIdx + 1).setValue("DUPLICATE");
      skippedCount++;
      continue;
    }

    const parentGender = String(row[3] || "ชาย").trim() === "หญิง" ? "หญิง" : "ชาย";
    const nationality = resolveNationality(row[4], row[5], "ไทย");
    const province = String(row[6] || "-").trim();
    const district = String(row[7] || "-").trim();
    const subdistrict = String(row[8] || "-").trim();
    const vehicleType = String(row[9] || "-").trim();
    const vehicleBrand = String(row[10] || "-").trim();
    const vehicleColor = String(row[11] || "-").trim();
    const vehiclePlate = String(row[12] || "-").trim();

    const epassId = generateBackupEPassId();

    // รวบรวมผู้ติดตาม (5 คน)
    let fMale = 0, fFemale = 0;
    const fSummary = [];
    const fRows = [];
    for (let f = 0; f < 5; f++) {
      const base = 15 + f * 4;
      const fName = String(row[base] || "").trim();
      if (!fName) continue;
      const fGen = String(row[base + 1] || "ชาย").trim() === "หญิง" ? "หญิง" : "ชาย";
      const fNat = resolveNationality(row[base + 2], row[base + 3], nationality);
      if (fGen === "หญิง") fFemale++; else fMale++;
      fSummary.push(`${fName} (${fGen}, ${fNat})`);
      fRows.push([ts, epassId, parentName, "'" + phone, fName, fGen, fNat, "ยังไม่เข้างาน"]);
    }

    // รวบรวมเด็ก (10 คน)
    const cSummary = [];
    const cRows = [];
    for (let c = 0; c < 10; c++) {
      const base = 35 + c * 3;
      const cName = String(row[base] || "").trim();
      if (!cName) continue;
      const cAge = parseInt(row[base + 1] || "0", 10) || 0;
      const cGen = String(row[base + 2] || "ชาย").trim() === "หญิง" ? "หญิง" : "ชาย";
      cSummary.push(`${cName} (${cGen}, ${cAge} ปี)`);
      cRows.push([ts, epassId, parentName, "'" + phone, cName, cAge, cGen, "ยังไม่เข้างาน", "-", "ยังไม่รับ", "-"]);
    }

    const totalAdults = 1 + fMale + fFemale;

    // 1. ลงแท็บ Registrations (25 คอลัมน์ตรงกับ Code.gs)
    regSheet.appendRow([
      ts, epassId, parentName, "'" + phone, nationality, parentGender,
      fMale, fFemale, totalAdults, fSummary.length ? fSummary.join(", ") : "-",
      subdistrict, district, province, vehiclePlate || "-",
      cRows.length, cSummary.length ? cSummary.join(", ") : "-",
      "ยังไม่เข้างาน", "-", "ยังไม่รับ", "-", "-", "ยังไม่รับ",
      vehicleType || "-", vehicleBrand || "-", vehicleColor || "-"
    ]);

    // 2. ลงแท็บ Followers
    if (fRows.length > 0) {
      followerSheet.getRange(followerSheet.getLastRow() + 1, 1, fRows.length, fRows[0].length).setValues(fRows);
    }

    // 3. ลงแท็บ Children
    if (cRows.length > 0) {
      childSheet.getRange(childSheet.getLastRow() + 1, 1, cRows.length, cRows[0].length).setValues(cRows);
    }

    // 4. ลงแท็บ ScanLogs
    if (logSheet) {
      logSheet.appendRow([ts, epassId, "REGISTER_BACKUP", parentName, "Backup-Form"]);
    }

    existingPhones.add(phone);
    backupSheet.getRange(i + 1, statusColIdx + 1).setValue("SYNCED");
    syncedCount++;
  }

  SpreadsheetApp.flush();
  ui.alert(`ซิงค์ลงทะเบียนเสร็จสิ้น!\n- นำเข้าสำเร็จ: ${syncedCount} ครอบครัว\n- ข้าม (เบอร์ซ้ำ): ${skippedCount} รายการ`);
}

/**
 * ซิงค์ข้อมูลสแกนตั๋วจาก Backup_Checkin_Staging -> อัปเดตสถานะ "เข้างานแล้ว" ใน Sheet หลัก
 */
function syncCheckinToMain() {
  const ui = SpreadsheetApp.getUi();
  if (MAIN_SHEET_ID.includes("ใส่_")) {
    ui.alert("กรุณาใส่ MAIN_SHEET_ID ใน Apps Script ก่อนใช้งานครับ");
    return;
  }

  const stagingSheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const mainSS = SpreadsheetApp.openById(MAIN_SHEET_ID);
  const regSheet = mainSS.getSheetByName(SHEET_REG);
  const followerSheet = mainSS.getSheetByName(SHEET_FOLLOWERS);
  const childSheet = mainSS.getSheetByName(SHEET_CHILD);
  const logSheet = mainSS.getSheetByName(SHEET_LOGS);

  const stagingData = stagingSheet.getDataRange().getValues();
  if (stagingData.length <= 1) {
    ui.alert("ยังไม่มีข้อมูลสแกนตั๋วให้ซิงค์");
    return;
  }

  const headers = stagingData[0];
  let statusColIdx = headers.indexOf("Sync_Status");
  if (statusColIdx === -1) {
    statusColIdx = headers.length;
    stagingSheet.getRange(1, statusColIdx + 1).setValue("Sync_Status");
  }

  const regValues = regSheet.getDataRange().getValues();
  const rowById = {};
  for (let i = 1; i < regValues.length; i++) {
    const id = String(regValues[i][1] || "").trim().toUpperCase();
    if (id) rowById[id] = i + 1;
  }

  let syncedCount = 0;
  const checkedIds = {};

  for (let i = 1; i < stagingData.length; i++) {
    const row = stagingData[i];
    if (String(row[statusColIdx] || "").trim() === "SYNCED") continue;

    const cleanId = String(row[3] || "").trim().toUpperCase();
    const rowIndex = rowById[cleanId];
    if (!cleanId || !rowIndex) continue;

    const processedAt = String(row[0] || Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss"));
    if (String(regValues[rowIndex - 1][16]) !== "เข้างานแล้ว") {
      regSheet.getRange(rowIndex, 17, 1, 2).setValues([["เข้างานแล้ว", processedAt]]);
      checkedIds[cleanId] = true;
      syncedCount++;
      if (logSheet) {
        logSheet.appendRow([processedAt, cleanId, "CHECK_IN_BACKUP", regValues[rowIndex - 1][2], "Backup-Photo"]);
      }
    }
    stagingSheet.getRange(i + 1, statusColIdx + 1).setValue("SYNCED");
  }

  if (Object.keys(checkedIds).length > 0) {
    if (followerSheet) {
      const fValues = followerSheet.getDataRange().getValues();
      for (let f = 1; f < fValues.length; f++) {
        if (checkedIds[String(fValues[f][1] || "").trim().toUpperCase()]) {
          followerSheet.getRange(f + 1, 8).setValue("เข้างานแล้ว");
        }
      }
    }
    if (childSheet) {
      const cValues = childSheet.getDataRange().getValues();
      for (let c = 1; c < cValues.length; c++) {
        if (checkedIds[String(cValues[c][1] || "").trim().toUpperCase()]) {
          childSheet.getRange(c + 1, 8).setValue("เข้างานแล้ว");
        }
      }
    }
  }

  SpreadsheetApp.flush();
  ui.alert(`ซิงค์ข้อมูลสแกนตั๋วเข้า Sheet หลักสำเร็จ ${syncedCount} รายการ!`);
}
