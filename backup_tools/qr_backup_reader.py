"""
สคริปต์อ่านรูปตั๋ว/QR Code จากโฟลเดอร์ Google Drive (ระบบสำรอง)
- ด่านที่ 1: ใช้ OpenCV อ่าน QR Code จากรูป (เร็ว แม่นยำ ฟรี)
- ด่านที่ 2: ถ้าอ่าน QR ไม่ออก ใช้ Gemini AI ช่วยอ่านชื่อ/รหัสบนตั๋ว
- บันทึกผลลง Google Sheet พัก (Staging) และย้ายรูปที่อ่านแล้วไปโฟลเดอร์ Processed
"""

import io
import os
from datetime import datetime
import cv2
import numpy as np
from PIL import Image
import pillow_heif
import gspread

pillow_heif.register_heif_opener()
from google.oauth2.service_account import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload
from google import genai
from google.genai import types

# ================= ตั้งค่า =================
CREDENTIALS_FILE = "credentials.json"  # ไฟล์ Service Account JSON จาก Google Cloud
BACKUP_FOLDER_ID = os.getenv("BACKUP_FOLDER_ID", "1svT0rmOMiHK9GPvxDGEGWTJFdxLtp5ls")
STAGING_SHEET_ID = os.getenv("STAGING_SHEET_ID", "1hz6eUzO1gzXGypwCe65AwzyFLH_GoMA69hR_2rfgZi4")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")  # ใส่ API Key ของ Gemini (ถ้ามี)
PROCESSED_FOLDER_NAME = "Processed"
# ==========================================

SCOPES = [
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/spreadsheets",
]

IMAGE_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
}
IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")


def is_supported_image(file_meta: dict) -> bool:
    mime = (file_meta.get("mimeType") or "").lower()
    name = (file_meta.get("name") or "").lower()
    return mime in IMAGE_MIME_TYPES or name.endswith(IMAGE_EXTENSIONS)


def normalize_image_bytes(image_bytes: bytes, mime_type: str, file_name: str) -> tuple[bytes, str]:
    """แปลงไฟล์ HEIC/HEIF (จาก iPhone) เป็น JPEG เพื่อให้ OpenCV และ Gemini อ่านได้"""
    if mime_type in ("image/heic", "image/heif") or file_name.lower().endswith((".heic", ".heif")):
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=95)
        return out.getvalue(), "image/jpeg"
    return image_bytes, mime_type


def get_or_create_processed_folder(drive_service, parent_folder_id: str) -> str:
    """หาโฟลเดอร์ Processed ใน backup ถ้ายังไม่มีให้สร้างใหม่"""
    query = (
        f"name = '{PROCESSED_FOLDER_NAME}' and "
        f"'{parent_folder_id}' in parents and "
        f"mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    )
    res = drive_service.files().list(q=query, fields="files(id, name)").execute()
    files = res.get("files", [])
    if files:
        return files[0]["id"]

    metadata = {
        "name": PROCESSED_FOLDER_NAME,
        "mimeType": "application/vnd.google-apps.folder",
        "parents": [parent_folder_id],
    }
    folder = drive_service.files().create(body=metadata, fields="id").execute()
    return folder["id"]


def decode_qr_opencv(image_bytes: bytes) -> str | None:
    """ด่านที่ 1: อ่าน QR Code ด้วย OpenCV"""
    arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None
    detector = cv2.QRCodeDetector()
    data, _, _ = detector.detectAndDecode(img)
    return data.strip() if data else None


def read_ticket_with_gemini(image_bytes: bytes, mime_type: str) -> str | None:
    """ด่านที่ 2: ใช้ Gemini AI อ่านข้อมูลบนตั๋วกรณี QR อ่านไม่ออก"""
    if not GEMINI_API_KEY:
        return None
    client = genai.Client(api_key=GEMINI_API_KEY)
    prompt = (
        "อ่านข้อมูลจากรูปตั๋ว/E-Pass นี้ แล้วตอบกลับมาสั้นๆ เฉพาะ: "
        "ชื่อ-นามสกุล, รหัสอ้างอิง/Ticket ID, หรือเบอร์โทร ที่เห็นในรูป "
        "(ถ้าอ่านไม่ออกเลยให้ตอบว่า UNREADABLE)"
    )
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            prompt,
        ],
    )
    text = (response.text or "").strip()
    return None if not text or "UNREADABLE" in text.upper() else text


def main():
    creds = Credentials.from_service_account_file(CREDENTIALS_FILE, scopes=SCOPES)
    drive_service = build("drive", "v3", credentials=creds)
    gc = gspread.authorize(creds)
    sheet = gc.open_by_key(STAGING_SHEET_ID).sheet1

    # สร้างหัวตารางถ้ายังว่างอยู่
    if not sheet.get_all_values():
        sheet.append_row(["Processed_At", "File_Name", "Drive_Link", "Extracted_Data", "Method"])

    processed_folder_id = get_or_create_processed_folder(drive_service, BACKUP_FOLDER_ID)

    # ดึงรายชื่อไฟล์รูปในโฟลเดอร์ backup
    query = f"'{BACKUP_FOLDER_ID}' in parents and trashed = false"
    results = drive_service.files().list(
        q=query,
        fields="files(id, name, mimeType, webViewLink)",
    ).execute()

    files = [f for f in results.get("files", []) if is_supported_image(f)]
    if not files:
        print("ไม่พบรูปภาพใหม่ในโฟลเดอร์ backup")
        return

    print(f"พบรูปภาพใหม่ {len(files)} ไฟล์ กำลังประมวลผล...")

    for f in files:
        file_id = f["id"]
        file_name = f["name"]
        mime_type = f["mimeType"]
        web_link = f.get("webViewLink", "")

        # ดาวน์โหลดรูปเข้า Memory
        request = drive_service.files().get_media(fileId=file_id)
        buf = io.BytesIO()
        downloader = MediaIoBaseDownload(buf, request)
        done = False
        while not done:
            _, done = downloader.next_chunk()
        image_bytes, mime_type = normalize_image_bytes(buf.getvalue(), mime_type, file_name)

        # ด่าน 1: อ่าน QR Code
        extracted = decode_qr_opencv(image_bytes)
        method = "QR_OK"

        # ด่าน 2: ถ้าอ่าน QR ไม่ออก ใช้ AI
        if not extracted:
            extracted = read_ticket_with_gemini(image_bytes, mime_type)
            method = "AI_READ" if extracted else "MANUAL_CHECK"

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        sheet.append_row([now_str, file_name, web_link, extracted or "-", method])
        print(f"[{method}] {file_name} -> {extracted or '-'}")

        # ย้ายไฟล์ไปโฟลเดอร์ Processed
        drive_service.files().update(
            fileId=file_id,
            addParents=processed_folder_id,
            removeParents=BACKUP_FOLDER_ID,
            fields="id, parents",
        ).execute()

    print("ประมวลผลเสร็จสิ้น!")


if __name__ == "__main__":
    main()
