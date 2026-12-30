'use strict';
/* ترياق — خادم HTTP مدمج في Node (بدون framework) + API حقيقي + ملفات ثابتة */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { CASES, CASE_IDS } = require('./cases');
const auth = require('./auth');

const ROOT = path.join(__dirname, '..');
const HOLD_MINUTES = Number(process.env.BOOKING_HOLD_MINUTES || 30);
const SESSION_DAYS = 7;
const PAGES = ['emergency', 'results', 'map', 'bookings', 'rabies', 'facility', 'alerts', 'coverage', 'saved', 'how', 'faq'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8'
};

/* ---------- أدوات ---------- */
function sendJson(res, status, obj, extraHeaders) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...(extraHeaders || {})
  });
  res.end(body);
}
function fail(res, status, error, message) { sendJson(res, status, { error, message }); }

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('bad_json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function sessionCookie(token, req) {
  const secure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
  return `tiryaq_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}

/* حد معدل بسيط لكل IP */
const rateBuckets = new Map();
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const arr = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  rateBuckets.set(key, arr);
  return arr.length > limit;
}

const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 200);
const egyptPhone = (v) => /^01[0125]\d{8}$/.test(String(v || '').replace(/[\s-]/g, ''));
const normPhone = (v) => String(v || '').replace(/[\s-]/g, '');
function slugifyCity(name, given) {
  const g = str(given, 40).toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (g) return g;
  const known = { 'القاهرة': 'cairo', 'الجيزة': 'giza', 'الإسكندرية': 'alex', 'المنصورة': 'mansoura',
    'طنطا': 'tanta', 'الإسماعيلية': 'ismailia', 'أسيوط': 'asyut', 'الأقصر': 'luxor' };
  return known[str(name, 60)] || ('city-' + Buffer.from(str(name, 60)).toString('hex').slice(0, 12));
}
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371, dLat = (lat2 - lat1) * Math.PI / 180, dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* تشكيل منشأة للواجهة بنفس شكل بيانات العرض القديمة، لكن من قاعدة البيانات فقط */
function shapeFacility(f, userLat, userLng, now) {
  const stock = {};
  for (const inv of f.inventory || []) {
    const confirmedAt = new Date(inv.confirmed_at);
    const expiry = inv.expiry_date ? new Date(inv.expiry_date) : null;
    stock[inv.case_id] = {
      doses: inv.doses,
      confirmedMins: Math.max(0, Math.round((now - confirmedAt.getTime()) / 60000)),
      confirmedAt: confirmedAt.toISOString(),
      expiryDays: expiry ? Math.ceil((expiry.getTime() - now) / 86400000) : 0,
      expiryDate: inv.expiry_date ? String(inv.expiry_date).slice(0, 10) : null,
      batch: inv.batch || ''
    };
  }
  let distanceKm = null, etaMin = null;
  if (userLat != null && userLng != null && f.lat != null && f.lng != null) {
    distanceKm = Math.round(haversineKm(userLat, userLng, Number(f.lat), Number(f.lng)) * 10) / 10;
    etaMin = Math.max(3, Math.round(distanceKm * 2.2)); /* تقدير تقريبي داخل مدينة */
  }
  /* إحداثيات خريطة مرسومة من خطوط الطول/العرض داخل حدود مصر، أو مركز الخريطة */
  const mapX = f.lng != null ? Math.min(92, Math.max(8, ((Number(f.lng) - 25) / (36 - 25)) * 100)) : 50;
  const mapY = f.lat != null ? Math.min(92, Math.max(8, (1 - (Number(f.lat) - 22) / (32 - 22)) * 100)) : 50;
  return {
    id: f.id, name: f.name, type: f.type, city: f.city, cityName: f.city_name,
    district: f.district, phone: f.phone, address: f.address || '',
    lat: f.lat != null ? Number(f.lat) : null, lng: f.lng != null ? Number(f.lng) : null,
    distanceKm, etaMin, etaEstimated: etaMin != null, mapX, mapY,
    open24: !!f.open24, verified: !!f.verified, rating: null, stock
  };
}
function shapeBooking(b) {
  return {
    ref: b.ref, facilityId: b.facility_id, facilityName: b.facility_name || undefined,
    caseId: b.case_id, patientName: b.patient_name, phone: b.phone, status: b.status,
    expiresAt: new Date(b.expires_at).toISOString(), createdAt: new Date(b.created_at).toISOString()
  };
}
function shapeInventoryRow(inv) {
  return {
    caseId: inv.case_id, doses: inv.doses, batch: inv.batch || '',
    expiryDate: inv.expiry_date ? String(inv.expiry_date).slice(0, 10) : null,
    confirmedAt: new Date(inv.confirmed_at).toISOString(),
    confirmedMins: Math.max(0, Math.round((Date.now() - new Date(inv.confirmed_at).getTime()) / 60000))
  };
}

/* تنبيهات من البيانات الحقيقية: نفاد/انخفاض/صلاحية/تأكيد قديم + بلاغات المنشآت */
function buildAlerts(facilities, reports, now) {
  const caseName = Object.fromEntries(CASES.map((c) => [c.id, c.name]));
  const alerts = [];
  for (const f of facilities) {
    for (const inv of f.inventory || []) {
      const base = { facilityId: f.id, facilityName: f.name, city: f.city_name, caseId: inv.case_id, caseName: caseName[inv.case_id] };
      const confirmedMins = Math.round((now - new Date(inv.confirmed_at).getTime()) / 60000);
      const expiryDays = inv.expiry_date ? Math.ceil((new Date(inv.expiry_date).getTime() - now) / 86400000) : null;
      if (inv.doses <= 0) alerts.push({ ...base, kind: 'zero', severity: 'critical', text: `نفد مخزون ${caseName[inv.case_id]} في ${f.name}` });
      else if (inv.doses <= 3) alerts.push({ ...base, kind: 'low', severity: 'warn', text: `مخزون منخفض: ${inv.doses} جرعة ${caseName[inv.case_id]} في ${f.name}` });
      if (inv.doses > 0 && expiryDays != null && expiryDays <= 30)
        alerts.push({ ...base, kind: 'expiry', severity: 'warn', text: expiryDays < 0
          ? `صلاحية ${caseName[inv.case_id]} منتهية في ${f.name} — يجب سحبها`
          : `صلاحية ${caseName[inv.case_id]} تنتهي خلال ${expiryDays} يوم في ${f.name}` });
      if (confirmedMins > 180)
        alerts.push({ ...base, kind: 'stale', severity: 'info', text: `بيانات ${caseName[inv.case_id]} في ${f.name} لم تُؤكد منذ ${Math.round(confirmedMins / 60)} ساعة` });
    }
  }
  for (const r of reports || []) {
    alerts.push({
      facilityId: r.facility_id, facilityName: r.facility_name, city: r.city_name,
      caseId: r.case_id, caseName: caseName[r.case_id], kind: 'report-' + r.kind,
      severity: r.kind === 'shortage' ? 'warn' : 'info', at: new Date(r.created_at).toISOString(),
      text: (r.kind === 'shortage' ? 'بلاغ نقص' : 'بلاغ قرب انتهاء صلاحية') +
        ` — ${caseName[r.case_id]} في ${r.facility_name}${r.note ? ': ' + r.note : ''}`
    });
  }
  const order = { critical: 0, warn: 1, info: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

/* ---------- إنشاء الخادم ---------- */
function createApp(store, opts = {}) {
  const adminToken = opts.adminToken != null ? opts.adminToken : (process.env.ADMIN_TOKEN || '');
  const autoApprove = opts.autoApprove != null ? opts.autoApprove : process.env.AUTO_APPROVE_FACILITIES === 'true';

  async function currentUser(req) {
    const token = parseCookies(req).tiryaq_session;
    if (!token) return null;
    return store.findSession(auth.hashToken(token));
  }
  async function startSession(res, req, userId) {
    const token = auth.newSessionToken();
    await store.createSession(userId, auth.hashToken(token), new Date(Date.now() + SESSION_DAYS * 86400000));
    return sessionCookie(token, req);
  }
  const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });
  const publicFacility = (f) => ({ id: f.id, name: f.name, status: f.status || f.facility_status });

  async function handleApi(req, res, url) {
    const p = url.pathname;
    const method = req.method;
    const ip = req.socket.remoteAddress || 'unknown';
    /* انتهاء الاحتفاظات قبل أي قراءة/حجز حتى لا تظهر جرعات محتجزة منتهية */
    if (method !== 'GET' || p.startsWith('/api/facilities') || p.startsWith('/api/bookings') || p.startsWith('/api/alerts')) {
      try { await store.expireBookings(); } catch (e) { console.error('expireBookings', e.message); }
    }

    if (p === '/api/health' && method === 'GET') {
      try {
        const h = await store.health();
        return sendJson(res, 200, { ok: true, db: store.kind, facilities: h.total, approvedFacilities: h.approved, time: new Date().toISOString() });
      } catch (e) { return sendJson(res, 503, { ok: false, error: 'db_unavailable', message: 'قاعدة البيانات غير متاحة حاليًا' }); }
    }

    if (p === '/api/meta' && method === 'GET') {
      const [cities, h] = await Promise.all([store.listCities(), store.health()]);
      return sendJson(res, 200, {
        mode: 'real', cases: CASES, cities,
        facilityCount: h.total, approvedCount: h.approved, holdMinutes: HOLD_MINUTES
      });
    }

    if (p === '/api/facilities' && method === 'GET') {
      const lat = url.searchParams.get('lat'), lng = url.searchParams.get('lng');
      const userLat = lat != null && lat !== '' && isFinite(Number(lat)) ? Number(lat) : null;
      const userLng = lng != null && lng !== '' && isFinite(Number(lng)) ? Number(lng) : null;
      const rows = await store.listApprovedFacilities();
      const now = Date.now();
      return sendJson(res, 200, { facilities: rows.map((f) => shapeFacility(f, userLat, userLng, now)), serverTime: new Date(now).toISOString() });
    }

    if (p === '/api/alerts' && method === 'GET') {
      const [rows, reports] = await Promise.all([store.listApprovedFacilities(), store.listReports(50)]);
      return sendJson(res, 200, { alerts: buildAlerts(rows, reports, Date.now()) });
    }

    /* ----- الحجز العام ----- */
    if (p === '/api/bookings' && method === 'POST') {
      if (rateLimited('book:' + ip, 30, 60000)) return fail(res, 429, 'rate_limited', 'محاولات كثيرة — انتظر دقيقة وحاول مجددًا');
      const body = await readBody(req);
      const facilityId = str(body.facilityId, 64), caseId = str(body.caseId, 32);
      const name = str(body.name, 80), phone = normPhone(body.phone);
      if (!CASE_IDS.has(caseId)) return fail(res, 400, 'bad_case', 'حالة غير معروفة');
      if (!facilityId) return fail(res, 400, 'bad_facility', 'اختر منشأة');
      if (!egyptPhone(phone)) return fail(res, 400, 'bad_phone', 'رقم موبايل مصري صحيح مطلوب لإتمام الحجز وإلغائه (11 رقمًا يبدأ بـ 01)');
      const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60000);
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const booking = await store.book({ facilityId, caseId, name, phone, ref: auth.newRefCode(), expiresAt });
          if (!booking) return fail(res, 409, 'out_of_stock', 'نفد المخزون في هذه المنشأة أو لم تعد معتمدة — اختر البديل التالي واتصل بالمنشأة');
          return sendJson(res, 201, { booking: shapeBooking(booking) });
        } catch (e) {
          if (e.code !== 'ref_conflict' || attempt === 2) throw e;
        }
      }
    }
    const bookingMatch = p.match(/^\/api\/bookings\/([A-Za-z0-9-]+)(\/cancel)?$/);
    if (bookingMatch && method === 'GET' && !bookingMatch[2]) {
      const phone = normPhone(url.searchParams.get('phone'));
      const b = phone ? await store.getBooking(bookingMatch[1].toUpperCase(), phone) : null;
      if (!b) return fail(res, 404, 'not_found', 'لا يوجد حجز بهذا الرقم المرجعي ورقم الموبايل');
      return sendJson(res, 200, { booking: shapeBooking(b) });
    }
    if (bookingMatch && method === 'POST' && bookingMatch[2]) {
      const body = await readBody(req);
      const phone = normPhone(body.phone);
      if (!egyptPhone(phone)) return fail(res, 400, 'bad_phone', 'اكتب رقم الموبايل المستخدم في الحجز');
      const b = await store.cancelBooking(bookingMatch[1].toUpperCase(), phone);
      if (!b) return fail(res, 404, 'not_cancellable', 'الحجز غير موجود أو لم يعد نشطًا');
      return sendJson(res, 200, { booking: shapeBooking(b) });
    }

    /* ----- تسجيل منشأة + مسؤول / دخول / خروج ----- */
    if (p === '/api/auth/register' && method === 'POST') {
      if (rateLimited('auth:' + ip, 10, 60000)) return fail(res, 429, 'rate_limited', 'محاولات كثيرة — انتظر دقيقة');
      const body = await readBody(req);
      const f = body.facility || {}, u = body.user || {};
      const facility = {
        name: str(f.name, 120), type: str(f.type, 60) || 'مستشفى عام',
        cityName: str(f.cityName || f.city, 60), district: str(f.district, 80),
        phone: normPhone(f.phone), address: str(f.address, 200),
        lat: f.lat != null && f.lat !== '' && isFinite(Number(f.lat)) ? Number(f.lat) : null,
        lng: f.lng != null && f.lng !== '' && isFinite(Number(f.lng)) ? Number(f.lng) : null,
        open24: f.open24 !== false
      };
      facility.city = slugifyCity(facility.cityName, f.city);
      const user = { name: str(u.name, 80), email: str(u.email, 160).toLowerCase(), password: String(u.password || '') };
      if (!facility.name || !facility.cityName) return fail(res, 400, 'bad_facility', 'اسم المنشأة والمدينة مطلوبان');
      if (!egyptPhone(facility.phone) && !/^0\d{8,10}$/.test(facility.phone))
        return fail(res, 400, 'bad_phone', 'رقم هاتف المنشأة غير صحيح');
      if (!user.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email))
        return fail(res, 400, 'bad_user', 'اسم المسؤول وبريد إلكتروني صحيح مطلوبان');
      if (user.password.length < 8) return fail(res, 400, 'weak_password', 'كلمة المرور 8 أحرف على الأقل');
      const passwordHash = await auth.hashPassword(user.password);
      try {
        const created = await store.createFacilityWithUser({
          facility, user, passwordHash, status: autoApprove ? 'approved' : 'pending'
        });
        const cookie = await startSession(res, req, created.user.id);
        return sendJson(res, 201, { user: publicUser(created.user), facility: publicFacility(created.facility) },
          { 'Set-Cookie': cookie });
      } catch (e) {
        if (e.code === 'email_exists') return fail(res, 409, 'email_exists', 'هذا البريد مسجل بالفعل — سجّل الدخول بدلًا من إنشاء حساب جديد');
        throw e;
      }
    }
    if (p === '/api/auth/login' && method === 'POST') {
      if (rateLimited('auth:' + ip, 10, 60000)) return fail(res, 429, 'rate_limited', 'محاولات كثيرة — انتظر دقيقة');
      const body = await readBody(req);
      const email = str(body.email, 160).toLowerCase();
      const found = await store.findUserByEmail(email);
      const ok = found && await auth.verifyPassword(String(body.password || ''), found.password_hash);
      if (!ok) return fail(res, 401, 'bad_credentials', 'البريد أو كلمة المرور غير صحيحة');
      const cookie = await startSession(res, req, found.id);
      return sendJson(res, 200, {
        user: publicUser(found),
        facility: { id: found.facility_id, name: found.facility_name, status: found.facility_status }
      }, { 'Set-Cookie': cookie });
    }
    if (p === '/api/auth/logout' && method === 'POST') {
      const token = parseCookies(req).tiryaq_session;
      if (token) await store.deleteSession(auth.hashToken(token));
      return sendJson(res, 200, { ok: true },
        { 'Set-Cookie': 'tiryaq_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0' });
    }
    if (p === '/api/auth/me' && method === 'GET') {
      const me = await currentUser(req);
      if (!me) return fail(res, 401, 'unauthorized', 'سجّل الدخول أولًا');
      return sendJson(res, 200, {
        user: publicUser(me),
        facility: { id: me.facility_id, name: me.facility_name, status: me.facility_status }
      });
    }

    /* ----- لوحة المنشأة (تتطلب جلسة) ----- */
    if (p.startsWith('/api/facility/')) {
      const me = await currentUser(req);
      if (!me) return fail(res, 401, 'unauthorized', 'سجّل دخول المنشأة أولًا');
      const facilityId = me.facility_id;

      if (p === '/api/facility/inventory' && method === 'GET') {
        const [fac, inv] = await Promise.all([store.getFacility(facilityId), store.getInventory(facilityId)]);
        return sendJson(res, 200, {
          facility: { id: fac.id, name: fac.name, status: fac.status, city: fac.city, cityName: fac.city_name },
          inventory: inv.map(shapeInventoryRow)
        });
      }
      const invMatch = p.match(/^\/api\/facility\/inventory\/([a-z]+)(\/confirm)?$/);
      if (invMatch && CASE_IDS.has(invMatch[1])) {
        const caseId = invMatch[1];
        if (method === 'PUT' && !invMatch[2]) {
          const body = await readBody(req);
          const doses = Number(body.doses);
          if (!Number.isInteger(doses) || doses < 0 || doses > 100000)
            return fail(res, 400, 'bad_doses', 'عدد الجرعات يجب أن يكون عددًا صحيحًا غير سالب');
          const expiryDate = body.expiryDate ? str(body.expiryDate, 10) : null;
          if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate))
            return fail(res, 400, 'bad_expiry', 'تاريخ الصلاحية بصيغة YYYY-MM-DD');
          const item = await store.upsertInventory(facilityId, caseId,
            { doses, batch: str(body.batch, 60), expiryDate });
          return sendJson(res, 200, { item: shapeInventoryRow(item) });
        }
        if (method === 'POST' && invMatch[2]) {
          const item = await store.confirmInventory(facilityId, caseId);
          if (!item) return fail(res, 404, 'no_inventory', 'لا يوجد مخزون مسجل لهذه الحالة بعد — احفظ عدد الجرعات أولًا');
          return sendJson(res, 200, { item: shapeInventoryRow(item) });
        }
      }
      if (p === '/api/facility/reports' && method === 'POST') {
        const body = await readBody(req);
        if (!CASE_IDS.has(str(body.caseId, 32))) return fail(res, 400, 'bad_case', 'حالة غير معروفة');
        if (!['shortage', 'expiry'].includes(body.kind)) return fail(res, 400, 'bad_kind', 'نوع بلاغ غير معروف');
        const report = await store.createReport(facilityId, body.caseId, body.kind, str(body.note, 300));
        return sendJson(res, 201, { report: { id: report.id, caseId: report.case_id, kind: report.kind } });
      }
      if (p === '/api/facility/bookings' && method === 'GET') {
        const rows = await store.facilityBookings(facilityId);
        return sendJson(res, 200, { bookings: rows.map(shapeBooking) });
      }
      const fulfillMatch = p.match(/^\/api\/facility\/bookings\/([A-Za-z0-9-]+)\/fulfill$/);
      if (fulfillMatch && method === 'POST') {
        const b = await store.fulfillBooking(facilityId, fulfillMatch[1].toUpperCase());
        if (!b) return fail(res, 404, 'not_found', 'حجز غير موجود أو لم يعد نشطًا');
        return sendJson(res, 200, { booking: shapeBooking(b) });
      }
      return fail(res, 404, 'not_found', 'مسار غير معروف');
    }

    /* ----- إدارة المنصة: اعتماد المنشآت ----- */
    if (p.startsWith('/api/admin/')) {
      if (!adminToken) return fail(res, 503, 'admin_disabled', 'اعتماد المنشآت غير مفعّل: اضبط ADMIN_TOKEN في بيئة الخادم');
      if (!auth.safeEqual(req.headers['x-admin-token'], adminToken))
        return fail(res, 401, 'unauthorized', 'توكن الإدارة غير صحيح');
      if (p === '/api/admin/facilities' && method === 'GET') {
        const status = ['pending', 'approved', 'suspended'].includes(url.searchParams.get('status'))
          ? url.searchParams.get('status') : 'pending';
        const rows = await store.listFacilitiesByStatus(status);
        return sendJson(res, 200, {
          facilities: rows.map((f) => ({
            id: f.id, name: f.name, type: f.type, city: f.city, cityName: f.city_name,
            district: f.district, phone: f.phone, status: f.status,
            createdAt: new Date(f.created_at).toISOString()
          }))
        });
      }
      const approveMatch = p.match(/^\/api\/admin\/facilities\/([0-9a-fA-F-]{36})\/approve$/);
      if (approveMatch && method === 'POST') {
        const fac = await store.approveFacility(approveMatch[1]);
        if (!fac) return fail(res, 404, 'not_found', 'منشأة غير موجودة');
        return sendJson(res, 200, { facility: publicFacility(fac) });
      }
      return fail(res, 404, 'not_found', 'مسار غير معروف');
    }

    return fail(res, 404, 'not_found', 'مسار API غير معروف');
  }

  function serveStatic(req, res, url) {
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const clean = pathname.replace(/^\//, '');
    if (PAGES.includes(clean)) pathname = '/' + clean + '.html';
    /* لا نخدم كود الخادم أو الاختبارات أو الأسرار */
    if (/^\/(server|tests|screenshots|node_modules)\//.test(pathname) ||
        /(^|\/)\./.test(pathname) || pathname === '/package.json' || pathname === '/render.yaml') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('غير موجود');
    }
    const filePath = path.normalize(path.join(ROOT, pathname));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('ممنوع'); }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('غير موجود'); }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
      else { res.writeHead(405); res.end('Method Not Allowed'); }
    } catch (e) {
      console.error(req.method, url.pathname, e);
      if (!res.headersSent) fail(res, e.status || 500, 'server_error', 'حدث خطأ في الخادم — حاول مجددًا، وفي طارئ اتصل بالإسعاف 123');
    }
  });
  return server;
}

module.exports = { createApp, buildAlerts, shapeFacility };
