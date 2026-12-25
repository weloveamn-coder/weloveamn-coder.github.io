# ระบบลงทะเบียนงานวันเด็กแห่งชาติ กองบิน 5 ประจำปี 2570
*(Static HTML + GitHub Repository Secrets + Google Apps Script Backend)*

## โครงสร้างไฟล์ในชุดนี้
- `index.html` — หน้าลงทะเบียนสำหรับประชาชน (รองรับ 3 ภาษา: ไทย / อังกฤษ / เมียนมา พร้อมออกบัตร E-Pass และดาวน์โหลดเป็น PNG)
- `dashboard/index.html` — หน้าค้นหาบัตร E-Pass สำหรับประชาชนทั่วไป (ไม่ต้องเข้าสู่ระบบ ใช้เบอร์โทรศัพท์คู่กับชื่อผู้ลงทะเบียนหรือรหัส E-Pass เพื่อค้นหาและดาวน์โหลดบัตรย้อนหลัง)
- `admin_dashboard/index.html` — หน้าผู้ดูแลระบบ (เข้าสู่ระบบด้วย `ADMIN_PASSWORD`, ดูภาพรวมสถิติ, ค้นหา/แสดง QR, Export Excel CSV, สุ่มจับฉลากหน้างาน และสแกนเข้างาน/รับของรางวัล)
- `checkin/index.html` — หน้าจุดสแกนคัดกรองเข้างานหน้างานความเร็วสูงสำหรับเจ้าหน้าที่ (Check-in เท่านั้น ลดภาระ Server)
- `epass-card.js` — โมดูลร่วมสำหรับแสดง QR Code และสร้างภาพบัตร E-Pass (PNG)
- `crypto-helper.js` — โมดูลรับ-ส่งข้อมูล API ด้วย **AES-256-CBC + HMAC-SHA256 (Encrypt-then-MAC)** พร้อม Anti-Replay และ Auto-Retry
- `config.example.js` — ไฟล์ตัวอย่างการตั้งค่าสำหรับทดสอบบนเครื่องตัวเอง
- `.gitignore` — ป้องกันไฟล์ `config.js` ที่มีค่าจริงหลุดขึ้น GitHub
- `.nojekyll` — ปิด Jekyll บน GitHub Pages
- `.github/workflows/build.yml` — GitHub Actions ดึงค่าจาก Repository Secrets มาสร้าง `config.js` และ Deploy ขึ้น GitHub Pages อัตโนมัติ
- `Code.gs` — โค้ด Google Apps Script (**ไม่ต้องอัปโหลดขึ้น GitHub** ให้นำไปวางใน Apps Script)

---

## ขั้นตอนการติดตั้งใช้งาน

### ขั้นตอนที่ 1: ตั้งค่า Google Apps Script (`Code.gs`)
1. เปิด Google Sheets > เมนู **ส่วนขยาย (Extensions) > Apps Script** นำโค้ดจากไฟล์ `Code.gs` ไปวางทับทั้งหมดแล้วกดบันทึก
2. ตรวจสอบให้แน่ใจว่า `Code.gs` รองรับ `action: 'lookupPass'` สำหรับหน้าค้นหาบัตร E-Pass (`dashboard/index.html`) โดยต้องตรวจสอบทั้ง `phone` และ `query` (ชื่อผู้ลงทะเบียนหลัก หรือ `epass_id`) ให้ตรงกันก่อนคืนข้อมูลเฉพาะรายการนั้น (ดูตัวอย่างโค้ดด้านล่าง)
3. เลือกฟังก์ชัน `setupSystem` แล้วกด **เรียกใช้ (Run)** 1 ครั้ง เพื่อสร้างชีตอัตโนมัติ
4. ไปที่ **การตั้งค่าโปรเจกต์ (Project Settings)** > **คุณสมบัติสคริปต์ (Script Properties)** ตั้งค่า 2 รายการ:
   - `GAS_API_SECRET` — รหัสลับสำหรับเข้ารหัสและลงลายเซ็น API (เช่น `w5_rtaf_2570_secret_987654`)
   - `ADMIN_PASSWORD` — รหัสผ่านสำหรับเข้าหน้า `admin_dashboard/` และ `checkin/` (เช่น `Wing5@Admin2570!`)
5. กด **ทำให้ใช้งานได้ (Deploy) > รายการใหม่ (New deployment)** ประเภท **เว็บแอป (Web app)** (สิทธิ์เข้าถึง: *ทุกคน / Anyone*) แล้วคัดลอก **Web app URL** ที่ลงท้ายด้วย `/exec`

#### ตัวอย่างฟังก์ชัน `handleLookupPass` สำหรับเพิ่มใน `Code.gs`
หน้า `dashboard/index.html` จะส่ง Payload `{ action: 'lookupPass', phone: '...', query: '...' }` มาที่ `doPost`:

```javascript
function handleLookupPass(payload) {
  const phone = String(payload.phone || '').replace(/[^0-9]/g, '');
  const query = String(payload.query || '').trim().toLowerCase();
  if (!phone || !query) {
    return { status: 'error', message: 'กรุณาระบุเบอร์โทรศัพท์และชื่อผู้ลงทะเบียนหรือรหัส E-Pass' };
  }

  // อ่านข้อมูลจากชีต Registrations (ปรับชื่อชีตและ index คอลัมน์ให้ตรงกับ Code.gs ของท่าน)
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Registrations');
  const rows = sheet.getDataRange().getValues();
  const matches = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    // ตัวอย่างสมมติคอลัมน์ — ปรับให้ตรงกับลำดับคอลัมน์ในชีตของท่าน
    const rowEpass = String(r[1] || '').trim();
    const rowParent = String(r[2] || '').trim();
    const rowPhone = String(r[3] || '').replace(/[^0-9]/g, '');

    if (rowPhone !== phone) continue;
    const matchByCode = rowEpass.toLowerCase() === query;
    const matchByName = rowParent.toLowerCase().indexOf(query) !== -1;
    if (!matchByCode && !matchByName) continue;

    matches.push({
      epass_id: rowEpass,
      summary: {
        parent_name: rowParent,
        phone: rowPhone,
        nationality: String(r[4] || '-'),
        total_male: Number(r[6] || 0) + (String(r[5]) === 'ชาย' ? 1 : 0),
        total_female: Number(r[7] || 0) + (String(r[5]) === 'หญิง' ? 1 : 0),
        total_adults: Number(r[8] || 1),
        followers_text: String(r[9] || '-'),
        subdistrict: String(r[10] || ''),
        district: String(r[11] || ''),
        province: String(r[12] || ''),
        vehicle_plate: String(r[13] || '').replace(/^'/, '') === '-' ? '' : String(r[13] || '').replace(/^'/, ''),
        vehicle_type: String(r[22] || '').replace(/^'/, '') === '-' ? '' : String(r[22] || '').replace(/^'/, ''),
        vehicle_brand: String(r[23] || '').replace(/^'/, '') === '-' ? '' : String(r[23] || '').replace(/^'/, ''),
        vehicle_color: String(r[24] || '').replace(/^'/, '') === '-' ? '' : String(r[24] || '').replace(/^'/, ''),
        children_count: Number(r[14] || 0),
        children_text: String(r[15] || '-'),
        checkin_status: String(r[16] || 'ยังไม่เข้างาน'),
        gift_status: String(r[18] || 'ยังไม่รับ')
      }
    });
  }

  if (matches.length === 0) {
    return { status: 'error', message: 'ไม่พบข้อมูลบัตร E-Pass ที่ตรงกับข้อมูลที่ระบุ' };
  }
  return { status: 'success', records: matches };
}
```

---

### ขั้นตอนที่ 2: เพิ่ม Repository Secrets บน GitHub
1. ไปที่ Repository บน GitHub > **Settings** > **Secrets and variables** > **Actions**
2. กด **New repository secret** เพิ่ม 2 ค่านี้:
   - **Name:** `GAS_SCRIPT_URL` | **Secret:** วาง Web app URL (`/exec`)
   - **Name:** `GAS_API_SECRET` | **Secret:** วางรหัสลับให้ตรงกับ `GAS_API_SECRET` ใน Script Properties

### ขั้นตอนที่ 2.1: เข้ารหัสฐานข้อมูลจุดสแกน (`data/attendees.json`)
ไฟล์ `data/attendees.json` อยู่บนเว็บสาธารณะ จึงป้องกันไว้ 2 ชั้น:
1. **ลดข้อมูล (Data Minimization):** เก็บเฉพาะ `epass_id`, ชื่อผู้ปกครองแบบปิดบัง (เช่น `นาย สม*** ใจ***`), `total_adults`, `children_count`, `checked_in`
2. **เข้ารหัส AES-256-GCM:** เข้ารหัสใน GitHub Actions (`.github/scripts/build-attendees.mjs`) และถอดรหัสบนจุดสแกนด้วยคีย์ที่ GAS ส่งมาให้ **หลัง login สำเร็จเท่านั้น** (`attendees-crypto.js`)

**ขั้นตอนตั้งค่า:**
1. สร้างคีย์: `openssl rand -base64 32`
2. นำคีย์ไปใส่ใน **ทั้ง 2 ที่** ให้ตรงกัน:
   - GitHub > Settings > Secrets > Actions: `ATTENDEES_DATA_KEY`
   - Apps Script > Script Properties: `ATTENDEES_DATA_KEY`
3. (แนะนำ) สร้าง Secret แยกสำหรับ `export_attendees` ชื่อ `GAS_EXPORT_SECRET` ใส่ทั้งใน GitHub Secrets และ Script Properties **ห้ามใส่ใน `config.js`** เพราะไฟล์นั้นเป็นสาธารณะ
4. แก้ `Code.gs`:

```javascript
// ใน handleLogin เมื่อรหัสผ่านถูกต้อง ให้ส่ง data_key กลับไปด้วย
const props = PropertiesService.getScriptProperties();
return {
  status: 'success',
  token: token,
  data_key: props.getProperty('ATTENDEES_DATA_KEY') || ''
};

// ใน export_attendees ให้ตรวจกับ Secret ที่แยกจาก GAS_API_SECRET (ซึ่งเป็นค่าสาธารณะใน config.js)
const exportSecret = props.getProperty('GAS_EXPORT_SECRET');
if (!exportSecret || payload.secret !== exportSecret) {
  return { status: 'error', message: 'unauthorized' };
}
```

> หาก Workflow ไม่พบ `ATTENDEES_DATA_KEY` จะหยุดทำงาน (fail) และไม่เผยแพร่ข้อมูลแบบไม่เข้ารหัส
> หากจุดสแกนยังไม่ได้รับคีย์ (เช่น ยังไม่ได้แก้ `Code.gs`) ระบบยังใช้งานได้ แต่จะตรวจบัตรผ่านเซิร์ฟเวอร์ (`verify_ticket`) ทีละใบแทน

### ขั้นตอนที่ 3: อัปโหลดขึ้น GitHub และเปิด GitHub Pages
1. อัปโหลดทุกไฟล์ **ยกเว้น `Code.gs`** ขึ้น Branch `main`
2. ไปที่ **Settings > Pages** เลือก Source เป็น **GitHub Actions**

---

## หมายเหตุด้านความปลอดภัย (Security Notes)
- เนื่องจาก GitHub Pages เป็น Static Hosting ไฟล์ `config.js` ที่สร้างขึ้นตอน Build จะถูกโหลดไปยังเบราว์เซอร์ของผู้ใช้งานทุกคน ดังนั้น `GAS_API_SECRET` ใน `config.js` จึงไม่สามารถใช้เป็นความลับเพื่อยืนยันตัวตนฝั่ง Client ได้อย่างแท้จริง
- การป้องกันที่สำคัญควรทำที่ฝั่งเซิร์ฟเวอร์ (`Code.gs` หรือ Reverse Proxy เช่น Cloudflare Workers):
  1. ตรวจสอบข้อมูลและเงื่อนไขทั้งหมด (เช่น สัญชาติ, รูปแบบเบอร์โทร) ซ้ำใน `Code.gs`
  2. ใช้ Session Token แบบสุ่มที่มีเวลาหมดอายุ (ผ่าน `CacheService`) และจำกัดความถี่การลองรหัสผ่านผิด (Rate Limiting) สำหรับ Endpoint ของเจ้าหน้าที่
  3. ใช้ CAPTCHA (เช่น Cloudflare Turnstile) ร่วมกับการตรวจสอบ Token ฝั่งเซิร์ฟเวอร์ หรือวาง Cloudflare Worker คั่นหน้า GAS เพื่อเก็บ `GAS_SCRIPT_URL` และ `GAS_API_SECRET` ไว้ฝั่ง Server เท่านั้น

## ระบบสำรองกรณีระบบหลักขัดข้อง (Backup Data Flow)
ชุดเครื่องมือสำรองอยู่ในโฟลเดอร์ `backup_tools/` แยกการทำงานออกจากระบบหลัก 100% เพื่อใช้รับมือกรณีเว็บหลักหรือระบบสแกนล่มหน้างาน:

```mermaid
flowchart TD
    subgraph RegBackup["1. ระบบลงทะเบียนสำรอง (Backup Registration)"]
        S1["เจ้าหน้าที่หน้างานกรอก Google Form สำรอง<br/>(ผู้ติดตาม 5 คน / เด็ก 10 คน)"]
        S2["Google Sheet สำรอง<br/>(Backup_Registration_Sheet)"]
        S1 --> S2
    end

    subgraph CheckinBackup["2. ระบบเช็กอินสำรอง (Backup Check-in)"]
        C1["เจ้าหน้าที่ถ่ายรูปตั๋ว E-Pass<br/>(JPG / PNG / HEIC)"]
        C2["โฟลเดอร์ backup ใน Google Drive"]
        C3["Python: qr_backup_reader.py<br/>1) แปลง HEIC -> JPEG<br/>2) อ่าน QR ด้วย OpenCV<br/>3) Fallback: Gemini AI Vision"]
        C4["ย้ายรูปไปโฟลเดอร์ Processed"]
        C5["Google Sheet พัก<br/>(Backup_Checkin_Staging)"]
        C1 --> C2 --> C3
        C3 --> C4
        C3 --> C5
    end

    subgraph MainDB["3. ฐานข้อมูลหลัก (Main Google Sheet)"]
        M1["กดเมนู Sync (sync_to_main_sheet.gs)"]
        M2["Registrations (รหัส W5-70-BKxxxx)"]
        M3["Followers / Children"]
        M4["ScanLogs (REGISTER_BACKUP / CHECK_IN_BACKUP)"]
        M1 --> M2
        M1 --> M3
        M1 --> M4
    end

    S2 --> M1
    C5 --> M1
```

### ไฟล์ในชุดระบบสำรอง (`backup_tools/`)
- `backup_tools/create_backup_form.gs` — สคริปต์สร้าง Google Form ลงทะเบียนสำรอง + Sheet ปลายทางอัตโนมัติ
- `backup_tools/qr_backup_reader.py` — สคริปต์ Python อ่านรูป QR Code (รองรับ `.heic` จาก iPhone และมี Gemini AI Fallback) จากโฟลเดอร์ `backup` ใน Google Drive
- `backup_tools/sync_to_main_sheet.gs` — สคริปต์เพิ่มปุ่ม Sync บน Google Sheet สำรอง เพื่อส่งข้อมูลเข้าฐานข้อมูลหลักทั้ง 4 แท็บ (`Registrations`, `Followers`, `Children`, `ScanLogs`)
- `backup_tools/requirements.txt` — รายการไลบรารี Python ที่ต้องติดตั้ง (`pip3 install -r backup_tools/requirements.txt`)
