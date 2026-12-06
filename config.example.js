// ==============================================================================
// ไฟล์ตัวอย่างการตั้งค่าสำหรับทดสอบบนเครื่องตัวเอง (Local Testing)
// คัดลอกไฟล์นี้เป็นชื่อ config.js เพื่อทดสอบในเครื่อง (ไฟล์ config.js ถูกซ่อนใน .gitignore)
// สำหรับบน GitHub Pages ระบบ GitHub Actions จะสร้างไฟล์ config.js จาก Repository Secrets ให้อัตโนมัติ
// ==============================================================================
window.APP_CONFIG = {
    GAS_SCRIPT_URL: "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec",
    GAS_API_SECRET: "w5_rtaf_2570_change_this_to_a_long_random_secret_key_987654",
    THAI_ADDRESS_API_URL: "https://raw.githubusercontent.com/kongvut/thai-province-data/master/api_revert_tambon_with_amphure_province.json"
};
