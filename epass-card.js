/**
 * ============================================================================
 * โมดูลช่วยแสดง QR Code และสร้างไฟล์รูปภาพบัตร E-Pass (PNG)
 * ใช้ร่วมกันระหว่างหน้าลงทะเบียน (index.html) และหน้าค้นหาบัตร (dashboard/index.html)
 * ============================================================================
 */
(function (global) {
    'use strict';

    function formatAddress(summary, fallbackText) {
        if (fallbackText) return String(fallbackText);
        if (!summary) return '-';
        if (summary.address_text) return String(summary.address_text);
        const parts = [];
        if (summary.subdistrict) parts.push('ต.' + summary.subdistrict);
        if (summary.district) parts.push('อ.' + summary.district);
        if (summary.province) parts.push('จ.' + summary.province);
        return parts.length > 0 ? parts.join(' ') : '-';
    }

    function cleanVehiclePart(val) {
        const str = String(val || '').trim();
        return (!str || str === '-') ? '' : str;
    }

    function formatVehicle(summary) {
        if (!summary) return '-';
        const parts = [];
        const vType = cleanVehiclePart(summary.vehicle_type);
        const vBrand = cleanVehiclePart(summary.vehicle_brand);
        const vColor = cleanVehiclePart(summary.vehicle_color);
        const vPlate = cleanVehiclePart(summary.vehicle_plate);
        if (vType) parts.push(vType);
        if (vBrand) parts.push(vBrand);
        if (vColor) parts.push('สี' + vColor.replace(/^สี/, ''));
        if (vPlate) parts.push('ทะเบียน ' + vPlate);
        return parts.length > 0 ? parts.join(' • ') : '-';
    }

    const QR_CRYPTO_SECRET = 'Wing5-70th-EPass-QR-2026';
    const QR_ENC_PREFIX = 'W5QR1:';

    function bytesToBase64Url(bytes) {
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    async function getQrAesKey() {
        const enc = new TextEncoder();
        const hash = await global.crypto.subtle.digest('SHA-256', enc.encode(QR_CRYPTO_SECRET));
        return global.crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt']);
    }

    async function buildQrPayload(epassOrData) {
        if (epassOrData && typeof epassOrData === 'object') {
            const id = String(epassOrData.epass_id || epassOrData.id || '').trim().toUpperCase();
            const summary = epassOrData.summary || epassOrData;
            const json = JSON.stringify({
                v: 1,
                id: id,
                n: String(summary.parent_name || summary.n || '').trim(),
                p: String(summary.phone || summary.p || '').trim(),
                a: Number(summary.total_adults ?? summary.a ?? 1) || 1,
                c: Number(summary.children_count ?? summary.c ?? 0) || 0
            });
            try {
                if (global.crypto && global.crypto.subtle) {
                    const key = await getQrAesKey();
                    const iv = global.crypto.getRandomValues(new Uint8Array(12));
                    const cipher = await global.crypto.subtle.encrypt(
                        { name: 'AES-GCM', iv: iv },
                        key,
                        new TextEncoder().encode(json)
                    );
                    const combined = new Uint8Array(iv.length + cipher.byteLength);
                    combined.set(iv, 0);
                    combined.set(new Uint8Array(cipher), iv.length);
                    return QR_ENC_PREFIX + bytesToBase64Url(combined);
                }
            } catch (_) {
                // Fallback to plain JSON if WebCrypto is unavailable
            }
            return json;
        }
        return String(epassOrData || '');
    }

    async function renderQrCode(containerEl, epassOrData, size) {
        if (!containerEl || typeof global.QRCode !== 'function') return;
        const qrSize = size || 180;
        const payload = await buildQrPayload(epassOrData);
        containerEl.innerHTML = '';
        new global.QRCode(containerEl, {
            text: payload,
            width: qrSize,
            height: qrSize,
            colorDark: '#0a2540',
            colorLight: '#ffffff',
            correctLevel: global.QRCode.CorrectLevel.M
        });
    }

    function drawRoundRect(c, x, y, w, h, r) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.lineTo(x + w - r, y);
        c.quadraticCurveTo(x + w, y, x + w, y + r);
        c.lineTo(x + w, y + h - r);
        c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        c.lineTo(x + r, y + h);
        c.quadraticCurveTo(x, y + h, x, y + h - r);
        c.lineTo(x, y + r);
        c.quadraticCurveTo(x, y, x + r, y);
        c.closePath();
    }

    function wrapValueLines(c, text, firstLineMaxW, nextLineMaxW, regularFont) {
        c.font = regularFont;
        const lines = [];
        let currentLine = '';
        let maxW = firstLineMaxW;

        for (const ch of String(text)) {
            const testLine = currentLine + ch;
            if (c.measureText(testLine).width > maxW && currentLine.length > 0) {
                lines.push(currentLine.trimEnd());
                currentLine = ch === ' ' ? '' : ch;
                maxW = nextLineMaxW;
            } else {
                currentLine = testLine;
            }
        }
        if (currentLine) {
            lines.push(currentLine);
        }
        return lines.length > 0 ? lines : ['-'];
    }

    function parseTimestampMs(rawTs) {
        if (!rawTs) return Date.now();
        if (rawTs instanceof Date) return isNaN(rawTs.getTime()) ? Date.now() : rawTs.getTime();
        if (typeof rawTs === 'number') return isNaN(rawTs) ? Date.now() : rawTs;

        const str = String(rawTs).trim();
        if (!str || str === '-') return Date.now();

        // รูปแบบ DD/MM/YYYY หรือ D/M/YYYY (รองรับทั้ง ค.ศ. และ พ.ศ. และคั่นด้วยช่องว่างหรือจุลภาค)
        const dmyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[, T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
        if (dmyMatch) {
            let year = Number(dmyMatch[3]);
            if (year > 2400) year -= 543;
            const month = String(Number(dmyMatch[2])).padStart(2, '0');
            const day = String(Number(dmyMatch[1])).padStart(2, '0');
            const hour = String(Number(dmyMatch[4] || 0)).padStart(2, '0');
            const min = String(Number(dmyMatch[5] || 0)).padStart(2, '0');
            const sec = String(Number(dmyMatch[6] || 0)).padStart(2, '0');
            const ms = new Date(`${year}-${month}-${day}T${hour}:${min}:${sec}+07:00`).getTime();
            if (!isNaN(ms)) return ms;
        }

        // รูปแบบ YYYY-MM-DD HH:mm:ss หรือ ISO
        const normalized = str.includes('T') ? str : str.replace(' ', 'T');
        const hasTz = /[Zz]$|[+-]\d{2}:?\d{2}$/.test(normalized);
        let ms = new Date(hasTz ? normalized : `${normalized}+07:00`).getTime();
        if (!isNaN(ms)) return ms;

        ms = new Date(str).getTime();
        return isNaN(ms) ? Date.now() : ms;
    }

    function getRegistrationTypeLabel(ticketData) {
        const summary = (ticketData && ticketData.summary) || {};
        const regCutoffMs = new Date('2027-01-09T00:00:00+07:00').getTime();
        const rawTs = (ticketData && ticketData.timestamp) || summary.timestamp || '';
        const parsedTs = parseTimestampMs(rawTs);
        return (!isNaN(parsedTs) && parsedTs < regCutoffMs) ? 'ลงทะเบียนล่วงหน้า' : 'ลงทะเบียนหน้างาน';
    }

    async function downloadTicketPng(ticketData, qrContainerEl) {
        if (!ticketData || !qrContainerEl) return;
        const qrSource = qrContainerEl.querySelector('canvas') || qrContainerEl.querySelector('img');
        if (!qrSource) return;

        if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
        }

        const summary = ticketData.summary || {};
        const scale = 2;
        const logicalW = 540;
        const outerPad = 24;
        const cardX = outerPad;
        const cardY = outerPad;
        const cardW = logicalW - outerPad * 2;
        const cardR = 16;

        const qrBoxSize = 208;
        const qrBoxX = (logicalW - qrBoxSize) / 2;
        const qrBoxY = cardY + 96;

        const innerX = cardX + 20;
        const innerY = qrBoxY + qrBoxSize + 22;
        const innerW = cardW - 40;
        const innerPadX = 18;
        const innerPadY = 18;
        const innerR = 12;
        const contentMaxW = innerW - innerPadX * 2;

        const fontFamily = "'Prompt', Tahoma, sans-serif";
        const boldFont = `700 14.5px ${fontFamily}`;
        const regularFont = `400 14.5px ${fontFamily}`;
        const lineHeight = 23;
        const itemGap = 6;

        const addressText = formatAddress(summary, ticketData._addressText);
        const vehicleText = formatVehicle(summary);
        const totalAdults = Number(summary.total_adults || 0);
        const totalMale = Number(summary.total_male || 0);
        const totalFemale = Number(summary.total_female || 0);
        const childrenCount = Number(summary.children_count || 0);

        const regTypeLabel = getRegistrationTypeLabel(ticketData);

        const details = [
            { label: 'ประเภทการลงทะเบียน: ', value: regTypeLabel },
            { label: 'ผู้ลงทะเบียน: ', value: `${summary.parent_name || '-'} (${summary.nationality || '-'})` },
            { label: 'เบอร์โทร: ', value: String(summary.phone || '-') },
            { label: 'ภูมิลำเนา: ', value: addressText },
            { label: 'ยานพาหนะ: ', value: vehicleText },
            {
                label: 'ผู้เข้าร่วมทั้งหมด: ',
                value: `ผู้ใหญ่ ${totalAdults} คน (ชาย ${totalMale}, หญิง ${totalFemale}) | เด็ก ${childrenCount} คน`
            },
            { label: 'รายชื่อผู้ติดตาม: ', value: String(summary.followers_text || '-') },
            { label: 'รายชื่อเด็ก: ', value: String(summary.children_text || '-') }
        ];

        const measureCanvas = document.createElement('canvas');
        const mCtx = measureCanvas.getContext('2d');
        let totalTextHeight = 0;

        const layoutRows = details.map((item, idx) => {
            mCtx.font = boldFont;
            const labelW = mCtx.measureText(item.label).width;
            const firstMaxW = Math.max(80, contentMaxW - labelW);
            const wrapped = wrapValueLines(mCtx, item.value, firstMaxW, contentMaxW, regularFont);
            const blockH = wrapped.length * lineHeight + (idx < details.length - 1 ? itemGap : 0);
            totalTextHeight += blockH;
            return { label: item.label, labelW, lines: wrapped };
        });

        const innerH = innerPadY * 2 + totalTextHeight;
        const noticeGap = 12;
        const noticeX = innerX;
        const noticeY = innerY + innerH + noticeGap;
        const noticeW = innerW;
        const noticeH = 42;
        const noticeText = 'แสดง QR Code นี้ต่อเจ้าหน้าที่จุดคัดกรองหน้างาน หรือจุดรับของรางวัล';

        const cardH = (noticeY - cardY) + noticeH + 20;
        const logicalH = cardH + outerPad * 2;

        const canvas = document.createElement('canvas');
        canvas.width = logicalW * scale;
        canvas.height = logicalH * scale;
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, logicalW, logicalH);

        const bgGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
        bgGrad.addColorStop(0, '#eff6ff');
        bgGrad.addColorStop(1, '#ffffff');

        drawRoundRect(ctx, cardX, cardY, cardW, cardH, cardR);
        ctx.fillStyle = bgGrad;
        ctx.fill();

        ctx.save();
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#93c5fd';
        ctx.stroke();
        ctx.restore();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#0d6efd';
        ctx.font = `600 15px ${fontFamily}`;
        ctx.fillText('บัตรลงทะเบียนงานวันเด็ก กองบิน 5 ประจำปี 2570', logicalW / 2, cardY + 34);

        ctx.fillStyle = '#212529';
        ctx.font = `700 32px ${fontFamily}`;
        ctx.fillText(String(ticketData.epass_id || ''), logicalW / 2, cardY + 74);

        drawRoundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#e2e8f0';
        ctx.stroke();

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(qrSource, qrBoxX + 14, qrBoxY + 14, 180, 180);
        ctx.restore();

        drawRoundRect(ctx, innerX, innerY, innerW, innerH, innerR);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#dee2e6';
        ctx.stroke();

        ctx.textAlign = 'left';
        let curY = innerY + innerPadY + 15;

        layoutRows.forEach((row, idx) => {
            const startX = innerX + innerPadX;

            ctx.font = boldFont;
            ctx.fillStyle = '#1e293b';
            ctx.fillText(row.label, startX, curY);

            ctx.font = regularFont;
            ctx.fillStyle = '#212529';
            row.lines.forEach((lineText, lineIdx) => {
                const textX = lineIdx === 0 ? startX + row.labelW : startX;
                ctx.fillText(lineText, textX, curY);
                curY += lineHeight;
            });

            if (idx < layoutRows.length - 1) {
                curY += itemGap;
            }
        });

        drawRoundRect(ctx, noticeX, noticeY, noticeW, noticeH, 10);
        ctx.fillStyle = '#fef3c7';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#f59e0b';
        ctx.stroke();

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#78350f';
        ctx.font = `600 13.5px ${fontFamily}`;
        ctx.fillText(noticeText, logicalW / 2, noticeY + noticeH / 2 + 1);
        ctx.restore();

        const fileName = `EPass_${ticketData.epass_id}.png`;
        const dataUrl = canvas.toDataURL('image/png');
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');

        // 1. บนมือถือ: ใช้ Web Share API เพื่อให้กด "บันทึกรูปภาพ" ลงอัลบั้มรูป (Photos/Gallery) ได้โดยตรง
        if (isMobile && navigator.share && navigator.canShare) {
            try {
                const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
                if (blob) {
                    const file = new File([blob], fileName, { type: 'image/png' });
                    if (navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            files: [file],
                            title: `บัตร E-Pass ${ticketData.epass_id}`
                        });
                        return;
                    }
                }
            } catch (err) {
                if (err && err.name === 'AbortError') return; // ผู้ใช้กดยกเลิกเอง
            }
        }

        // 2. Fallback สำหรับ LINE Browser / มือถือที่ไม่รองรับ Web Share File:
        // แสดงรูปภาพเต็มจอให้แตะค้างเพื่อบันทึกลงอัลบั้มรูปได้ทันที
        if (isMobile) {
            showMobileSaveModal(dataUrl, fileName);
            return;
        }

        // 3. บนคอมพิวเตอร์: ดาวน์โหลดไฟล์ PNG ลงเครื่องโดยตรง
        const link = document.createElement('a');
        link.download = fileName;
        link.href = dataUrl;
        link.click();
    }

    function showMobileSaveModal(dataUrl, fileName) {
        let overlay = document.getElementById('w5EpassSaveOverlay');
        if (overlay) overlay.remove();

        overlay = document.createElement('div');
        overlay.id = 'w5EpassSaveOverlay';
        overlay.style.cssText =
            'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.88);' +
            'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
            'padding:16px;overflow-y:auto;';

        overlay.innerHTML =
            '<div style="max-width:420px;width:100%;text-align:center;color:#fff;">' +
            '  <div style="font-size:15px;font-weight:700;margin-bottom:8px;color:#fde047;">' +
            '    แตะค้างที่รูปภาพด้านล่าง แล้วเลือก "บันทึกรูปภาพ" ลงอัลบั้ม' +
            '  </div>' +
            '  <img src="' + dataUrl + '" alt="E-Pass" ' +
            '    style="width:100%;max-height:70vh;object-fit:contain;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,0.45);-webkit-touch-callout:default;">' +
            '  <div style="display:flex;gap:10px;justify-content:center;margin-top:14px;">' +
            '    <a href="' + dataUrl + '" download="' + fileName + '" ' +
            '      style="background:#16a34a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600;font-size:14px;">' +
            '      ดาวน์โหลดไฟล์' +
            '    </a>' +
            '    <button type="button" id="w5EpassSaveCloseBtn" ' +
            '      style="background:#e2e8f0;color:#0f172a;border:none;padding:10px 20px;border-radius:999px;font-weight:600;font-size:14px;cursor:pointer;">' +
            '      ปิดหน้าต่าง' +
            '    </button>' +
            '  </div>' +
            '</div>';

        document.body.appendChild(overlay);
        document.getElementById('w5EpassSaveCloseBtn').addEventListener('click', function () {
            overlay.remove();
        });
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) overlay.remove();
        });
    }

    global.Wing5EPass = {
        formatAddress: formatAddress,
        formatVehicle: formatVehicle,
        getRegistrationTypeLabel: getRegistrationTypeLabel,
        renderQrCode: renderQrCode,
        downloadTicketPng: downloadTicketPng
    };
})(window);
