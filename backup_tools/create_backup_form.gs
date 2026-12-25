/**
 * Google Apps Script สำหรับสร้าง Google Form ลงทะเบียนสำรอง + Google Sheet ปลายทางอัตโนมัติ
 * แยกจากระบบเดิม 100%
 *
 * วิธีใช้งาน:
 * 1. เปิด https://script.google.com แล้วกด "New project"
 * 2. ลบโค้ดเดิมออกทั้งหมด แล้ววางโค้ดนี้ลงไป
 * 3. (ถ้าต้องการ) ใส่ BACKUP_FOLDER_ID ของโฟลเดอร์ชื่อ "backup" ใน Google Drive
 * 4. กด Save แล้วเลือกฟังก์ชัน createBackupRegistrationForm ด้านบน จากนั้นกด Run
 * 5. กดอนุญาตสิทธิ์ (Allow) แล้วดูลิงก์ Form และ Sheet ใน Execution Log ด้านล่าง
 */

// ใส่ Folder ID ของโฟลเดอร์ "backup" ใน Google Drive (ถ้าไม่ใส่ จะสร้างไว้ที่หน้าแรกของ Drive)
const BACKUP_FOLDER_ID = "";

function createBackupRegistrationForm() {
  // 1. สร้าง Google Form ใหม่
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

  form.addMultipleChoiceItem()
    .setTitle("เพศ")
    .setChoiceValues(["ชาย", "หญิง", "ไม่ระบุ"])
    .setRequired(true);

  form.addTextItem()
    .setTitle("สัญชาติ (เช่น ไทย, เมียนมา, ลาว, กัมพูชา, อื่นๆ)")
    .setRequired(true);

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

  form.addMultipleChoiceItem()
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

  // --- หน้า 2: ข้อมูลผู้ติดตาม (รองรับ 2 คน) ---
  const followerPage = form.addPageBreakItem().setTitle("ส่วนที่ 2: ข้อมูลผู้ติดตาม (ถ้ามี)");
  for (let i = 1; i <= 2; i++) {
    form.addSectionHeaderItem().setTitle(`ผู้ติดตามคนที่ ${i}`);
    form.addTextItem().setTitle(`ชื่อ-นามสกุล ผู้ติดตามคนที่ ${i}`).setRequired(false);
    form.addMultipleChoiceItem()
      .setTitle(`เพศ ผู้ติดตามคนที่ ${i}`)
      .setChoiceValues(["ชาย", "หญิง", "ไม่ระบุ"])
      .setRequired(false);
    form.addTextItem().setTitle(`สัญชาติ ผู้ติดตามคนที่ ${i}`).setRequired(false);
  }

  // --- หน้า 3: ข้อมูลเด็ก (รองรับ 3 คน) ---
  const childPage = form.addPageBreakItem().setTitle("ส่วนที่ 3: ข้อมูลเด็ก (ถ้ามี)");
  for (let i = 1; i <= 3; i++) {
    form.addSectionHeaderItem().setTitle(`เด็กคนที่ ${i}`);
    form.addTextItem().setTitle(`ชื่อ-นามสกุล เด็กคนที่ ${i}`).setRequired(false);
    form.addTextItem().setTitle(`อายุ เด็กคนที่ ${i} (0-18 ปี)`).setRequired(false);
    form.addMultipleChoiceItem()
      .setTitle(`เพศ เด็กคนที่ ${i}`)
      .setChoiceValues(["ชาย", "หญิง", "ไม่ระบุ"])
      .setRequired(false);
  }

  // ตั้งค่าการกระโดดข้ามหน้า
  hasCompanionItem.setChoices([
    hasCompanionItem.createChoice("ไม่มี (ส่งแบบฟอร์มได้เลย)", FormApp.PageNavigationType.SUBMIT),
    hasCompanionItem.createChoice("มีผู้ติดตาม / เด็ก", followerPage),
  ]);

  // 2. สร้าง Google Sheet ปลายทางและผูกกับ Form
  const ss = SpreadsheetApp.create("[BACKUP] ข้อมูลลงทะเบียนสำรอง");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  // 3. ย้ายไฟล์ทั้งสองเข้าโฟลเดอร์ backup (ถ้าระบุ BACKUP_FOLDER_ID)
  if (BACKUP_FOLDER_ID) {
    const folder = DriveApp.getFolderById(BACKUP_FOLDER_ID);
    const formFile = DriveApp.getFileById(form.getId());
    const ssFile = DriveApp.getFileById(ss.getId());
    formFile.moveTo(folder);
    ssFile.moveTo(folder);
  }

  Logger.log("=== สร้างระบบลงทะเบียนสำรองสำเร็จ ===");
  Logger.log("ลิงก์สำหรับเจ้าหน้าที่กรอก (Form): " + form.getPublishedUrl());
  Logger.log("ลิงก์แก้ไข Form: " + form.getEditUrl());
  Logger.log("ลิงก์ Google Sheet ปลายทาง: " + ss.getUrl());
}
