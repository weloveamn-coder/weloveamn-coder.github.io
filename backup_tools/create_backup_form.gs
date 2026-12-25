/**
 * Google Apps Script สำหรับสร้าง Google Form ลงทะเบียนสำรอง + Google Sheet ปลายทางอัตโนมัติ
 * - รองรับผู้ติดตามผู้ใหญ่ 5 คน (เว้นว่างได้) + เด็ก 10 คน (เว้นว่างได้)
 * - เพศเป็น Dropdown (ชาย / หญิง)
 * - สัญชาติเป็น Dropdown (ไทย / ต่างชาติ) + ช่องระบุสัญชาติกรณีต่างชาติ
 */

// ใส่ Folder ID ของโฟลเดอร์ "backup" ใน Google Drive (ถ้าไม่ใส่ จะสร้างไว้ที่หน้าแรกของ Drive)
const BACKUP_FOLDER_ID = "";

function createBackupRegistrationForm() {
  const form = FormApp.create("[BACKUP] แบบฟอร์มลงทะเบียนหน้างาน (ระบบสำรอง)");
  form.setDescription(
    "แบบฟอร์มสำรองสำหรับเจ้าหน้าที่หน้างานใช้ลงทะเบียนกรณีระบบหลักขัดข้อง\n" +
    "เมื่อกรอกเสร็จสามารถให้ผู้เข้าร่วมเดินเข้างานได้ทันที"
  );
  form.setCollectEmail(false);

  // --- หน้า 1: ข้อมูลผู้ลงทะเบียนหลัก ---
  form.addSectionHeaderItem().setTitle("ส่วนที่ 1: ข้อมูลผู้ลงทะเบียนหลัก");

  form.addTextItem()
    .setTitle("ชื่อ-นามสกุล (ผู้ปกครอง/ผู้ลงทะเบียนหลัก)")
    .setRequired(true);

  form.addTextItem()
    .setTitle("เบอร์โทรศัพท์")
    .setRequired(true);

  form.addListItem()
    .setTitle("เพศ")
    .setChoiceValues(["ชาย", "หญิง"])
    .setRequired(true);

  form.addListItem()
    .setTitle("สัญชาติ")
    .setChoiceValues(["ไทย", "ต่างชาติ (ระบุในช่องถัดไป)"])
    .setRequired(true);

  form.addTextItem()
    .setTitle("ระบุสัญชาติ (กรณีเลือกต่างชาติ)")
    .setRequired(false);

  form.addTextItem()
    .setTitle("จังหวัด")
    .setRequired(true);

  form.addTextItem()
    .setTitle("อำเภอ/เขต")
    .setRequired(true);

  form.addTextItem()
    .setTitle("ตำบล/แขวง")
    .setRequired(true);

  // ข้อมูลยานพาหนะ (ไม่บังคับ)
  form.addSectionHeaderItem().setTitle("ข้อมูลยานพาหนะ (ถ้ามี)");

  form.addListItem()
    .setTitle("ประเภทยานพาหนะ")
    .setChoiceValues(["รถยนต์", "รถจักรยานยนต์", "รถตู้/รถบัส", "ไม่ได้นำรถมา / อื่นๆ"])
    .setRequired(false);

  form.addTextItem()
    .setTitle("ยี่ห้อรถ (ถ้ามี)")
    .setRequired(false);

  form.addTextItem()
    .setTitle("สีรถ (ถ้ามี)")
    .setRequired(false);

  form.addTextItem()
    .setTitle("ทะเบียนรถ (ถ้ามี)")
    .setRequired(false);

  form.addCheckboxItem()
    .setTitle("การยินยอม PDPA")
    .setChoiceValues(["ยินยอมให้เก็บข้อมูลเพื่อใช้ในการลงทะเบียนเข้างาน"])
    .setRequired(true);

  // คำถามแยกเส้นทางไปผู้ติดตาม/เด็ก
  const hasCompanionItem = form.addMultipleChoiceItem()
    .setTitle("มีผู้ติดตามหรือเด็กมาด้วยหรือไม่?")
    .setRequired(true);

  // --- หน้า 2: ข้อมูลผู้ติดตามผู้ใหญ่ (รองรับ 5 คน เว้นว่างได้) ---
  const followerPage = form.addPageBreakItem().setTitle("ส่วนที่ 2: ข้อมูลผู้ติดตามผู้ใหญ่ (สูงสุด 5 คน - เว้นว่างได้)");
  for (let i = 1; i <= 5; i++) {
    form.addSectionHeaderItem().setTitle(`ผู้ติดตามคนที่ ${i}`);
    form.addTextItem().setTitle(`ชื่อ-นามสกุล ผู้ติดตามคนที่ ${i}`).setRequired(false);
    form.addListItem()
      .setTitle(`เพศ ผู้ติดตามคนที่ ${i}`)
      .setChoiceValues(["ชาย", "หญิง"])
      .setRequired(false);
    form.addListItem()
      .setTitle(`สัญชาติ ผู้ติดตามคนที่ ${i}`)
      .setChoiceValues(["ไทย", "ต่างชาติ (ระบุในช่องถัดไป)"])
      .setRequired(false);
    form.addTextItem()
      .setTitle(`ระบุสัญชาติ ผู้ติดตามคนที่ ${i} (กรณีต่างชาติ)`)
      .setRequired(false);
  }

  // --- หน้า 3: ข้อมูลเด็ก (รองรับ 10 คน เว้นว่างได้) ---
  const childPage = form.addPageBreakItem().setTitle("ส่วนที่ 3: ข้อมูลเด็ก (สูงสุด 10 คน - เว้นว่างได้)");
  for (let i = 1; i <= 10; i++) {
    form.addSectionHeaderItem().setTitle(`เด็กคนที่ ${i}`);
    form.addTextItem().setTitle(`ชื่อ-นามสกุล เด็กคนที่ ${i}`).setRequired(false);
    form.addTextItem().setTitle(`อายุ เด็กคนที่ ${i} (0-18 ปี)`).setRequired(false);
    form.addListItem()
      .setTitle(`เพศ เด็กคนที่ ${i}`)
      .setChoiceValues(["ชาย", "หญิง"])
      .setRequired(false);
  }

  // ตั้งค่าการกระโดดข้ามหน้า
  hasCompanionItem.setChoices([
    hasCompanionItem.createChoice("ไม่มี (ส่งแบบฟอร์มได้เลย)", FormApp.PageNavigationType.SUBMIT),
    hasCompanionItem.createChoice("มีผู้ติดตาม / เด็ก", followerPage),
  ]);

  // สร้าง Google Sheet ปลายทางและผูกกับ Form
  const ss = SpreadsheetApp.create("[BACKUP] ข้อมูลลงทะเบียนสำรอง");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  // ย้ายไฟล์ทั้งสองเข้าโฟลเดอร์ backup (ถ้าระบุ BACKUP_FOLDER_ID)
  if (BACKUP_FOLDER_ID) {
    const folder = DriveApp.getFolderById(BACKUP_FOLDER_ID);
    DriveApp.getFileById(form.getId()).moveTo(folder);
    DriveApp.getFileById(ss.getId()).moveTo(folder);
  }

  Logger.log("=== สร้างระบบลงทะเบียนสำรองสำเร็จ ===");
  Logger.log("ลิงก์สำหรับเจ้าหน้าที่กรอก (Form): " + form.getPublishedUrl());
  Logger.log("ลิงก์แก้ไข Form: " + form.getEditUrl());
  Logger.log("ลิงก์ Google Sheet ปลายทาง: " + ss.getUrl());
}
