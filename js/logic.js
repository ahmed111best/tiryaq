/* ترياق — منطق نقي قابل للاختبار: ترتيب، حداثة، ثقة، حجز، إحصاءات */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TIRYAQ_LOGIC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STALE_MIN = 180;      /* بعد 3 ساعات التأكيد يعتبر قديمًا */
  var FRESH_MIN = 60;       /* خلال ساعة = تأكيد حديث */
  var LOW_STOCK = 5;        /* مخزون منخفض */
  var EXPIRY_WARN_DAYS = 30;

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* مؤشر الحداثة 0..100 — يتناقص أسيًا مع عمر التأكيد */
  function freshnessScore(confirmedMins) {
    if (confirmedMins == null || confirmedMins < 0) return 0;
    return Math.round(100 * Math.exp(-confirmedMins / 150));
  }

  function freshnessLabel(confirmedMins) {
    if (confirmedMins <= FRESH_MIN) return { key: 'fresh', text: 'تأكيد حديث' };
    if (confirmedMins <= STALE_MIN) return { key: 'aging', text: 'تأكيد متوسط' };
    return { key: 'stale', text: 'تأكيد قديم — اتصل قبل التحرك' };
  }

  /* مؤشر الثقة 0..100: حداثة 45% + مخزون 25% + صلاحية 15% + توثيق المنشأة 15% */
  function trustScore(facility, item) {
    if (!item) return 0;
    var fresh = freshnessScore(item.confirmedMins);
    var stock = item.doses <= 0 ? 0 : clamp(item.doses / 15, 0, 1) * 100;
    var expiry = item.doses <= 0 ? 0 : clamp(item.expiryDays / 120, 0, 1) * 100;
    var verified = facility.verified ? 100 : 45;
    return Math.round(fresh * 0.45 + stock * 0.25 + expiry * 0.15 + verified * 0.15);
  }

  function trustLabel(score) {
    if (score >= 75) return { key: 'high', text: 'ثقة عالية' };
    if (score >= 50) return { key: 'mid', text: 'ثقة متوسطة' };
    if (score >= 25) return { key: 'low', text: 'ثقة منخفضة' };
    return { key: 'none', text: 'لا تعتمد عليه' };
  }

  /* درجة الترتيب الذكي: توفر المخزون بوابة أولى، ثم زمن الوصول والثقة والكمية */
  function rankScore(facility, item) {
    if (!item || item.doses <= 0) return -1000 + freshnessScore(item ? item.confirmedMins : 9999) / 100;
    var etaScore = clamp(100 - facility.etaMin * 1.6, 0, 100);
    var stockScore = clamp(item.doses / 15, 0, 1) * 100;
    return Math.round(etaScore * 0.42 + trustScore(facility, item) * 0.43 + stockScore * 0.15);
  }

  function explainRank(facility, item) {
    var reasons = [];
    if (!item || item.doses <= 0) { reasons.push('المخزون صفر حاليًا'); return reasons; }
    if (item.confirmedMins <= FRESH_MIN) reasons.push('مخزون مؤكد من ' + formatRelative(item.confirmedMins));
    else if (item.confirmedMins > STALE_MIN) reasons.push('آخر تأكيد قديم (' + formatRelative(item.confirmedMins) + ')');
    if (facility.etaMin <= 12) reasons.push('وصول سريع (~' + facility.etaMin + ' دقيقة)');
    if (item.doses >= 10) reasons.push('مخزون مريح (' + item.doses + ' جرعة)');
    else if (item.doses <= LOW_STOCK) reasons.push('مخزون منخفض (' + item.doses + ' جرعة فقط)');
    if (facility.verified) reasons.push('منشأة موثقة في الشبكة');
    if (item.expiryDays > 0 && item.expiryDays <= EXPIRY_WARN_DAYS) reasons.push('الصلاحية قريبة (' + item.expiryDays + ' يوم)');
    if (facility.open24) reasons.push('تعمل 24 ساعة');
    return reasons;
  }

  /*
   * ترتيب المنشآت لحالة ومدينة.
   * opts: { sort: 'smart'|'fastest'|'stock'|'freshest', onlyFresh, onlyInStock, type }
   * يرجع { results: [...], fallback: [...] } — fallback من مدن أخرى لو لا يوجد مخزون بالمدينة.
   */
  function rankFacilities(facilities, caseId, cityId, opts) {
    opts = opts || {};
    var sort = opts.sort || 'smart';
    function decorate(f) {
      var item = f.stock[caseId] || null;
      return {
        facility: f, item: item,
        trust: trustScore(f, item),
        freshness: item ? freshnessScore(item.confirmedMins) : 0,
        score: rankScore(f, item),
        reasons: explainRank(f, item),
        inStock: !!(item && item.doses > 0)
      };
    }
    function passes(r) {
      if (!r.item) return false;
      if (opts.onlyInStock && !r.inStock) return false;
      if (opts.onlyFresh && r.item.confirmedMins > FRESH_MIN) return false;
      if (opts.type && opts.type !== 'all' && r.facility.type !== opts.type) return false;
      return true;
    }
    function sorter(a, b) {
      if (sort === 'fastest') {
        if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
        return a.facility.etaMin - b.facility.etaMin;
      }
      if (sort === 'stock') return (b.item.doses - a.item.doses) || (a.facility.etaMin - b.facility.etaMin);
      if (sort === 'freshest') {
        if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
        return a.item.confirmedMins - b.item.confirmedMins;
      }
      return b.score - a.score;
    }
    var inCity = facilities.filter(function (f) { return f.city === cityId; }).map(decorate).filter(passes).sort(sorter);
    var hasStock = inCity.some(function (r) { return r.inStock; });
    var fallback = [];
    if (!hasStock) {
      fallback = facilities.filter(function (f) { return f.city !== cityId; }).map(decorate)
        .filter(function (r) { return r.item && r.inStock; }).sort(sorter).slice(0, 3);
    }
    return { results: inCity, fallback: fallback, hasStock: hasStock };
  }

  /* مسار البدائل: الأفضل ثم التالي ثم التالي — خطة ب و ج قبل التحرك */
  function alternativesPath(ranked) {
    var inStock = ranked.filter(function (r) { return r.inStock; });
    return inStock.slice(0, 3).map(function (r, i) {
      return {
        step: i + 1, label: ['الخيار الأول', 'البديل التالي', 'البديل الثالث'][i],
        facility: r.facility, item: r.item, trust: r.trust, etaMin: r.facility.etaMin
      };
    });
  }

  function makeRefCode(seed) {
    var s = String(seed == null ? Date.now() : seed);
    var hash = 0;
    for (var i = 0; i < s.length; i++) hash = ((hash << 5) - hash + s.charCodeAt(i)) >>> 0;
    var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    var code = '';
    var h = hash;
    for (var j = 0; j < 6; j++) { code += chars[h % chars.length]; h = Math.floor(h / chars.length) + (j + 7) * 131; }
    return 'TRQ-' + code;
  }

  /* جدول جرعات السعار القياسي (إيسن): أيام 0، 3، 7، 14، 28 — إرشادي ويخضع لتوجيه الطبيب */
  function rabiesSchedule(startISO) {
    var start = new Date(startISO + 'T09:00:00');
    if (isNaN(start.getTime())) return [];
    return [0, 3, 7, 14, 28].map(function (day, i) {
      var d = new Date(start.getTime() + day * 86400000);
      return { dose: i + 1, day: day, dateISO: d.toISOString().slice(0, 10) };
    });
  }

  function coverageStats(data) {
    var facilities = data.FACILITIES, cases = data.CASES, cities = data.CITIES;
    var totalItems = 0, freshItems = 0, totalDoses = 0;
    var perCase = {}, perCity = {};
    cases.forEach(function (c) { perCase[c.id] = { caseId: c.id, name: c.name, doses: 0, facilitiesInStock: 0, facilitiesTotal: 0 }; });
    cities.forEach(function (c) { perCity[c.id] = { cityId: c.id, name: c.name, facilities: 0, items: 0, fresh: 0, doses: 0 }; });
    facilities.forEach(function (f) {
      perCity[f.city].facilities++;
      Object.keys(f.stock).forEach(function (caseId) {
        var item = f.stock[caseId];
        totalItems++; totalDoses += item.doses;
        if (item.confirmedMins <= FRESH_MIN) { freshItems++; perCity[f.city].fresh++; }
        perCity[f.city].items++; perCity[f.city].doses += item.doses;
        if (perCase[caseId]) {
          perCase[caseId].doses += item.doses;
          perCase[caseId].facilitiesTotal++;
          if (item.doses > 0) perCase[caseId].facilitiesInStock++;
        }
      });
    });
    var cityRows = Object.keys(perCity).map(function (k) {
      var r = perCity[k];
      r.freshPct = r.items ? Math.round((r.fresh / r.items) * 100) : 0;
      return r;
    }).sort(function (a, b) { return a.freshPct - b.freshPct; });
    return {
      facilities: facilities.length,
      cities: cities.length,
      totalItems: totalItems,
      totalDoses: totalDoses,
      freshPct: totalItems ? Math.round((freshItems / totalItems) * 100) : 0,
      perCase: cases.map(function (c) { return perCase[c.id]; }),
      perCity: cityRows,
      weakCities: cityRows.filter(function (r) { return r.freshPct < 40 || r.facilities <= 1; })
    };
  }

  /* لوحة النقص: أين المخزون صفر أو منخفض لكل حالة */
  function shortageBoard(data) {
    return data.CASES.map(function (c) {
      var zero = 0, low = 0, ok = 0, doses = 0;
      data.FACILITIES.forEach(function (f) {
        var item = f.stock[c.id];
        if (!item) return;
        doses += item.doses;
        if (item.doses <= 0) zero++;
        else if (item.doses <= LOW_STOCK) low++;
        else ok++;
      });
      var level = zero > 0 && ok <= 2 ? 'critical' : (zero > 0 || low >= 2 ? 'warn' : 'ok');
      return { caseId: c.id, name: c.name, zero: zero, low: low, ok: ok, doses: doses, level: level };
    });
  }

  function alertsFromData(data) {
    var alerts = [];
    var caseName = {};
    data.CASES.forEach(function (c) { caseName[c.id] = c.name; });
    var cityName = {};
    data.CITIES.forEach(function (c) { cityName[c.id] = c.name; });
    data.FACILITIES.forEach(function (f) {
      Object.keys(f.stock).forEach(function (caseId) {
        var item = f.stock[caseId];
        var base = { facilityId: f.id, facilityName: f.name, city: cityName[f.city], caseId: caseId, caseName: caseName[caseId] };
        if (item.doses <= 0) alerts.push(Object.assign({}, base, { kind: 'zero', severity: 'critical', text: 'نفد مخزون ' + caseName[caseId] + ' في ' + f.name }));
        else if (item.doses <= 3) alerts.push(Object.assign({}, base, { kind: 'low', severity: 'warn', text: 'مخزون منخفض: ' + item.doses + ' جرعة ' + caseName[caseId] + ' في ' + f.name }));
        if (item.doses > 0 && item.expiryDays > 0 && item.expiryDays <= EXPIRY_WARN_DAYS)
          alerts.push(Object.assign({}, base, { kind: 'expiry', severity: 'warn', text: 'صلاحية ' + caseName[caseId] + ' تنتهي خلال ' + item.expiryDays + ' يوم في ' + f.name }));
        if (item.confirmedMins > STALE_MIN)
          alerts.push(Object.assign({}, base, { kind: 'stale', severity: 'info', text: 'بيانات ' + caseName[caseId] + ' في ' + f.name + ' لم تُؤكد منذ ' + formatRelative(item.confirmedMins) }));
      });
    });
    var order = { critical: 0, warn: 1, info: 2 };
    return alerts.sort(function (a, b) { return order[a.severity] - order[b.severity]; });
  }

  function formatRelative(mins) {
    mins = Math.max(0, Math.round(mins));
    if (mins < 1) return 'الآن';
    if (mins < 60) return 'منذ ' + mins + (mins === 1 ? ' دقيقة' : mins === 2 ? ' دقيقتين' : ' دقيقة');
    var h = Math.floor(mins / 60), m = mins % 60;
    var hText = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h + ' ساعات';
    return 'منذ ' + hText + (m ? ' و' + m + ' دقيقة' : '');
  }

  function formatCountdown(ms) {
    if (ms <= 0) return 'انتهى وقت الاحتفاظ';
    var totalSec = Math.floor(ms / 1000);
    var m = Math.floor(totalSec / 60), s = totalSec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function validateEgyptPhone(phone) {
    if (!phone) return true; /* اختياري في الحجز التجريبي */
    return /^01[0125]\d{8}$/.test(String(phone).replace(/[\s-]/g, ''));
  }

  function expiryDateLabel(expiryDays, now) {
    if (!expiryDays || expiryDays <= 0) return '—';
    var d = new Date((now || Date.now()) + expiryDays * 86400000);
    return d.toISOString().slice(0, 10);
  }

  return {
    STALE_MIN: STALE_MIN, FRESH_MIN: FRESH_MIN, LOW_STOCK: LOW_STOCK, EXPIRY_WARN_DAYS: EXPIRY_WARN_DAYS,
    freshnessScore: freshnessScore, freshnessLabel: freshnessLabel,
    trustScore: trustScore, trustLabel: trustLabel,
    rankScore: rankScore, explainRank: explainRank,
    rankFacilities: rankFacilities, alternativesPath: alternativesPath,
    makeRefCode: makeRefCode, rabiesSchedule: rabiesSchedule,
    coverageStats: coverageStats, shortageBoard: shortageBoard, alertsFromData: alertsFromData,
    formatRelative: formatRelative, formatCountdown: formatCountdown,
    validateEgyptPhone: validateEgyptPhone, expiryDateLabel: expiryDateLabel
  };
});
