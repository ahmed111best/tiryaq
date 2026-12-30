'use strict';
/* نقطة تشغيل ترياق: PostgreSQL عبر DATABASE_URL (Neon/Render) — لا أسرار في الكود */
const { createApp } = require('./app');

async function main() {
  let store;
  if (process.env.DATABASE_URL) {
    const { PgStore } = require('./store-pg');
    store = new PgStore(process.env.DATABASE_URL);
  } else if (process.env.ALLOW_MEMORY_DB === '1') {
    console.warn('تحذير: وضع ذاكرة مؤقت (ALLOW_MEMORY_DB=1) — البيانات تضيع عند إعادة التشغيل. لا تستخدمه في الإنتاج.');
    const { MemoryStore } = require('./store-memory');
    store = new MemoryStore();
  } else {
    console.error('خطأ: DATABASE_URL غير مضبوط. اضبطه على قاعدة PostgreSQL (مثل Neon) أو ALLOW_MEMORY_DB=1 للتطوير المحلي فقط.');
    process.exit(1);
  }
  await store.init();
  const server = createApp(store);
  const port = Number(process.env.PORT || 3000);
  server.listen(port, () => console.log(`ترياق يعمل على المنفذ ${port} (قاعدة: ${store.kind})`));

  /* كنس الاحتفاظات المنتهية كل دقيقة حتى لو لا توجد طلبات */
  const sweep = setInterval(() => {
    store.expireBookings().catch((e) => console.error('expireBookings', e.message));
  }, 60000);
  sweep.unref();
}

main().catch((e) => { console.error('فشل الإقلاع:', e); process.exit(1); });
