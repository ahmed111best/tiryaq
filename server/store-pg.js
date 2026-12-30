'use strict';
/* طبقة بيانات PostgreSQL — الحجز ذري داخل معاملة واحدة */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

function poolConfig(connectionString) {
  const cfg = { connectionString, max: 5, idleTimeoutMillis: 30000 };
  if (/sslmode=require/i.test(connectionString) || /neon\.tech/i.test(connectionString) || process.env.PGSSL === '1') {
    cfg.ssl = { rejectUnauthorized: false };
  }
  return cfg;
}

class PgStore {
  constructor(connectionString) {
    this.pool = new Pool(poolConfig(connectionString));
    this.kind = 'postgres';
  }
  async init() {
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await this.pool.query(sql);
  }
  async health() {
    await this.pool.query('SELECT 1');
    const r = await this.pool.query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE status='approved')::int AS approved FROM facilities`);
    return r.rows[0];
  }
  async listApprovedFacilities() {
    const facs = await this.pool.query(
      `SELECT * FROM facilities WHERE status='approved' ORDER BY created_at`);
    if (!facs.rows.length) return [];
    const inv = await this.pool.query(
      `SELECT i.* FROM inventory i JOIN facilities f ON f.id=i.facility_id WHERE f.status='approved'`);
    const byFac = new Map(facs.rows.map((f) => [f.id, { ...f, inventory: [] }]));
    for (const row of inv.rows) if (byFac.has(row.facility_id)) byFac.get(row.facility_id).inventory.push(row);
    return [...byFac.values()];
  }
  async listCities() {
    const r = await this.pool.query(
      `SELECT DISTINCT city AS id, city_name AS name FROM facilities WHERE status='approved' ORDER BY city_name`);
    return r.rows;
  }
  async createFacilityWithUser({ facility, user, passwordHash, status }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const f = await client.query(
        `INSERT INTO facilities (name,type,city,city_name,district,phone,address,lat,lng,open24,status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [facility.name, facility.type, facility.city, facility.cityName, facility.district,
         facility.phone, facility.address, facility.lat, facility.lng, facility.open24, status]);
      const u = await client.query(
        `INSERT INTO facility_users (facility_id,name,email,password_hash,role)
         VALUES ($1,$2,$3,$4,'owner') RETURNING id,facility_id,name,email,role`,
        [f.rows[0].id, user.name, user.email, passwordHash]);
      await client.query('COMMIT');
      return { facility: f.rows[0], user: u.rows[0] };
    } catch (e) {
      await client.query('ROLLBACK');
      if (e.code === '23505') { const err = new Error('email_exists'); err.code = 'email_exists'; throw err; }
      throw e;
    } finally { client.release(); }
  }
  async findUserByEmail(email) {
    const r = await this.pool.query(
      `SELECT u.*, f.name AS facility_name, f.status AS facility_status
       FROM facility_users u JOIN facilities f ON f.id=u.facility_id WHERE u.email=$1`, [email]);
    return r.rows[0] || null;
  }
  async createSession(userId, tokenHash, expiresAt) {
    await this.pool.query('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,$3)',
      [tokenHash, userId, expiresAt]);
  }
  async findSession(tokenHash) {
    const r = await this.pool.query(
      `SELECT u.id,u.facility_id,u.name,u.email,u.role, f.name AS facility_name, f.status AS facility_status
       FROM sessions s JOIN facility_users u ON u.id=s.user_id JOIN facilities f ON f.id=u.facility_id
       WHERE s.token_hash=$1 AND s.expires_at > now()`, [tokenHash]);
    return r.rows[0] || null;
  }
  async deleteSession(tokenHash) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash]);
  }
  async getFacility(id) {
    const r = await this.pool.query('SELECT * FROM facilities WHERE id=$1', [id]);
    return r.rows[0] || null;
  }
  async getInventory(facilityId) {
    const r = await this.pool.query('SELECT * FROM inventory WHERE facility_id=$1 ORDER BY case_id', [facilityId]);
    return r.rows;
  }
  async upsertInventory(facilityId, caseId, { doses, batch, expiryDate }) {
    const r = await this.pool.query(
      `INSERT INTO inventory (facility_id,case_id,doses,batch,expiry_date,confirmed_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,now(),now())
       ON CONFLICT (facility_id,case_id) DO UPDATE
         SET doses=EXCLUDED.doses, batch=EXCLUDED.batch, expiry_date=EXCLUDED.expiry_date,
             confirmed_at=now(), updated_at=now()
       RETURNING *`, [facilityId, caseId, doses, batch || '', expiryDate || null]);
    return r.rows[0];
  }
  async confirmInventory(facilityId, caseId) {
    const r = await this.pool.query(
      `UPDATE inventory SET confirmed_at=now(), updated_at=now()
       WHERE facility_id=$1 AND case_id=$2 RETURNING *`, [facilityId, caseId]);
    return r.rows[0] || null;
  }
  async createReport(facilityId, caseId, kind, note) {
    const r = await this.pool.query(
      `INSERT INTO facility_reports (facility_id,case_id,kind,note) VALUES ($1,$2,$3,$4) RETURNING *`,
      [facilityId, caseId, kind, note || '']);
    return r.rows[0];
  }
  async listReports(limit = 50) {
    const r = await this.pool.query(
      `SELECT r.*, f.name AS facility_name, f.city_name FROM facility_reports r
       JOIN facilities f ON f.id=r.facility_id WHERE f.status='approved'
       ORDER BY r.created_at DESC LIMIT $1`, [limit]);
    return r.rows;
  }
  /* حجز ذري: خصم جرعة بشرط doses>0 ومنشأة معتمدة، ثم إدخال الحجز — معاملة واحدة.
     طلبان متزامنان على آخر جرعة: واحد فقط ينجح، الثاني يرى doses=0 فيفشل بـ 409. */
  async book({ facilityId, caseId, name, phone, ref, expiresAt }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const dec = await client.query(
        `UPDATE inventory i SET doses=i.doses-1, updated_at=now()
         FROM facilities f
         WHERE i.facility_id=$1 AND i.case_id=$2 AND i.doses>0
           AND f.id=i.facility_id AND f.status='approved'
         RETURNING i.doses`, [facilityId, caseId]);
      if (!dec.rows.length) { await client.query('ROLLBACK'); return null; }
      const b = await client.query(
        `INSERT INTO bookings (ref,facility_id,case_id,patient_name,phone,expires_at)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [ref, facilityId, caseId, name || '', phone, expiresAt]);
      const f = await client.query('SELECT name FROM facilities WHERE id=$1', [facilityId]);
      await client.query('COMMIT');
      return { ...b.rows[0], facility_name: f.rows[0].name };
    } catch (e) {
      await client.query('ROLLBACK');
      if (e.code === '23505') { const err = new Error('ref_conflict'); err.code = 'ref_conflict'; throw err; }
      throw e;
    } finally { client.release(); }
  }
  async _resolveBooking(whereSql, params, newStatus, restoreStock) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query(
        `UPDATE bookings SET status=$${params.length + 1}, resolved_at=now()
         WHERE ${whereSql} AND status='held' RETURNING *`, [...params, newStatus]);
      if (!r.rows.length) { await client.query('ROLLBACK'); return null; }
      const b = r.rows[0];
      if (restoreStock) {
        await client.query(
          'UPDATE inventory SET doses=doses+1, updated_at=now() WHERE facility_id=$1 AND case_id=$2',
          [b.facility_id, b.case_id]);
      }
      await client.query('COMMIT');
      return b;
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
  async cancelBooking(ref, phone) {
    return this._resolveBooking('ref=$1 AND phone=$2', [ref, phone], 'cancelled', true);
  }
  async fulfillBooking(facilityId, ref) {
    return this._resolveBooking('facility_id=$1 AND ref=$2', [facilityId, ref], 'fulfilled', false);
  }
  async getBooking(ref, phone) {
    const r = await this.pool.query(
      `SELECT b.*, f.name AS facility_name FROM bookings b JOIN facilities f ON f.id=b.facility_id
       WHERE b.ref=$1 AND b.phone=$2`, [ref, phone]);
    return r.rows[0] || null;
  }
  /* انتهاء الاحتفاظ: تحويل كل held منتهٍ إلى expired وإعادة جرعته — ذريًا */
  async expireBookings() {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query(
        `UPDATE bookings SET status='expired', resolved_at=now()
         WHERE status='held' AND expires_at <= now() RETURNING facility_id, case_id`);
      for (const row of r.rows) {
        await client.query(
          'UPDATE inventory SET doses=doses+1, updated_at=now() WHERE facility_id=$1 AND case_id=$2',
          [row.facility_id, row.case_id]);
      }
      await client.query('COMMIT');
      return r.rows.length;
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
  async facilityBookings(facilityId, limit = 100) {
    const r = await this.pool.query(
      'SELECT * FROM bookings WHERE facility_id=$1 ORDER BY created_at DESC LIMIT $2', [facilityId, limit]);
    return r.rows;
  }
  async listFacilitiesByStatus(status) {
    const r = await this.pool.query('SELECT * FROM facilities WHERE status=$1 ORDER BY created_at', [status]);
    return r.rows;
  }
  async approveFacility(id) {
    const r = await this.pool.query(
      `UPDATE facilities SET status='approved', verified=TRUE WHERE id=$1 RETURNING *`, [id]);
    return r.rows[0] || null;
  }
  async close() { await this.pool.end(); }
}

module.exports = { PgStore };
