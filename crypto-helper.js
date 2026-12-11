/**
 * ============================================================================
 * โมดูลเข้ารหัสรับ-ส่งข้อมูล API (End-to-End Payload Encryption)
 * มาตรฐาน: AES-256-CBC (PKCS#7) + HMAC-SHA256 (Encrypt-then-MAC) + Anti-Replay
 * รองรับทั้ง Web Crypto API (HTTPS / localhost) และ Pure-JS Fallback (file://)
 * ============================================================================
 */
(function (global) {
    'use strict';

    const PROTOCOL_VERSION = '1';
    const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000; // ยอมรับความคลาดเคลื่อนเวลาไม่เกิน 10 นาที

    function utf8Encode(str) {
        if (typeof TextEncoder !== 'undefined') {
            return new TextEncoder().encode(String(str));
        }
        const utf8 = unescape(encodeURIComponent(String(str)));
        const arr = new Uint8Array(utf8.length);
        for (let i = 0; i < utf8.length; i++) {
            arr[i] = utf8.charCodeAt(i);
        }
        return arr;
    }

    function utf8Decode(bytes) {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        if (typeof TextDecoder !== 'undefined') {
            return new TextDecoder('utf-8').decode(u8);
        }
        let bin = '';
        for (let i = 0; i < u8.length; i++) {
            bin += String.fromCharCode(u8[i]);
        }
        return decodeURIComponent(escape(bin));
    }

    function bytesToBase64(bytes) {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < u8.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunkSize));
        }
        return btoa(binary);
    }

    function base64ToBytes(b64) {
        const binary = atob(String(b64));
        const out = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            out[i] = binary.charCodeAt(i);
        }
        return out;
    }

    function getRandomBytes(length) {
        const out = new Uint8Array(length);
        if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
            global.crypto.getRandomValues(out);
        } else {
            for (let i = 0; i < length; i++) {
                out[i] = Math.floor(Math.random() * 256);
            }
        }
        return out;
    }

    function bytesToHex(bytes) {
        let hex = '';
        for (let i = 0; i < bytes.length; i++) {
            hex += bytes[i].toString(16).padStart(2, '0');
        }
        return hex;
    }

    function timingSafeEqual(a, b) {
        if (!a || !b || a.length !== b.length) return false;
        let diff = 0;
        for (let i = 0; i < a.length; i++) {
            diff |= (a[i] ^ b[i]);
        }
        return diff === 0;
    }

    // ------------------------------------------------------------------------
    // Pure-JS SHA-256 & HMAC-SHA256 (ใช้เมื่อรันผ่าน file:// ที่ไม่มี crypto.subtle)
    // ------------------------------------------------------------------------
    const SHA256_K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];

    function jsSha256(msgBytes) {
        const len = msgBytes.length;
        const bitLenHi = Math.floor((len * 8) / 0x100000000);
        const bitLenLo = (len * 8) >>> 0;
        const padLen = (((len + 8) >> 6) + 1) * 64;
        const padded = new Uint8Array(padLen);
        padded.set(msgBytes);
        padded[len] = 0x80;
        const view = new DataView(padded.buffer);
        view.setUint32(padLen - 8, bitLenHi, false);
        view.setUint32(padLen - 4, bitLenLo, false);

        let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
        let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
        const w = new Uint32Array(64);

        for (let off = 0; off < padLen; off += 64) {
            for (let i = 0; i < 16; i++) {
                w[i] = view.getUint32(off + i * 4, false);
            }
            for (let i = 16; i < 64; i++) {
                const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
                const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
            for (let i = 0; i < 64; i++) {
                const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                const ch = (e & f) ^ (~e & g);
                const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
                const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const temp2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + temp1) >>> 0;
                d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
            }
            h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
            h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
        }

        const out = new Uint8Array(32);
        const outView = new DataView(out.buffer);
        [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, idx) => outView.setUint32(idx * 4, val, false));
        return out;
    }

    function jsHmacSha256(keyBytes, msgBytes) {
        let k = keyBytes.length > 64 ? jsSha256(keyBytes) : keyBytes;
        const ipad = new Uint8Array(64);
        const opad = new Uint8Array(64);
        for (let i = 0; i < 64; i++) {
            const kb = i < k.length ? k[i] : 0;
            ipad[i] = kb ^ 0x36;
            opad[i] = kb ^ 0x5c;
        }
        const inner = new Uint8Array(64 + msgBytes.length);
        inner.set(ipad);
        inner.set(msgBytes, 64);
        const innerHash = jsSha256(inner);

        const outer = new Uint8Array(64 + 32);
        outer.set(opad);
        outer.set(innerHash, 64);
        return jsSha256(outer);
    }

    // ------------------------------------------------------------------------
    // Pure-JS AES-256-CBC (Fallback เมื่อไม่มี crypto.subtle)
    // ------------------------------------------------------------------------
    const SBOX = new Uint8Array([
        0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
        0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
        0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
        0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
        0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
        0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
        0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
        0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
        0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
        0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
        0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
        0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
        0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
        0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
        0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
        0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
    ]);
    const INV_SBOX = new Uint8Array(256);
    for (let i = 0; i < 256; i++) INV_SBOX[SBOX[i]] = i;
    const RCON = [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

    function xtime(a) { return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff; }
    function gmul(a, b) {
        let p = 0;
        for (let i = 0; i < 8; i++) {
            if (b & 1) p ^= a;
            a = xtime(a);
            b >>= 1;
        }
        return p;
    }

    function expandKey256(key) {
        const w = new Uint8Array(240);
        w.set(key.subarray(0, 32));
        let bytesGen = 32, rconIter = 1;
        while (bytesGen < 240) {
            let t0 = w[bytesGen - 4], t1 = w[bytesGen - 3], t2 = w[bytesGen - 2], t3 = w[bytesGen - 1];
            if (bytesGen % 32 === 0) {
                const tmp = t0;
                t0 = SBOX[t1] ^ RCON[rconIter++];
                t1 = SBOX[t2];
                t2 = SBOX[t3];
                t3 = SBOX[tmp];
            } else if (bytesGen % 32 === 16) {
                t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3];
            }
            w[bytesGen] = w[bytesGen - 32] ^ t0;
            w[bytesGen + 1] = w[bytesGen - 31] ^ t1;
            w[bytesGen + 2] = w[bytesGen - 30] ^ t2;
            w[bytesGen + 3] = w[bytesGen - 29] ^ t3;
            bytesGen += 4;
        }
        return w;
    }

    function aesEncryptBlock(block, w) {
        const s = new Uint8Array(block);
        for (let i = 0; i < 16; i++) s[i] ^= w[i];
        for (let rnd = 1; rnd <= 14; rnd++) {
            for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
            let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
            t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
            t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
            if (rnd < 14) {
                for (let c = 0; c < 4; c++) {
                    const i = c * 4, a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
                    s[i] = gmul(a0, 2) ^ gmul(a1, 3) ^ a2 ^ a3;
                    s[i + 1] = a0 ^ gmul(a1, 2) ^ gmul(a2, 3) ^ a3;
                    s[i + 2] = a0 ^ a1 ^ gmul(a2, 2) ^ gmul(a3, 3);
                    s[i + 3] = gmul(a0, 3) ^ a1 ^ a2 ^ gmul(a3, 2);
                }
            }
            const off = rnd * 16;
            for (let i = 0; i < 16; i++) s[i] ^= w[off + i];
        }
        return s;
    }

    function aesDecryptBlock(block, w) {
        const s = new Uint8Array(block);
        for (let i = 0; i < 16; i++) s[i] ^= w[224 + i];
        for (let rnd = 13; rnd >= 0; rnd--) {
            let t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
            t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
            t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
            for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
            const off = rnd * 16;
            for (let i = 0; i < 16; i++) s[i] ^= w[off + i];
            if (rnd > 0) {
                for (let c = 0; c < 4; c++) {
                    const i = c * 4, a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
                    s[i] = gmul(a0, 0x0e) ^ gmul(a1, 0x0b) ^ gmul(a2, 0x0d) ^ gmul(a3, 0x09);
                    s[i + 1] = gmul(a0, 0x09) ^ gmul(a1, 0x0e) ^ gmul(a2, 0x0b) ^ gmul(a3, 0x0d);
                    s[i + 2] = gmul(a0, 0x0d) ^ gmul(a1, 0x09) ^ gmul(a2, 0x0e) ^ gmul(a3, 0x0b);
                    s[i + 3] = gmul(a0, 0x0b) ^ gmul(a1, 0x0d) ^ gmul(a2, 0x09) ^ gmul(a3, 0x0e);
                }
            }
        }
        return s;
    }

    function jsAesCbcEncrypt(ptBytes, keyBytes, ivBytes) {
        const w = expandKey256(keyBytes);
        const padLen = 16 - (ptBytes.length % 16);
        const padded = new Uint8Array(ptBytes.length + padLen);
        padded.set(ptBytes);
        padded.fill(padLen, ptBytes.length);

        const out = new Uint8Array(padded.length);
        let prev = ivBytes;
        const blk = new Uint8Array(16);
        for (let off = 0; off < padded.length; off += 16) {
            for (let i = 0; i < 16; i++) blk[i] = padded[off + i] ^ prev[i];
            const enc = aesEncryptBlock(blk, w);
            out.set(enc, off);
            prev = enc;
        }
        return out;
    }

    function jsAesCbcDecrypt(ctBytes, keyBytes, ivBytes) {
        if (ctBytes.length === 0 || ctBytes.length % 16 !== 0) {
            throw new Error('Invalid ciphertext block length');
        }
        const w = expandKey256(keyBytes);
        const out = new Uint8Array(ctBytes.length);
        let prev = ivBytes;
        for (let off = 0; off < ctBytes.length; off += 16) {
            const slice = ctBytes.subarray(off, off + 16);
            const dec = aesDecryptBlock(slice, w);
            for (let i = 0; i < 16; i++) out[off + i] = dec[i] ^ prev[i];
            prev = slice;
        }
        const padLen = out[out.length - 1];
        if (padLen < 1 || padLen > 16) {
            throw new Error('Invalid PKCS#7 padding');
        }
        for (let i = out.length - padLen; i < out.length; i++) {
            if (out[i] !== padLen) throw new Error('Invalid PKCS#7 padding bytes');
        }
        return out.subarray(0, out.length - padLen);
    }

    // ------------------------------------------------------------------------
    // Unified Crypto Primitives (Web Crypto API + Pure-JS Fallback)
    // ------------------------------------------------------------------------
    const hasSubtle = Boolean(global.crypto && global.crypto.subtle);

    async function deriveKeys(secret) {
        const encSeed = utf8Encode('W5_ENC_KEY_V1:' + secret);
        const macSeed = utf8Encode('W5_MAC_KEY_V1:' + secret);

        if (hasSubtle) {
            const [encRaw, macRaw] = await Promise.all([
                global.crypto.subtle.digest('SHA-256', encSeed),
                global.crypto.subtle.digest('SHA-256', macSeed)
            ]);
            const [encKey, macKey] = await Promise.all([
                global.crypto.subtle.importKey('raw', encRaw, { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']),
                global.crypto.subtle.importKey('raw', macRaw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
            ]);
            return { mode: 'subtle', encKey, macKey };
        }

        return {
            mode: 'js',
            encRaw: jsSha256(encSeed),
            macRaw: jsSha256(macSeed)
        };
    }

    async function encryptEnvelope(payloadObj, secret) {
        const keys = await deriveKeys(secret);
        const plaintextBytes = utf8Encode(JSON.stringify(payloadObj));
        const iv = getRandomBytes(16);
        const nonce = bytesToHex(getRandomBytes(16));
        const ts = Date.now();

        let ctBytes;
        if (keys.mode === 'subtle') {
            const ctBuf = await global.crypto.subtle.encrypt({ name: 'AES-CBC', iv }, keys.encKey, plaintextBytes);
            ctBytes = new Uint8Array(ctBuf);
        } else {
            ctBytes = jsAesCbcEncrypt(plaintextBytes, keys.encRaw, iv);
        }

        const ivB64 = bytesToBase64(iv);
        const ctB64 = bytesToBase64(ctBytes);
        const authString = `${PROTOCOL_VERSION}.${ts}.${nonce}.${ivB64}.${ctB64}`;
        const authBytes = utf8Encode(authString);

        let macBytes;
        if (keys.mode === 'subtle') {
            const sigBuf = await global.crypto.subtle.sign('HMAC', keys.macKey, authBytes);
            macBytes = new Uint8Array(sigBuf);
        } else {
            macBytes = jsHmacSha256(keys.macRaw, authBytes);
        }

        return {
            v: PROTOCOL_VERSION,
            ts: ts,
            nonce: nonce,
            iv: ivB64,
            ct: ctB64,
            mac: bytesToBase64(macBytes)
        };
    }

    async function decryptEnvelope(env, secret) {
        if (!env || typeof env !== 'object') {
            throw new Error('รูปแบบข้อมูลตอบกลับไม่ถูกต้อง');
        }
        // กรณีเซิร์ฟเวอร์ตอบ Error แบบไม่เข้ารหัส (เช่น GAS_API_SECRET ไม่ตรงกันจึงไม่สามารถสร้างลายเซ็นได้)
        if (!env.ct || !env.mac) {
            return env;
        }
        if (String(env.v) !== PROTOCOL_VERSION) {
            throw new Error('เวอร์ชันการเข้ารหัสไม่ตรงกัน');
        }
        const tsNum = Number(env.ts);
        if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > MAX_CLOCK_SKEW_MS) {
            throw new Error('เวลาของข้อมูลตอบกลับหมดอายุ (Clock Skew)');
        }

        const keys = await deriveKeys(secret);
        const authString = `${env.v}.${env.ts}.${env.nonce}.${env.iv}.${env.ct}`;
        const authBytes = utf8Encode(authString);
        const macBytes = base64ToBytes(env.mac);

        let validMac = false;
        if (keys.mode === 'subtle') {
            validMac = await global.crypto.subtle.verify('HMAC', keys.macKey, macBytes, authBytes);
        } else {
            const expectedMac = jsHmacSha256(keys.macRaw, authBytes);
            validMac = timingSafeEqual(expectedMac, macBytes);
        }

        if (!validMac) {
            throw new Error('ลายเซ็นความปลอดภัย (HMAC) ของข้อมูลตอบกลับไม่ถูกต้อง');
        }

        const ivBytes = base64ToBytes(env.iv);
        const ctBytes = base64ToBytes(env.ct);
        let ptBytes;
        if (keys.mode === 'subtle') {
            const ptBuf = await global.crypto.subtle.decrypt({ name: 'AES-CBC', iv: ivBytes }, keys.encKey, ctBytes);
            ptBytes = new Uint8Array(ptBuf);
        } else {
            ptBytes = jsAesCbcDecrypt(ctBytes, keys.encRaw, ivBytes);
        }

        return JSON.parse(utf8Decode(ptBytes));
    }

    async function postEncrypted(url, secret, payloadObj) {
        if (!secret) {
            throw new Error('ยังไม่ได้ตั้งค่า GAS_API_SECRET สำหรับเข้ารหัสข้อมูล');
        }
        const envelope = await encryptEnvelope(payloadObj, secret);
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(envelope)
        });
        const rawJson = await response.json();
        return decryptEnvelope(rawJson, secret);
    }

    async function postEncryptedWithRetry(url, secret, payloadObj, maxRetries = 2) {
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                const res = await postEncrypted(url, secret, payloadObj);
                if (res && res.status === 'error' && res.message && res.message.includes('หนาแน่น') && attempt < maxRetries) {
                    const waitMs = 450 + Math.floor(Math.random() * 650);
                    await new Promise(r => setTimeout(r, waitMs));
                    continue;
                }
                return res;
            } catch (err) {
                if (attempt === maxRetries) throw err;
                const waitMs = 500 + Math.floor(Math.random() * 800);
                await new Promise(r => setTimeout(r, waitMs));
            }
        }
    }

    global.Wing5Api = {
        postEncrypted: postEncrypted,
        postEncryptedWithRetry: postEncryptedWithRetry,
        encryptEnvelope: encryptEnvelope,
        decryptEnvelope: decryptEnvelope
    };
})(window);
