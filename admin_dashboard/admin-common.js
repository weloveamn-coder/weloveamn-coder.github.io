/**
 * โมดูลกลางสำหรับหน้า Admin Dashboard (Auth + API + Helper)
 */
(function (global) {
    'use strict';

    const APP_CONFIG = global.APP_CONFIG || {};
    const GAS_SCRIPT_URL = APP_CONFIG.GAS_SCRIPT_URL || '';
    const GAS_API_SECRET = APP_CONFIG.GAS_API_SECRET || '';
    const HAS_REAL_BACKEND = Boolean(GAS_SCRIPT_URL && !GAS_SCRIPT_URL.includes('YOUR_DEPLOYMENT_ID'));

    const DEMO_DATA = {
        stats: {
            total_families: 2,
            checked_in_families: 1,
            gift_claimed_families: 0,
            total_adults: 4,
            total_adult_male: 2,
            total_adult_female: 2,
            total_children: 3,
            child_male: 2,
            child_female: 1,
            checked_in_children: 2
        },
        registrations: [
            {
                timestamp: '2026-12-05 08:15:00',
                epass_id: 'W5-70-DEMO01',
                parent_name: 'นายสมชาย ใจดี (ข้อมูลตัวอย่าง)',
                phone: '0812345678',
                nationality: 'ไทย',
                parent_gender: 'ชาย',
                follower_male: 0,
                follower_female: 1,
                total_adults: 2,
                followers_summary: 'นางสมหญิง ใจดี (หญิง, ไทย)',
                subdistrict: 'เกาะหลัก',
                district: 'เมืองประจวบคีรีขันธ์',
                province: 'ประจวบคีรีขันธ์',
                vehicle_type: 'รถยนต์เก๋ง',
                vehicle_brand: 'Toyota',
                vehicle_color: 'ขาว',
                vehicle_plate: 'กข 1234 ประจวบคีรีขันธ์',
                children_count: 2,
                children_summary: 'ด.ช. ต้นกล้า (ชาย, 7 ปี), ด.ญ. ใบบัว (หญิง, 5 ปี)',
                checkin_status: 'เข้างานแล้ว',
                checkin_time: '2026-12-05 08:20:00',
                gift_status: 'ยังไม่รับ',
                gift_time: '-'
            },
            {
                timestamp: '2026-12-05 08:18:00',
                epass_id: 'W5-70-DEMO02',
                parent_name: 'นางสาวสุดา รักชาติ (ข้อมูลตัวอย่าง)',
                phone: '0898765432',
                nationality: 'ไทย',
                parent_gender: 'หญิง',
                follower_male: 0,
                follower_female: 0,
                total_adults: 1,
                followers_summary: '-',
                subdistrict: 'อ่าวน้อย',
                district: 'เมืองประจวบคีรีขันธ์',
                province: 'ประจวบคีรีขันธ์',
                vehicle_type: 'รถกระบะ / SUV',
                vehicle_brand: 'Isuzu',
                vehicle_color: 'เทา / บรอนซ์เงิน',
                vehicle_plate: 'ขค 5678 ประจวบคีรีขันธ์',
                children_count: 0,
                children_summary: '-',
                checkin_status: 'ยังไม่เข้างาน',
                checkin_time: '-',
                gift_status: 'ยังไม่รับ',
                gift_time: '-'
            }
        ]
    };

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[ch]);
    }

    async function callGasApi(payload) {
        return global.Wing5Api.postEncrypted(GAS_SCRIPT_URL, GAS_API_SECRET, payload);
    }

    async function callGasApiWithRetry(payload, maxRetries = 2) {
        return global.Wing5Api.postEncryptedWithRetry(GAS_SCRIPT_URL, GAS_API_SECRET, payload, maxRetries);
    }

    function getAuthToken() {
        return sessionStorage.getItem('w5_admin_token') || '';
    }

    function setAuthToken(token) {
        if (token) {
            sessionStorage.setItem('w5_admin_token', token);
        } else {
            sessionStorage.removeItem('w5_admin_token');
        }
    }

    function showLoginView(message = '') {
        const appEl = document.getElementById('adminApp');
        const loginEl = document.getElementById('loginSection');
        const errEl = document.getElementById('loginError');
        if (appEl) appEl.classList.add('d-none');
        if (loginEl) loginEl.classList.remove('d-none');
        if (errEl) {
            if (message) {
                errEl.textContent = message;
                errEl.classList.remove('d-none');
            } else {
                errEl.classList.add('d-none');
            }
        }
    }

    function showAdminView() {
        const loginEl = document.getElementById('loginSection');
        const appEl = document.getElementById('adminApp');
        if (loginEl) loginEl.classList.add('d-none');
        if (appEl) appEl.classList.remove('d-none');
    }

    function initAdminAuth(onAuthenticated) {
        const loginForm = document.getElementById('adminLoginForm');
        const logoutBtn = document.getElementById('logoutBtn');
        const togglePwdBtn = document.getElementById('togglePasswordBtn');
        const pwdInput = document.getElementById('adminPassword');

        if (togglePwdBtn && pwdInput) {
            togglePwdBtn.addEventListener('click', () => {
                const isPassword = pwdInput.type === 'password';
                pwdInput.type = isPassword ? 'text' : 'password';
                const icon = togglePwdBtn.querySelector('i');
                if (icon) {
                    icon.classList.toggle('bi-eye', !isPassword);
                    icon.classList.toggle('bi-eye-slash', isPassword);
                }
            });
        }

        if (loginForm) {
            loginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const password = document.getElementById('adminPassword').value;
                const loginBtn = document.getElementById('loginBtn');

                if (!HAS_REAL_BACKEND) {
                    setAuthToken('demo-token');
                    showAdminView();
                    if (onAuthenticated) onAuthenticated();
                    return;
                }

                loginBtn.disabled = true;
                loginBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>กำลังตรวจสอบ...';

                try {
                    const res = await callGasApi({ action: 'login', password });
                    if (res.status === 'success') {
                        setAuthToken(res.token);
                        showAdminView();
                        if (onAuthenticated) onAuthenticated();
                    } else {
                        showLoginView(res.message || 'รหัสผ่านไม่ถูกต้อง');
                    }
                } catch (err) {
                    showLoginView('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้: ' + err.message);
                } finally {
                    loginBtn.disabled = false;
                    loginBtn.innerHTML = '<i class="bi bi-unlock-fill me-1"></i> เข้าสู่ระบบ';
                }
            });
        }

        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                setAuthToken('');
                const pwdEl = document.getElementById('adminPassword');
                if (pwdEl) pwdEl.value = '';
                showLoginView('');
            });
        }

        if (getAuthToken()) {
            showAdminView();
            if (onAuthenticated) onAuthenticated();
        } else {
            showLoginView('');
        }
    }

    function buildStatsFromRegistrations(list) {
        const stats = {
            total_families: list.length,
            checked_in_families: 0,
            gift_claimed_families: 0,
            total_adults: 0,
            total_adult_male: 0,
            total_adult_female: 0,
            total_children: 0,
            child_male: 0,
            child_female: 0,
            checked_in_children: 0
        };
        list.forEach(r => {
            if (r.checkin_status === 'เข้างานแล้ว') {
                stats.checked_in_families += 1;
                stats.checked_in_children += Number(r.children_count || 0);
            }
            if (r.gift_status === 'รับแล้ว') stats.gift_claimed_families += 1;
            const adults = Number(r.total_adults || 0);
            const male = (r.parent_gender === 'ชาย' ? 1 : 0) + Number(r.follower_male || 0);
            const female = (r.parent_gender === 'หญิง' ? 1 : 0) + Number(r.follower_female || 0);
            stats.total_adults += adults;
            stats.total_adult_male += male;
            stats.total_adult_female += female;
            stats.total_children += Number(r.children_count || 0);
        });
        return stats;
    }

    async function fetchStaticJsonFallback() {
        try {
            const resp = await fetch('../data/registrations.json?t=' + Date.now(), { cache: 'no-store' });
            if (!resp.ok) return null;
            const json = await resp.json();
            const list = Array.isArray(json) ? json : (json.registrations || []);
            return {
                status: 'success',
                _fromStaticFallback: true,
                stats: json.stats || buildStatsFromRegistrations(list),
                registrations: list
            };
        } catch (e) {
            return null;
        }
    }

    async function fetchDashboardData() {
        if (!HAS_REAL_BACKEND) {
            return DEMO_DATA;
        }
        try {
            const res = await callGasApiWithRetry({
                action: 'getDashboard',
                token: getAuthToken()
            });
            if (res.status !== 'success') {
                if (res.message && res.message.includes('หมดอายุ')) {
                    setAuthToken('');
                    showLoginView('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
                    throw new Error('SESSION_EXPIRED');
                }
                const fallback = await fetchStaticJsonFallback();
                if (fallback) return fallback;
                throw new Error(res.message || 'ไม่สามารถโหลดข้อมูลได้');
            }
            try {
                localStorage.setItem('w5_admin_dashboard_cache', JSON.stringify(res));
            } catch (e) {}
            return res;
        } catch (err) {
            if (err.message === 'SESSION_EXPIRED') throw err;
            const fallback = await fetchStaticJsonFallback();
            if (fallback) return fallback;
            try {
                const cached = localStorage.getItem('w5_admin_dashboard_cache');
                if (cached) return JSON.parse(cached);
            } catch (e) {}
            throw err;
        }
    }

    global.Wing5Admin = {
        HAS_REAL_BACKEND,
        DEMO_DATA,
        escapeHtml,
        callGasApi,
        callGasApiWithRetry,
        getAuthToken,
        setAuthToken,
        showLoginView,
        showAdminView,
        initAdminAuth,
        fetchDashboardData
    };
})(window);
