#!/usr/bin/env node
/**
 * ดึงรายชื่อจาก GAS (export_attendees) -> ลดข้อมูล (Data Minimization) -> เข้ารหัส AES-256-GCM
 * -> เขียน data/attendees.json สำหรับจุดสแกน Local-First
 *
 * ENV:
 *   GAS_SCRIPT_URL        Web app URL (/exec)
 *   GAS_EXPORT_SECRET     Secret สำหรับ export_attendees (ถ้าไม่ตั้ง จะใช้ GAS_API_SECRET)
 *   ATTENDEES_DATA_KEY    คีย์ 32 bytes แบบ base64 (openssl rand -base64 32) ต้องตรงกับ Script Properties ใน GAS
 *
 * โหมดทดสอบ: node build-attendees.mjs --input raw.json  (อ่านข้อมูลดิบจากไฟล์แทนการเรียก GAS)
 */
import fs from 'node:fs';
import crypto from 'node:crypto';

const OUT_PATH = 'data/attendees.json';
const AAD = Buffer.from('w5-attendees-v2');

const TITLE_PREFIXES = [
    'นางสาว', 'เด็กชาย', 'เด็กหญิง', 'นาง', 'นาย', 'ด.ช.', 'ด.ญ.', 'น.ส.',
    'Mrs.', 'Mr.', 'Ms.', 'Miss', 'Mrs', 'Mr', 'Ms'
];

const segmenter = new Intl.Segmenter('th', { granularity: 'grapheme' });

function maskWord(word) {
    const g = Array.from(segmenter.segment(word), s => s.segment);
    if (g.length === 0) return '';
    const keep = g.length <= 3 ? 1 : 2;
    return g.slice(0, keep).join('') + '***';
}

export function maskName(fullName) {
    let name = String(fullName || '').trim();
    if (!name) return '';
    let prefix = '';
    for (const p of TITLE_PREFIXES) {
        if (name.toLowerCase().startsWith(p.toLowerCase())) {
            prefix = name.slice(0, p.length);
            name = name.slice(p.length).trim();
            break;
        }
    }
    const masked = name.split(/\s+/).filter(Boolean).map(maskWord).join(' ');
    return (prefix ? prefix + ' ' : '') + masked;
}

export function minimize(record) {
    return {
        epass_id: String(record.epass_id || '').trim().toUpperCase(),
        parent_name: maskName(record.parent_name),
        total_adults: Number(record.total_adults) || 0,
        children_count: Number(record.children_count) || 0,
        checked_in: Boolean(record.checked_in)
    };
}

function loadKey() {
    const b64 = process.env.ATTENDEES_DATA_KEY || '';
    if (!b64) {
        throw new Error('ATTENDEES_DATA_KEY is not set. Refusing to publish attendees.json without encryption.');
    }
    const key = Buffer.from(b64, 'base64');
    if (key.length !== 32) {
        throw new Error('ATTENDEES_DATA_KEY must decode to exactly 32 bytes (use: openssl rand -base64 32)');
    }
    return key;
}

function encrypt(plaintext, key) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(AAD);
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final(), cipher.getAuthTag()]);
    return { alg: 'AES-256-GCM', iv: iv.toString('base64'), ct: ct.toString('base64') };
}

function digest(plaintext, key) {
    // คีย์แยกสำหรับตรวจว่าข้อมูลเปลี่ยนหรือไม่ (ไม่ให้ commit ทุกรอบเพราะ IV สุ่มใหม่)
    const digestKey = crypto.createHash('sha256').update('w5-digest-v2:').update(key).digest();
    return crypto.createHmac('sha256', digestKey).update(plaintext).digest('base64');
}

async function fetchFromGas() {
    const url = process.env.GAS_SCRIPT_URL;
    const secret = process.env.GAS_EXPORT_SECRET || process.env.GAS_API_SECRET || '';
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'export_attendees', secret }),
        redirect: 'follow'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data.status !== 'success' || !Array.isArray(data.attendees)) {
        throw new Error('Invalid response from GAS: status=' + data.status + ' message=' + (data.message || ''));
    }
    return data.attendees;
}

async function main() {
    const key = loadKey();
    const inputIdx = process.argv.indexOf('--input');
    let raw;
    if (inputIdx !== -1) {
        const parsed = JSON.parse(fs.readFileSync(process.argv[inputIdx + 1], 'utf8'));
        raw = Array.isArray(parsed) ? parsed : parsed.attendees;
    } else {
        raw = await fetchFromGas();
    }

    const attendees = raw.map(minimize).filter(a => a.epass_id);
    const plaintext = JSON.stringify({ attendees });
    const newDigest = digest(plaintext, key);

    try {
        const prev = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
        if (prev && prev.digest === newDigest) {
            console.log('No changes (' + attendees.length + ' attendees).');
            return;
        }
    } catch (e) { /* ไม่มีไฟล์เดิม */ }

    const out = {
        v: 2,
        encrypted: true,
        updated_at: new Date().toISOString(),
        digest: newDigest,
        payload: encrypt(plaintext, key)
    };
    fs.mkdirSync('data', { recursive: true });
    fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + '\n');
    console.log('Synced ' + attendees.length + ' attendees (minimized + encrypted).');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    main().catch(err => {
        console.error(err.message || err);
        process.exit(1);
    });
}
