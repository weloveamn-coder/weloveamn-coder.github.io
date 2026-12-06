# ระบบลงทะเบียนงานวันเด็กแห่งชาติ กองบิน 5 ประจำปี 2570
*(ฉบับ HTML + GitHub Repository Secrets + End-to-End API Encryption)*

## โครงสร้างไฟล์ในชุดนี้
- `index.html` — หน้าลงทะเบียนสำหรับประชาชน (อัปโหลดขึ้น GitHub)
- `dashboard/index.html` — หน้าผู้ดูแลระบบ (อัปโหลดขึ้น GitHub)
- `crypto-helper.js` — โมดูลเข้ารหัสรับ-ส่งข้อมูล API ด้วย **AES-256-CBC + HMAC-SHA256 (Encrypt-then-MAC)** พร้อม Anti-Replay (อัปโหลดขึ้น GitHub)
- `config.example.js` — ไฟล์ตัวอย่างการตั้งค่าสำหรับทดสอบบนเครื่องตัวเอง (อัปโหลดขึ้น GitHub)
- `.gitignore` — ป้องกันไฟล์ `config.js` ที่มีค่าจริงหลุดขึ้น GitHub (อัปโหลดขึ้น GitHub)
- `.nojekyll` — ปิด Jekyll บน GitHub Pages (อัปโหลดขึ้น GitHub)
- `.github/workflows/deploy.yml` — GitHub Actions ดึงค่าจาก Repository Secrets มาสร้าง `config.js` อัตโนมัติ (อัปโหลดขึ้น GitHub)
- `Code.gs` — โค้ด Google Apps Script (**ไม่ต้องอัปโหลดขึ้น GitHub** ให้นำไปวางใน Apps Script)

---

## ขั้นตอนการติดตั้งใช้งาน

### ขั้นตอนที่ 1: ตั้งค่า Google Apps Script (`Code.gs`)
1. เปิด Google Sheets > เมนู **ส่วนขยาย (Extensions) > Apps Script** นำโค้ดจากไฟล์ `Code.gs` ไปวางทับทั้งหมดแล้วกดบันทึก
2. เลือกฟังก์ชัน `setupSystem` แล้วกด **เรียกใช้ (Run)** 1 ครั้ง เพื่อสร้างชีตทั้ง 4 แท็บอัตโนมัติ
3. ไปที่ **การตั้งค่าโปรเจกต์ (Project Settings)** เลื่อนลงล่างสุดตรง **คุณสมบัติสคริปต์ (Script Properties)** ตั้งค่า 2 รายการ:
   - `GAS_API_SECRET` — รหัสลับสำหรับเข้ารหัสและลงลายเซ็น API (เช่น `w5_rtaf_2570_secret_987654`)
   - `ADMIN_PASSWORD` — รหัสผ่านสำหรับเข้าหน้า Dashboard (เช่น `Wing5@Admin2570!`)
4. กด **ทำให้ใช้งานได้ (Deploy) > รายการใหม่ (New deployment)** ประเภท **เว็บแอป (Web app)** (สิทธิ์เข้าถึง: *ทุกคน / Anyone*) แล้วคัดลอก **Web app URL** ที่ลงท้ายด้วย `/exec`

### ขั้นตอนที่ 2: เพิ่ม Repository Secrets บน GitHub
1. ไปที่ Repository บน GitHub > **Settings** > **Secrets and variables** > **Actions**
2. กด **New repository secret** เพิ่ม 2 ค่านี้:
   - **Name:** `GAS_SCRIPT_URL` | **Secret:** วาง Web app URL (`/exec`)
   - **Name:** `GAS_API_SECRET` | **Secret:** วางรหัสลับให้ตรงกับ `GAS_API_SECRET` ใน Script Properties

### ขั้นตอนที่ 3: อัปโหลดขึ้น GitHub และเปิด GitHub Pages
1. อัปโหลดทุกไฟล์ **ยกเว้น `Code.gs`** ขึ้น Branch `main`
2. ไปที่ **Settings > Pages** เลือก Source เป็น **GitHub Actions**
