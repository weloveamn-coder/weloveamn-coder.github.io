/**
 * ============================================================================
 * โมดูลถอดรหัสฐานข้อมูลจุดสแกน (data/attendees.json)
 * - ไฟล์บน GitHub Pages ถูกเข้ารหัสด้วย AES-256-GCM โดย GitHub Actions
 * - คีย์ (ATTENDEES_DATA_KEY) ได้รับจาก GAS หลัง login สำเร็จเท่านั้น
 *   และเก็บใน sessionStorage (หายเมื่อปิดแท็บหรือ Logout)
 * - Cache ในเครื่อง (localStorage) ถูกเข้ารหัสด้วยคีย์เดียวกัน
 * ============================================================================
 */
(function (global) {
    'use strict';

    const KEY_STORAGE = 'w5_data_key';
    const AAD = new TextEncoder().encode('w5-attendees-v2');

    let cachedKeyB64 = null;
    let cachedKey = null;

    function bytesToB64(bytes) {
        let bin = '';
        const u8 = new Uint8Array(bytes);
        for (let i = 0; i < u8.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        }
        return btoa(bin);
    }

    function b64ToBytes(b64) {
        const bin = atob(String(b64));
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function isSupported() {
        return Boolean(global.crypto && global.crypto.subtle);
    }

    function setDataKey(b64) {
        cachedKeyB64 = null;
        cachedKey = null;
        if (b64) {
            sessionStorage.setItem(KEY_STORAGE, String(b64));
        } else {
            sessionStorage.removeItem(KEY_STORAGE);
        }
    }

    function hasDataKey() {
        return Boolean(sessionStorage.getItem(KEY_STORAGE));
    }

    async function getKey() {
        const b64 = sessionStorage.getItem(KEY_STORAGE);
        if (!b64 || !isSupported()) return null;
        if (b64 === cachedKeyB64 && cachedKey) return cachedKey;
        const raw = b64ToBytes(b64);
        if (raw.length !== 32) throw new Error('ATTENDEES_DATA_KEY ต้องมีขนาด 32 bytes (base64)');
        cachedKey = await global.crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
        cachedKeyB64 = b64;
        return cachedKey;
    }

    async function encryptJson(obj, key) {
        const iv = global.crypto.getRandomValues(new Uint8Array(12));
        const pt = new TextEncoder().encode(JSON.stringify(obj));
        const ct = await global.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, pt);
        return { alg: 'AES-256-GCM', iv: bytesToB64(iv), ct: bytesToB64(ct) };
    }

    async function decryptJson(env, key) {
        if (!env || env.alg !== 'AES-256-GCM' || !env.iv || !env.ct) {
            throw new Error('รูปแบบข้อมูลเข้ารหัสไม่ถูกต้อง');
        }
        const pt = await global.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: b64ToBytes(env.iv), additionalData: AAD },
            key,
            b64ToBytes(env.ct)
        );
        return JSON.parse(new TextDecoder().decode(pt));
    }

    /**
     * โหลด data/attendees.json แล้วถอดรหัส
     * คืนค่า { status: 'ok' | 'no_key' | 'not_configured' | 'decrypt_failed', attendees, updated_at }
     */
    async function fetchAttendees(url) {
        const res = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const file = await res.json();

        if (!file || !file.encrypted) {
            // ไฟล์รูปแบบเก่า (ไม่เข้ารหัส) — ไม่ใช้งานแล้ว
            return { status: 'not_configured', attendees: [], updated_at: file && file.updated_at };
        }
        if (!file.payload) {
            return { status: 'not_configured', attendees: [], updated_at: file.updated_at };
        }
        const key = await getKey();
        if (!key) {
            return { status: 'no_key', attendees: [], updated_at: file.updated_at };
        }
        try {
            const data = await decryptJson(file.payload, key);
            return { status: 'ok', attendees: Array.isArray(data.attendees) ? data.attendees : [], updated_at: file.updated_at };
        } catch (e) {
            return { status: 'decrypt_failed', attendees: [], updated_at: file.updated_at };
        }
    }

    /** บันทึกรายการลง localStorage แบบเข้ารหัส (ถ้าไม่มีคีย์จะไม่บันทึก) */
    async function saveEncryptedCache(storageKey, list) {
        const key = await getKey();
        if (!key) {
            localStorage.removeItem(storageKey);
            return false;
        }
        const env = await encryptJson({ attendees: list }, key);
        localStorage.setItem(storageKey, JSON.stringify(env));
        return true;
    }

    /** อ่าน cache ที่เข้ารหัสจาก localStorage (ลบ cache แบบ plaintext รุ่นเก่าทิ้งอัตโนมัติ) */
    async function loadEncryptedCache(storageKey) {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return [];
        let parsed;
        try {
            parsed = JSON.parse(raw);
        } catch (e) {
            localStorage.removeItem(storageKey);
            return [];
        }
        if (Array.isArray(parsed)) {
            // cache รุ่นเก่าที่เก็บข้อมูลส่วนบุคคลแบบไม่เข้ารหัส
            localStorage.removeItem(storageKey);
            return [];
        }
        const key = await getKey();
        if (!key) return [];
        try {
            const data = await decryptJson(parsed, key);
            return Array.isArray(data.attendees) ? data.attendees : [];
        } catch (e) {
            localStorage.removeItem(storageKey);
            return [];
        }
    }

    global.Wing5Attendees = {
        isSupported,
        setDataKey,
        hasDataKey,
        fetchAttendees,
        saveEncryptedCache,
        loadEncryptedCache
    };
})(window);
