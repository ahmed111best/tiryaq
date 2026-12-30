'use strict';
/* مخزن ذاكرة بنفس واجهة PostgreSQL — للاختبارات والتطوير المحلي فقط.
   لا يُستخدم في الإنتاج إلا إذا ضُبط ALLOW_MEMORY_DB=1 صراحة (البيانات تضيع عند إعادة التشغيل). */
const crypto = require('crypto');

class MemoryStore {
  constructor() {
    this.kind = 'memory';
    this.facilities = new Map();
    this.users = new Map();       // email -> user
    this.sessions = new Map();    // tokenHash -> {userId, expiresAt}
    this.inventory = new Map();   // facilityId|caseId -> row
    this.bookings = new Map();    // ref -> booking
    this.reports = [];
    this._queue = Promise.resolve();
  }
  /* قفل تسلسلي يحاكي ذرية المعاملة في اختبارات التزامن */
  _lock(fn) {
    const run = this._queue.then(fn, fn);
    this._queue = run.then(() => {}, () => {});
    return run;
  }
  async init() {}
  async health() {
    const all = [...this.facilities.values()];
    return { total: all.length, approved: all.filter((f) => f.status === 'approved').length };
  }
  async listApprovedFacilities() {
    return [...this.facilities.values()]
      .filter((f) => f.status === 'approved')
      .map((f) => ({ ...f, inventory: [...this.inventory.values()].filter((i) => i.facility_id === f.id) }));
  }
  async listCities() {
    const seen = new Map();
    for (const f of this.facilities.values()) if (f.status === 'approved') seen.set(f.city, f.city_name);
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }
  async createFacilityWithUser({ facility, user, passwordHash, status }) {
    return this._lock(() => {
      if (this.users.has(user.email)) { const e = new Error('email_exists'); e.code = 'email_exists'; throw e; }
      const fac = {
        id: crypto.randomUUID(), name: facility.name, type: facility.type, city: facility.city,
        city_name: facility.cityName, district: facility.district, phone: facility.phone,
        address: facility.address, lat: facility.lat, lng: facility.lng, open24: facility.open24,
        verified: false, status, created_at: new Date()
      };
      const usr = {
        id: crypto.randomUUID(), facility_id: fac.id, name: user.name, email: user.email,
        password_hash: passwordHash, role: 'owner', created_at: new Date()
      };
      this.facilities.set(fac.id, fac);
      this.users.set(usr.email, usr);
      return { facility: fac, user: usr };
    });
  }
  async findUserByEmail(email) {
    const u = this.users.get(email);
    if (!u) return null;
    const f = this.facilities.get(u.facility_id);
    return { ...u, facility_name: f.name, facility_status: f.status };
  }
  async createSession(userId, tokenHash, expiresAt) { this.sessions.set(tokenHash, { userId, expiresAt }); }
  async findSession(tokenHash) {
    const s = this.sessions.get(tokenHash);
    if (!s || new Date(s.expiresAt) <= new Date()) return null;
    const u = [...this.users.values()].find((x) => x.id === s.userId);
    if (!u) return null;
    const f = this.facilities.get(u.facility_id);
    return { id: u.id, facility_id: u.facility_id, name: u.name, email: u.email, role: u.role,
             facility_name: f.name, facility_status: f.status };
  }
  async deleteSession(tokenHash) { this.sessions.delete(tokenHash); }
  async getFacility(id) { return this.facilities.get(id) || null; }
  async getInventory(facilityId) {
    return [...this.inventory.values()].filter((i) => i.facility_id === facilityId);
  }
  async upsertInventory(facilityId, caseId, { doses, batch, expiryDate }) {
    const row = {
      facility_id: facilityId, case_id: caseId, doses, batch: batch || '',
      expiry_date: expiryDate || null, confirmed_at: new Date(), updated_at: new Date()
    };
    this.inventory.set(facilityId + '|' + caseId, row);
    return row;
  }
  async confirmInventory(facilityId, caseId) {
    const row = this.inventory.get(facilityId + '|' + caseId);
    if (!row) return null;
    row.confirmed_at = new Date(); row.updated_at = new Date();
    return row;
  }
  async createReport(facilityId, caseId, kind, note) {
    const r = { id: crypto.randomUUID(), facility_id: facilityId, case_id: caseId, kind, note: note || '', created_at: new Date() };
    this.reports.unshift(r);
    return r;
  }
  async listReports(limit = 50) {
    return this.reports
      .filter((r) => { const f = this.facilities.get(r.facility_id); return f && f.status === 'approved'; })
      .slice(0, limit)
      .map((r) => ({ ...r, facility_name: this.facilities.get(r.facility_id).name, city_name: this.facilities.get(r.facility_id).city_name }));
  }
  async book({ facilityId, caseId, name, phone, ref, expiresAt }) {
    return this._lock(() => {
      const fac = this.facilities.get(facilityId);
      const inv = this.inventory.get(facilityId + '|' + caseId);
      if (!fac || fac.status !== 'approved' || !inv || inv.doses <= 0) return null;
      if (this.bookings.has(ref)) { const e = new Error('ref_conflict'); e.code = 'ref_conflict'; throw e; }
      inv.doses -= 1; inv.updated_at = new Date();
      const b = {
        id: crypto.randomUUID(), ref, facility_id: facilityId, case_id: caseId,
        patient_name: name || '', phone, status: 'held',
        expires_at: expiresAt, created_at: new Date(), resolved_at: null, facility_name: fac.name
      };
      this.bookings.set(ref, b);
      return b;
    });
  }
  async _resolve(ref, predicate, newStatus, restore) {
    return this._lock(() => {
      const b = this.bookings.get(ref);
      if (!b || b.status !== 'held' || !predicate(b)) return null;
      b.status = newStatus; b.resolved_at = new Date();
      if (restore) {
        const inv = this.inventory.get(b.facility_id + '|' + b.case_id);
        if (inv) { inv.doses += 1; inv.updated_at = new Date(); }
      }
      return b;
    });
  }
  async cancelBooking(ref, phone) { return this._resolve(ref, (b) => b.phone === phone, 'cancelled', true); }
  async fulfillBooking(facilityId, ref) { return this._resolve(ref, (b) => b.facility_id === facilityId, 'fulfilled', false); }
  async getBooking(ref, phone) {
    const b = this.bookings.get(ref);
    if (!b || b.phone !== phone) return null;
    return { ...b, facility_name: this.facilities.get(b.facility_id).name };
  }
  async expireBookings() {
    return this._lock(() => {
      let n = 0;
      for (const b of this.bookings.values()) {
        if (b.status === 'held' && new Date(b.expires_at) <= new Date()) {
          b.status = 'expired'; b.resolved_at = new Date(); n++;
          const inv = this.inventory.get(b.facility_id + '|' + b.case_id);
          if (inv) { inv.doses += 1; inv.updated_at = new Date(); }
        }
      }
      return n;
    });
  }
  async facilityBookings(facilityId, limit = 100) {
    return [...this.bookings.values()].filter((b) => b.facility_id === facilityId)
      .sort((a, b) => b.created_at - a.created_at).slice(0, limit);
  }
  async listFacilitiesByStatus(status) {
    return [...this.facilities.values()].filter((f) => f.status === status);
  }
  async approveFacility(id) {
    const f = this.facilities.get(id);
    if (!f) return null;
    f.status = 'approved'; f.verified = true;
    return f;
  }
  async close() {}
}

module.exports = { MemoryStore };
