/* ترياق — واجهة تفاعلية (بيانات عرض تجريبية) */
(function () {
  'use strict';
  var DATA = window.TIRYAQ_DATA, L = window.TIRYAQ_LOGIC;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- الحالة والحفظ المحلي ---------- */
  var LS_KEY = 'tiryaq-demo-v1';
  var store = { theme: 'dark', lowNet: false, saved: [], reservations: [], notifications: [], overrides: {}, flags: {}, rabiesStart: '' };
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) store = Object.assign(store, JSON.parse(raw));
  } catch (e) { /* تخزين غير متاح — نكمل بالذاكرة */ }
  function persist() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) { /* تجاهل */ }
  }

  var state = {
    caseId: 'snake', cityId: 'cairo', sort: 'smart',
    onlyInStock: true, onlyFresh: false, type: 'all',
    panelFacilityId: DATA.FACILITIES[0].id, mapSelectedId: null, liveSim: true
  };

  /* نسخة عمل من المنشآت مع تطبيق تعديلات المستخدم المحفوظة */
  var facilities = DATA.FACILITIES.map(function (f) {
    var copy = JSON.parse(JSON.stringify(f));
    var ov = store.overrides[f.id];
    if (ov) Object.keys(ov).forEach(function (caseId) {
      if (copy.stock[caseId]) Object.assign(copy.stock[caseId], ov[caseId]);
    });
    return copy;
  });
  function facById(id) { return facilities.filter(function (f) { return f.id === id; })[0]; }
  function caseById(id) { return DATA.CASES.filter(function (c) { return c.id === id; })[0]; }
  function cityName(id) {
    var c = DATA.CITIES.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : id;
  }
  function saveOverride(facId, caseId) {
    var item = facById(facId).stock[caseId];
    store.overrides[facId] = store.overrides[facId] || {};
    store.overrides[facId][caseId] = {
      doses: item.doses, confirmedMins: item.confirmedMins,
      expiryDays: item.expiryDays, batch: item.batch
    };
    persist();
  }
  function workData() { return { CASES: DATA.CASES, CITIES: DATA.CITIES, FACILITIES: facilities }; }

  /* ---------- أدوات واجهة ---------- */
  function toast(msg, kind) {
    var t = document.createElement('div');
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    $('toastWrap').appendChild(t);
    setTimeout(function () { t.remove(); }, 4200);
  }
  function notify(text, kind) {
    store.notifications.unshift({ id: Date.now() + Math.random(), text: text, kind: kind || 'info', at: Date.now(), read: false });
    store.notifications = store.notifications.slice(0, 40);
    persist(); renderBadges(); renderMyNotifications();
  }
  function renderBadges() {
    var unread = store.notifications.filter(function (n) { return !n.read; }).length;
    $('bellBadge').hidden = unread === 0;
    $('bellBadge').textContent = unread;
    $('savedBadge').hidden = store.saved.length === 0;
    $('savedBadge').textContent = store.saved.length;
    $('myNotifCount').textContent = store.notifications.length;
  }

  /* ---------- الثيم ووضع الشبكة ---------- */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', store.theme);
  }
  function applyLowNet() {
    document.body.classList.toggle('low-net', !!store.lowNet);
    $('lowNetBtn').setAttribute('aria-pressed', store.lowNet ? 'true' : 'false');
  }
  $('themeBtn').addEventListener('click', function () {
    store.theme = store.theme === 'dark' ? 'light' : 'dark';
    persist(); applyTheme();
    toast(store.theme === 'dark' ? 'تم تفعيل الوضع الداكن' : 'تم تفعيل الوضع الفاتح');
  });
  $('lowNetBtn').addEventListener('click', function () {
    store.lowNet = !store.lowNet;
    persist(); applyLowNet();
    toast(store.lowNet
      ? 'وضع ضعف الشبكة مفعّل: نسخة خفيفة سريعة بلا حركات، وآخر بيانات محفوظة على جهازك'
      : 'تم إيقاف وضع ضعف الشبكة', store.lowNet ? 'warn' : '');
  });
  function updateOnline() { $('offlineBar').hidden = navigator.onLine; }
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);

  /* ---------- القائمة والبحث ---------- */
  $('burgerBtn').addEventListener('click', function () {
    var nav = $('mobileNav');
    nav.hidden = !nav.hidden;
    $('burgerBtn').setAttribute('aria-expanded', nav.hidden ? 'false' : 'true');
  });
  $('mobileNav').addEventListener('click', function (e) {
    if (e.target.tagName === 'A') $('mobileNav').hidden = true;
  });

  var searchInput = $('globalSearch'), suggest = $('searchSuggest');
  function renderSuggest(q) {
    q = (q || '').trim();
    if (q.length < 1) { suggest.hidden = true; return; }
    var items = [];
    DATA.CASES.forEach(function (c) {
      if (c.name.indexOf(q) > -1 || c.item.indexOf(q) > -1)
        items.push({ kind: 'حالة', title: c.name, sub: c.item, action: 'case', id: c.id });
    });
    DATA.CITIES.forEach(function (c) {
      if (c.name.indexOf(q) > -1)
        items.push({ kind: 'مدينة', title: c.name, sub: c.region, action: 'city', id: c.id });
    });
    facilities.forEach(function (f) {
      if (f.name.indexOf(q) > -1 || f.district.indexOf(q) > -1 || f.type.indexOf(q) > -1)
        items.push({ kind: f.type, title: f.name, sub: cityName(f.city) + ' — ' + f.district, action: 'facility', id: f.id });
    });
    if (!items.length) {
      suggest.innerHTML = '<button type="button" disabled><span class="s-sub">لا نتائج لـ «' + esc(q) + '» — جرّب: ثعبان، القاهرة، سموم</span></button>';
    } else {
      suggest.innerHTML = items.slice(0, 8).map(function (it, i) {
        return '<button type="button" data-suggest="' + i + '"><span class="s-kind">' + esc(it.kind) +
          '</span><span><strong>' + esc(it.title) + '</strong><br><span class="s-sub">' + esc(it.sub) + '</span></span></button>';
      }).join('');
      suggest._items = items.slice(0, 8);
    }
    suggest.hidden = false;
  }
  searchInput.addEventListener('input', function () { renderSuggest(searchInput.value); });
  searchInput.addEventListener('focus', function () { renderSuggest(searchInput.value); });
  document.addEventListener('click', function (e) {
    if (!suggest.contains(e.target) && e.target !== searchInput) suggest.hidden = true;
  });
  suggest.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-suggest]');
    if (!btn || !suggest._items) return;
    var it = suggest._items[Number(btn.getAttribute('data-suggest'))];
    suggest.hidden = true; searchInput.value = '';
    if (it.action === 'case') selectCase(it.id, true);
    else if (it.action === 'city') { state.cityId = it.id; $('citySelect').value = it.id; refreshAll(); scrollToResults(); }
    else {
      var f = facById(it.id);
      state.cityId = f.city; $('citySelect').value = f.city;
      state.mapSelectedId = f.id; refreshAll();
      location.hash = '#/map?case=' + state.caseId + '&city=' + f.city;
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
      e.preventDefault(); searchInput.focus();
    }
    if (e.key === 'Escape') { closeDrawer(); closeModal(); suggest.hidden = true; }
  });

  /* ---------- اختيار الحالة والمدينة ---------- */
  function renderCases() {
    $('caseGrid').innerHTML = DATA.CASES.map(function (c) {
      return '<button type="button" class="case-card" role="radio" data-case="' + c.id + '"' +
        ' aria-checked="' + (state.caseId === c.id) + '" style="--case-color:' + c.color + '">' +
        '<span class="case-card__icon"><svg viewBox="0 0 24 24">' + c.icon + '</svg></span>' +
        '<strong>' + esc(c.name) + '</strong><small>' + esc(c.item) + '</small></button>';
    }).join('');
    $('caseHint').textContent = caseById(state.caseId).hint;
  }
  function selectCase(id, scroll) {
    state.caseId = id;
    renderCases(); refreshAll();
    if (scroll) scrollToResults();
  }
  $('caseGrid').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-case]');
    if (btn) selectCase(btn.getAttribute('data-case'), false);
  });

  $('citySelect').innerHTML = DATA.CITIES.map(function (c) {
    return '<option value="' + c.id + '">' + esc(c.name) + ' — ' + esc(c.region) + '</option>';
  }).join('');
  $('citySelect').addEventListener('change', function () { state.cityId = this.value; refreshAll(); });

  var URGENCY = {
    now: 'تصرف الآن: اتصل بالإسعاف 123 بالتوازي مع التحرك لأسرع منشأة مؤكدة المخزون بالأسفل، ولا تنتظر اكتمال الأعراض.',
    hour: 'مرت ساعة تقريبًا: لا تؤجل أكثر. احجز جرعة قبل التحرك واتصل بالمنشأة لتأكيد الاستعداد.',
    hours: 'مرت عدة ساعات: توجّه فورًا لأقرب منشأة موثوقة حتى لو أبعد قليلًا، وأخبرهم بوقت الإصابة عند الاتصال.',
    day: 'مر يوم أو أكثر: ما زال التقييم الطبي ضروريًا اليوم — خصوصًا في عضة الحيوان حيث يبدأ جدول اللقاح بأسرع ما يمكن.'
  };
  function renderUrgency() { $('urgencyNote').textContent = URGENCY[$('elapsedSelect').value] || ''; }
  $('elapsedSelect').addEventListener('change', renderUrgency);
  $('searchBtn').addEventListener('click', function () {
    refreshAll(); scrollToResults();
    var r = currentRanking();
    var best = r.results.filter(function (x) { return x.inStock; })[0] || r.fallback[0];
    if (best) toast('أسرع مخزون موثوق: ' + best.facility.name + ' — ' + best.item.doses + ' جرعة، وصول ~' + best.facility.etaMin + ' دقيقة');
    else toast('لا مخزون مؤكد لهذه الحالة في المدينة المختارة — راجع البدائل والتنبيهات', 'error');
  });
  function scrollToResults() {
    location.hash = '#/results?case=' + state.caseId + '&city=' + state.cityId;
  }

  /* فلاتر */
  var types = [];
  facilities.forEach(function (f) { if (types.indexOf(f.type) < 0) types.push(f.type); });
  $('typeFilter').innerHTML = '<option value="all">كل أنواع المنشآت</option>' +
    types.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
  $('onlyInStock').addEventListener('change', function () { state.onlyInStock = this.checked; renderResults(); renderMap(); });
  $('onlyFresh').addEventListener('change', function () { state.onlyFresh = this.checked; renderResults(); });
  $('typeFilter').addEventListener('change', function () { state.type = this.value; renderResults(); });
  $('sortSelect').addEventListener('change', function () { state.sort = this.value; renderResults(); });

  /* ---------- بطاقة منشأة ---------- */
  function meterHTML(label, value) {
    var cls = value >= 70 ? '' : value >= 40 ? ' mid' : ' low';
    return '<div class="meter"><span>' + label + '</span>' +
      '<span class="meter__track"><span class="meter__fill' + cls + '" style="display:block;width:' + value + '%"></span></span>' +
      '<b>' + value + '%</b></div>';
  }
  function trustRing(score) {
    var r = 30, circ = 2 * Math.PI * r, off = circ * (1 - score / 100);
    var color = score >= 75 ? 'var(--teal)' : score >= 50 ? 'var(--amber)' : 'var(--red)';
    return '<svg class="trust-ring" viewBox="0 0 76 76" role="img" aria-label="مؤشر الثقة ' + score + ' بالمئة">' +
      '<circle cx="38" cy="38" r="' + r + '" fill="none" stroke="var(--border-soft)" stroke-width="8"/>' +
      '<circle cx="38" cy="38" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="8" stroke-linecap="round"' +
      ' stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 38 38)"/>' +
      '<text x="38" y="36" text-anchor="middle" class="trust-ring__num">' + score + '</text>' +
      '<text x="38" y="52" text-anchor="middle" class="trust-ring__lbl">ثقة</text></svg>';
  }
  function facilityCardHTML(r, isBest) {
    var f = r.facility, item = r.item, c = caseById(state.caseId);
    var fresh = L.freshnessLabel(item.confirmedMins);
    var saved = store.saved.indexOf(f.id) > -1;
    var stockCls = item.doses <= 0 ? ' zero' : item.doses <= L.LOW_STOCK ? ' low' : '';
    return '<article class="' + (isBest ? 'best-card' : 'fac-card' + (item.doses <= 0 ? ' fac-card--zero' : '')) + '">' +
      '<div class="fac-head"><div>' +
        '<div class="fac-name">' + esc(f.name) + '</div>' +
        '<div class="fac-meta">' + esc(f.type) + ' — ' + esc(cityName(f.city)) + '، ' + esc(f.district) +
        ' · ' + f.distanceKm + ' كم · وصول ~' + f.etaMin + ' دقيقة · تقييم ' + f.rating + '</div>' +
      '</div>' +
      '<button type="button" class="save-btn' + (saved ? ' saved' : '') + '" data-action="save" data-id="' + f.id + '"' +
        ' title="' + (saved ? 'إزالة من المحفوظة' : 'حفظ المنشأة') + '" aria-label="حفظ ' + esc(f.name) + '">' +
        '<svg viewBox="0 0 24 24" fill="' + (saved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3.5h12V21l-6-4.2L6 21z"/></svg></button></div>' +
      '<div class="tags">' +
        (f.verified ? '<span class="tag tag--verified">✓ منشأة موثقة</span>' : '<span class="tag">غير موثقة بعد</span>') +
        (f.open24 ? '<span class="tag tag--24">تعمل 24 ساعة</span>' : '<span class="tag">ساعات عمل محدودة</span>') +
        '<span class="tag">' + esc(L.trustLabel(r.trust).text) + '</span>' +
      '</div>' +
      '<div class="stock-row">' + (isBest ? trustRing(r.trust) : '') +
        '<span class="stock-num' + stockCls + '">' + item.doses + '</span>' +
        '<span class="stock-info"><b>جرعة ' + esc(c.item) + '</b>' +
        '<span>التشغيلة ' + esc(item.batch) + ' · الصلاحية حتى ' + L.expiryDateLabel(item.expiryDays) +
        (item.expiryDays > 0 && item.expiryDays <= L.EXPIRY_WARN_DAYS ? ' (قريبة!)' : '') + '</span>' +
        '<span class="fresh-note ' + fresh.key + '">● ' + fresh.text + ' — آخر تأكيد ' + L.formatRelative(item.confirmedMins) + '</span></span>' +
      '</div>' +
      '<div class="meters">' + meterHTML('مؤشر الثقة', r.trust) + meterHTML('حداثة التأكيد', r.freshness) + '</div>' +
      '<div class="reasons">' + r.reasons.map(function (x) { return '<span class="reason">' + esc(x) + '</span>'; }).join('') + '</div>' +
      '<div class="fac-actions">' +
        '<a class="btn btn--ghost" href="tel:' + f.phone + '">اتصال فوري</a>' +
        (item.doses > 0
          ? '<button type="button" class="btn btn--primary" data-action="reserve" data-id="' + f.id + '">احجز جرعة</button>'
          : '<button type="button" class="btn btn--ghost" data-action="watch" data-id="' + f.id + '">نبّهني عند التوفر</button>') +
        (isBest ? '<button type="button" class="btn btn--ghost" data-action="share" data-id="' + f.id + '">نسخ الملخص</button>' : '') +
      '</div></article>';
  }

  function currentRanking() {
    return L.rankFacilities(facilities, state.caseId, state.cityId, {
      sort: state.sort, onlyInStock: state.onlyInStock, onlyFresh: state.onlyFresh, type: state.type
    });
  }

  function renderResults() {
    var c = caseById(state.caseId);
    $('resultsTitle').textContent = c.item + ' في ' + cityName(state.cityId) + ' — مرتبة بالثقة والسرعة';
    var ranking = currentRanking();
    var inStock = ranking.results.filter(function (r) { return r.inStock; });
    var best = inStock[0] || null;

    $('bestWrap').innerHTML = best ? facilityCardHTML(best, true) : '';

    var path = L.alternativesPath(ranking.results);
    $('pathWrap').innerHTML = path.length > 1
      ? '<div class="path-box"><h3>مسار البدائل — خطتك قبل التحرك</h3><div class="path-steps">' +
        path.map(function (p, i) {
          return (i ? '<span class="path-arrow" aria-hidden="true">←</span>' : '') +
            '<div class="path-step"><small>' + p.label + '</small><strong>' + esc(p.facility.name) + '</strong>' +
            '<span>' + p.item.doses + ' جرعة · وصول ~' + p.etaMin + ' دقيقة · ثقة ' + p.trust + '% · آخر تأكيد ' +
            L.formatRelative(p.item.confirmedMins) + '</span></div>';
        }).join('') + '</div></div>'
      : '';

    var rest = ranking.results.filter(function (r) { return !best || r.facility.id !== best.facility.id; });
    $('resultsGrid').innerHTML = rest.length
      ? rest.map(function (r) { return facilityCardHTML(r, false); }).join('')
      : (best ? '' : '<div class="empty-state"><strong>لا منشآت مطابقة للفلاتر الحالية</strong>' +
          'جرّب إلغاء «تأكيد حديث» أو تغيير نوع المنشأة — أو راجع بدائل المدن الأخرى والتنبيهات بالأسفل.</div>');

    $('fallbackWrap').innerHTML = ranking.fallback.length
      ? '<div class="fallback-box"><h3>لا مخزون مؤكد في ' + esc(cityName(state.cityId)) + ' — بدائل من مدن أخرى</h3>' +
        '<p class="muted" style="margin:0">اتصل قبل التحرك لمسافة بعيدة، وفكّر في الإسعاف 123 للنقل الآمن.</p>' +
        '<div class="results-grid">' + ranking.fallback.map(function (r) { return facilityCardHTML(r, false); }).join('') + '</div></div>'
      : '';

    $('rabiesBox').hidden = false;
    renderRabies();
    var ctx = $('resultsContext');
    if (ctx) ctx.innerHTML = '<span>الحالة: <strong>' + esc(c.name) + '</strong></span><span>المدينة: <strong>' +
      esc(cityName(state.cityId)) + '</strong></span><a href="#/emergency">غيّر الحالة أو المدينة</a>' +
      '<a href="#/map?case=' + state.caseId + '&city=' + state.cityId + '">نفس النتائج على الخريطة</a>';
  }

  /* ---------- الخريطة ---------- */
  function pinClass(f) {
    var item = f.stock[state.caseId];
    if (!item) return 'none';
    if (item.doses <= 0) return 'zero';
    if (item.doses <= L.LOW_STOCK || item.confirmedMins > L.STALE_MIN) return 'warn';
    return 'ok';
  }
  function renderMap() {
    var cityFacs = facilities.filter(function (f) { return f.city === state.cityId; });
    $('mapPins').innerHTML = cityFacs.map(function (f) {
      var item = f.stock[state.caseId];
      return '<button type="button" class="map-pin map-pin--' + pinClass(f) +
        (state.mapSelectedId === f.id ? ' selected' : '') + '" data-pin="' + f.id + '"' +
        ' style="left:' + f.mapX + '%;top:' + f.mapY + '%"' +
        ' aria-label="' + esc(f.name) + (item ? ' — ' + item.doses + ' جرعة' : ' — لا توفر الحالة') + '">' +
        '<span class="map-pin__head"><b>' + (item ? item.doses : '—') + '</b></span>' +
        '<span class="map-pin__label">' + esc(f.district) + '</span></button>';
    }).join('');
    renderMapDetail();
  }
  function renderMapDetail() {
    var f = state.mapSelectedId ? facById(state.mapSelectedId) : null;
    if (!f || f.city !== state.cityId) {
      $('mapDetail').innerHTML = '<h3>تفاصيل المنشأة</h3><p class="muted">اختر نقطة على الخريطة لعرض مخزون «' +
        esc(caseById(state.caseId).item) + '» في ' + esc(cityName(state.cityId)) + ' وآخر تأكيد وخيارات الاتصال والحجز.</p>';
      return;
    }
    var item = f.stock[state.caseId];
    var head = '<h3>' + esc(f.name) + '</h3><p class="muted" style="margin-top:0">' + esc(f.type) + ' — ' +
      esc(f.district) + ' · ' + f.distanceKm + ' كم · وصول ~' + f.etaMin + ' دقيقة' +
      (f.open24 ? ' · 24 ساعة' : '') + (f.verified ? ' · موثقة ✓' : '') + '</p>';
    if (!item) {
      $('mapDetail').innerHTML = head + '<p class="fresh-note stale">هذه المنشأة لا توفّر ' +
        esc(caseById(state.caseId).item) + ' في بيانات العرض.</p>' +
        '<div class="fac-actions"><a class="btn btn--ghost" href="tel:' + f.phone + '">اتصال للاستفسار</a></div>';
      return;
    }
    var fresh = L.freshnessLabel(item.confirmedMins);
    $('mapDetail').innerHTML = head +
      '<div class="stock-row"><span class="stock-num' + (item.doses <= 0 ? ' zero' : item.doses <= L.LOW_STOCK ? ' low' : '') + '">' +
      item.doses + '</span><span class="stock-info"><b>جرعة ' + esc(caseById(state.caseId).item) + '</b>' +
      '<span>الصلاحية حتى ' + L.expiryDateLabel(item.expiryDays) + ' · تشغيلة ' + esc(item.batch) + '</span>' +
      '<span class="fresh-note ' + fresh.key + '">● ' + fresh.text + ' — ' + L.formatRelative(item.confirmedMins) + '</span></span></div>' +
      '<div class="meters" style="margin:1rem 0">' + meterHTML('مؤشر الثقة', L.trustScore(f, item)) +
      meterHTML('حداثة التأكيد', L.freshnessScore(item.confirmedMins)) + '</div>' +
      '<div class="fac-actions"><a class="btn btn--ghost" href="tel:' + f.phone + '">اتصال فوري</a>' +
      (item.doses > 0
        ? '<button type="button" class="btn btn--primary" data-action="reserve" data-id="' + f.id + '">احجز جرعة</button>'
        : '<button type="button" class="btn btn--ghost" data-action="watch" data-id="' + f.id + '">نبّهني عند التوفر</button>') +
      '</div>';
  }
  $('mapPins').addEventListener('click', function (e) {
    var pin = e.target.closest('[data-pin]');
    if (!pin) return;
    state.mapSelectedId = pin.getAttribute('data-pin');
    renderMap();
  });

  /* ---------- التنبيهات والإشعارات ---------- */
  var ALERT_ICONS = { zero: '⛔', low: '📉', expiry: '⏳', stale: '🕐' };
  function renderAlerts() {
    var alerts = L.alertsFromData(workData());
    /* بلاغات لوحة المنشأة اليدوية */
    Object.keys(store.flags).forEach(function (key) {
      var parts = key.split(':'), f = facById(parts[0]);
      if (!f) return;
      alerts.unshift({
        kind: parts[2], severity: parts[2] === 'shortage' ? 'critical' : 'warn',
        text: (parts[2] === 'shortage' ? 'بلاغ نقص من المنشأة: ' : 'بلاغ قرب انتهاء صلاحية: ') +
          caseById(parts[1]).name + ' — ' + f.name, city: cityName(f.city)
      });
    });
    $('alertsCount').textContent = alerts.length;
    $('alertsList').innerHTML = alerts.length ? alerts.slice(0, 30).map(function (a) {
      return '<div class="alert-item ' + a.severity + '"><span class="a-icon" aria-hidden="true">' +
        (ALERT_ICONS[a.kind] || '🔔') + '</span><span>' + esc(a.text) +
        '<small>' + esc(a.city || '') + ' — بيانات عرض تجريبية</small></span></div>';
    }).join('') : '<p class="alerts-empty">لا تنبيهات حاليًا — الشبكة مستقرة.</p>';
  }
  function renderMyNotifications() {
    $('myNotifList').innerHTML = store.notifications.length
      ? store.notifications.map(function (n) {
          return '<div class="alert-item ' + (n.kind === 'error' ? 'critical' : n.kind === 'warn' ? 'warn' : '') + '">' +
            '<span class="a-icon" aria-hidden="true">🔔</span><span>' + esc(n.text) +
            '<small>' + new Date(n.at).toLocaleString('ar-EG') + '</small></span></div>';
        }).join('')
      : '<p class="alerts-empty">لا إشعارات بعد — احجز جرعة أو احفظ منشأة أو فعّل تذكير السعار.</p>';
    renderBadges();
  }
  $('clearNotifBtn').addEventListener('click', function () {
    store.notifications = []; persist(); renderMyNotifications(); toast('تم مسح إشعاراتك');
  });

  /* ---------- لوحة المنشأة ---------- */
  $('panelFacilitySelect').innerHTML = facilities.map(function (f) {
    return '<option value="' + f.id + '">' + esc(f.name) + ' (' + esc(cityName(f.city)) + ')</option>';
  }).join('');
  $('panelFacilitySelect').addEventListener('change', function () {
    state.panelFacilityId = this.value; renderPanel();
  });
  function renderPanel() {
    var f = facById(state.panelFacilityId);
    $('panelMeta').innerHTML = esc(f.type) + ' — ' + esc(cityName(f.city)) + '، ' + esc(f.district) +
      '<br>' + (f.verified ? 'منشأة موثقة ✓' : 'غير موثقة بعد') + (f.open24 ? ' · تعمل 24 ساعة' : ' · ساعات محدودة');
    var caseIds = Object.keys(f.stock);
    $('panelItems').innerHTML = caseIds.map(function (caseId) {
      var item = f.stock[caseId], c = caseById(caseId);
      var fresh = L.freshnessLabel(item.confirmedMins);
      var flagS = store.flags[f.id + ':' + caseId + ':shortage'];
      var flagE = store.flags[f.id + ':' + caseId + ':expiry'];
      return '<div class="panel-item"><div><h4>' + esc(c.item) + '</h4>' +
        '<div class="pi-meta">تشغيلة ' + esc(item.batch) + ' · صلاحية حتى ' + L.expiryDateLabel(item.expiryDays) +
        ' · <span class="fresh-note ' + fresh.key + '" style="display:inline">' + fresh.text + ' (' +
        L.formatRelative(item.confirmedMins) + ')</span>' +
        (flagS ? ' <span class="pi-flag">· بلاغ نقص نشط</span>' : '') +
        (flagE ? ' <span class="pi-flag">· بلاغ قرب انتهاء نشط</span>' : '') + '</div></div>' +
        '<div class="stepper" aria-label="كمية ' + esc(c.item) + '">' +
          '<button type="button" data-panel="dec" data-case="' + caseId + '" aria-label="إنقاص جرعة">−</button>' +
          '<output class="' + (item.doses <= 0 ? 'zero' : item.doses <= L.LOW_STOCK ? 'low' : '') + '">' + item.doses + '</output>' +
          '<button type="button" data-panel="inc" data-case="' + caseId + '" aria-label="زيادة جرعة">+</button>' +
        '</div>' +
        '<div class="panel-item__actions">' +
          '<button type="button" class="btn btn--primary btn--sm" data-panel="confirm" data-case="' + caseId + '">تأكيد الآن</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-panel="shortage" data-case="' + caseId + '">بلاغ نقص</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-panel="expiry" data-case="' + caseId + '">بلاغ قرب انتهاء</button>' +
        '</div></div>';
    }).join('');
  }
  $('panelItems').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-panel]');
    if (!btn) return;
    var f = facById(state.panelFacilityId), caseId = btn.getAttribute('data-case');
    var item = f.stock[caseId], action = btn.getAttribute('data-panel'), c = caseById(caseId);
    if (action === 'inc') { item.doses = Math.min(999, item.doses + 1); item.confirmedMins = 0; }
    else if (action === 'dec') { item.doses = Math.max(0, item.doses - 1); item.confirmedMins = 0; }
    else if (action === 'confirm') {
      item.confirmedMins = 0;
      toast('تم تأكيد مخزون ' + c.item + ' في ' + f.name + ' — ارتفع مؤشر الثقة فورًا');
      notify('أكّدت ' + f.name + ' مخزون ' + c.item + ' (' + item.doses + ' جرعة) الآن.', 'info');
    } else if (action === 'shortage' || action === 'expiry') {
      var key = f.id + ':' + caseId + ':' + action;
      if (store.flags[key]) { delete store.flags[key]; toast('تم إلغاء البلاغ'); }
      else {
        store.flags[key] = Date.now();
        toast(action === 'shortage' ? 'تم نشر بلاغ النقص في تنبيهات الشبكة' : 'تم نشر بلاغ قرب انتهاء الصلاحية', 'warn');
        notify((action === 'shortage' ? 'بلاغ نقص: ' : 'بلاغ قرب انتهاء: ') + c.name + ' — ' + f.name, 'warn');
      }
      persist();
    }
    saveOverride(f.id, caseId);
    refreshAll();
  });

  /* ---------- الإحصاءات والهيرو ---------- */
  function animateCount(el, target, suffix) {
    if (store.lowNet || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = target + (suffix || ''); return;
    }
    var start = null, dur = 700;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      el.textContent = Math.round(target * p) + (suffix || '');
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function renderStats() {
    var s = L.coverageStats(workData());
    $('heroStats').innerHTML =
      '<li><b data-count="' + s.facilities + '">0</b><span>منشأة في شبكة العرض</span></li>' +
      '<li><b data-count="' + s.cities + '">0</b><span>مدن مغطاة</span></li>' +
      '<li><b data-count="' + s.totalDoses + '">0</b><span>جرعة مؤكدة إجمالًا</span></li>' +
      '<li><b data-count="' + s.freshPct + '" data-suffix="%">0</b><span>بيانات حديثة التأكيد</span></li>';
    Array.prototype.forEach.call($('heroStats').querySelectorAll('[data-count]'), function (el) {
      animateCount(el, Number(el.getAttribute('data-count')), el.getAttribute('data-suffix') || '');
    });
    $('radarChipA').textContent = s.totalDoses;
    $('radarChipB').textContent = s.freshPct + '%';

    $('statsCards').innerHTML =
      '<div class="stat-card"><b>' + s.facilities + '</b><span>منشأة في الشبكة</span></div>' +
      '<div class="stat-card"><b>' + s.totalDoses + '</b><span>جرعة إجمالية مؤكدة</span></div>' +
      '<div class="stat-card' + (s.freshPct < 50 ? ' warn' : '') + '"><b>' + s.freshPct + '%</b><span>بيانات حديثة التأكيد (≤ ساعة)</span></div>' +
      '<div class="stat-card warn"><b>' + s.weakCities.length + '</b><span>مدن ضعيفة التغطية تحتاج ضم منشآت</span></div>';

    var maxDoses = Math.max.apply(null, s.perCase.map(function (r) { return r.doses; }).concat([1]));
    $('caseChart').innerHTML = s.perCase.map(function (r) {
      var pct = Math.round((r.doses / maxDoses) * 100);
      return '<div class="chart-row"><span>' + esc(r.name) + '</span>' +
        '<span class="chart-track"><span class="chart-fill' + (r.facilitiesInStock <= 2 ? ' bad' : pct < 35 ? ' warn' : '') +
        '" style="display:block;width:' + pct + '%"></span></span><b>' + r.doses + '</b></div>' +
        '<div class="muted small" style="margin:-.2rem 0 .4rem">متوفر في ' + r.facilitiesInStock + ' من ' + r.facilitiesTotal + ' منشأة تدرجه</div>';
    }).join('');

    $('cityChart').innerHTML = s.perCity.slice().sort(function (a, b) { return b.freshPct - a.freshPct; }).map(function (r) {
      return '<div class="chart-row"><span>' + esc(r.name) + '</span>' +
        '<span class="chart-track"><span class="chart-fill' + (r.freshPct < 40 ? ' bad' : r.freshPct < 65 ? ' warn' : '') +
        '" style="display:block;width:' + r.freshPct + '%"></span></span><b>' + r.freshPct + '%</b></div>' +
        '<div class="muted small" style="margin:-.2rem 0 .4rem">' + r.facilities + ' منشأة · ' + r.doses + ' جرعة</div>';
    }).join('') +
    (s.weakCities.length
      ? '<div class="weak-note">تغطية ضعيفة: ' + s.weakCities.map(function (r) { return esc(r.name); }).join('، ') +
        ' — أولوية ضم منشآت وتجديد تأكيدات هناك.</div>' : '');

    var levelText = { ok: 'مستقر', warn: 'يحتاج متابعة', critical: 'نقص حرج' };
    $('shortageBoard').innerHTML = L.shortageBoard(workData()).map(function (r) {
      return '<div class="shortage-row"><span>' + esc(r.name) +
        '<small>' + r.doses + ' جرعة · نفد في ' + r.zero + ' · منخفض في ' + r.low + ' · مريح في ' + r.ok + '</small></span>' +
        '<span class="level-pill ' + r.level + '">' + levelText[r.level] + '</span></div>';
    }).join('');
  }

  /* ---------- السعار ---------- */
  function renderRabies() {
    var input = $('rabiesStart');
    if (!input.value) input.value = store.rabiesStart || new Date().toISOString().slice(0, 10);
    var schedule = L.rabiesSchedule(input.value);
    var today = new Date().toISOString().slice(0, 10);
    $('rabiesTimeline').innerHTML = schedule.map(function (d) {
      var done = d.dateISO < today, isToday = d.dateISO === today;
      return '<li class="' + (done ? 'done' : '') + '"><span class="dose-day">اليوم ' + d.day + '</span>' +
        '<b>الجرعة ' + d.dose + (done ? ' ✓' : isToday ? ' — اليوم' : '') + '</b><span>' + d.dateISO + '</span></li>';
    }).join('');
  }
  $('rabiesStart').addEventListener('change', function () {
    store.rabiesStart = this.value; persist(); renderRabies();
  });
  $('rabiesRemindBtn').addEventListener('click', function () {
    var start = $('rabiesStart').value || new Date().toISOString().slice(0, 10);
    store.rabiesStart = start; persist();
    var schedule = L.rabiesSchedule(start);
    notify('تذكير جرعات السعار مفعّل: ' + schedule.map(function (d) {
      return 'جرعة ' + d.dose + ' يوم ' + d.dateISO;
    }).join('، ') + '. التزم بتوجيه الطبيب المعالج.', 'warn');
    toast('تم تفعيل تذكير جرعات السعار — راجع إشعاراتك');
    renderRabies();
  });

  /* ---------- الحجز ---------- */
  var pendingReserve = null;
  function openModal(html) { $('modalBody').innerHTML = html; $('modalBackdrop').hidden = false; }
  function closeModal() { $('modalBackdrop').hidden = true; pendingReserve = null; }
  $('modalClose').addEventListener('click', closeModal);
  $('modalBackdrop').addEventListener('click', function (e) { if (e.target === this) closeModal(); });

  function openReserve(facId) {
    var f = facById(facId), item = f.stock[state.caseId], c = caseById(state.caseId);
    if (!item || item.doses <= 0) { toast('نفد المخزون في هذه المنشأة — اختر البديل التالي', 'error'); return; }
    pendingReserve = { facId: facId, caseId: state.caseId };
    openModal(
      '<h3>حجز جرعة تجريبي</h3><p class="muted" style="margin:0">حجز عرضي برقم مرجعي وعدّاد احتفاظ 30 دقيقة. لا يغني عن الاتصال بالمنشأة أو الإسعاف 123 في طارئ حقيقي.</p>' +
      '<div class="reserve-summary"><span><b>' + esc(c.item) + '</b> — ' + esc(f.name) + '</span>' +
      '<span>المخزون المؤكد: ' + item.doses + ' جرعة · آخر تأكيد ' + L.formatRelative(item.confirmedMins) + '</span>' +
      '<span>الوصول المتوقع: ~' + f.etaMin + ' دقيقة (' + f.distanceKm + ' كم) · ' + esc(f.district) + '، ' + esc(cityName(f.city)) + '</span></div>' +
      '<div class="field"><label for="resName">اسم المريض (اختياري)</label><input id="resName" type="text" placeholder="مثال: أحمد محمد" autocomplete="name"></div>' +
      '<div class="field"><label for="resPhone">رقم الموبايل (اختياري — للتنبيه)</label><input id="resPhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel"></div>' +
      '<p class="form-error" id="resError"></p>' +
      '<button type="button" class="btn btn--danger btn--lg" id="confirmReserveBtn" style="width:100%">أكّد حجز الجرعة الآن</button>');
    $('confirmReserveBtn').addEventListener('click', confirmReserve);
  }
  function confirmReserve() {
    var phone = $('resPhone').value.trim(), name = $('resName').value.trim();
    if (!L.validateEgyptPhone(phone)) {
      $('resError').textContent = 'رقم الموبايل غير صحيح — اكتب رقمًا مصريًا من 11 رقمًا يبدأ بـ 01، أو اتركه فارغًا.';
      return;
    }
    var f = facById(pendingReserve.facId), item = f.stock[pendingReserve.caseId];
    var c = caseById(pendingReserve.caseId);
    if (!item || item.doses <= 0) { closeModal(); toast('نفد المخزون قبل إتمام الحجز — اختر البديل التالي', 'error'); refreshAll(); return; }
    item.doses -= 1;
    saveOverride(f.id, pendingReserve.caseId);
    var reservation = {
      id: 'r' + Date.now(), ref: L.makeRefCode(f.id + pendingReserve.caseId + Date.now()),
      facId: f.id, caseId: pendingReserve.caseId, name: name, phone: phone,
      createdAt: Date.now(), expiresAt: Date.now() + 30 * 60000, status: 'active'
    };
    store.reservations.unshift(reservation);
    persist();
    notify('تم حجز جرعة ' + c.item + ' في ' + f.name + ' برقم مرجعي ' + reservation.ref + ' — الاحتفاظ 30 دقيقة.', 'info');
    openModal(
      '<div class="center"><div class="success-mark">✓</div><h3>تم حجز الجرعة</h3>' +
      '<p class="muted">اعرض الرقم المرجعي عند الوصول، واتصل بالمنشأة الآن لتأكيد الاستعداد.</p>' +
      '<p class="ref-code">' + reservation.ref + '</p>' +
      '<p>الاحتفاظ المتبقي: <span class="countdown" data-countdown="' + reservation.id + '">30:00</span></p></div>' +
      '<div class="reserve-summary"><span><b>' + esc(c.item) + '</b> — ' + esc(f.name) + '</span>' +
      '<span>' + esc(f.district) + '، ' + esc(cityName(f.city)) + ' · وصول ~' + f.etaMin + ' دقيقة</span></div>' +
      '<div class="fac-actions" style="margin-top:1.1rem"><a class="btn btn--ghost" href="tel:' + f.phone + '">اتصال بالمنشأة</a>' +
      '<button type="button" class="btn btn--primary" id="viewReservationsBtn">حجوزاتي</button></div>');
    $('viewReservationsBtn').addEventListener('click', function () { closeModal(); location.hash = '#/bookings'; });
    refreshAll();
  }
  function cancelReservation(id, expired) {
    var r = store.reservations.filter(function (x) { return x.id === id; })[0];
    if (!r || r.status !== 'active') return;
    r.status = expired ? 'expired' : 'cancelled';
    var f = facById(r.facId);
    if (f && f.stock[r.caseId]) { f.stock[r.caseId].doses += 1; saveOverride(f.id, r.caseId); }
    persist();
    notify(expired
      ? 'انتهى احتفاظ الحجز ' + r.ref + ' وعادت الجرعة للمخزون المعروض.'
      : 'تم إلغاء الحجز ' + r.ref + ' وعادت الجرعة للمخزون المعروض.', expired ? 'warn' : 'info');
    refreshAll();
    if (!$('drawer').hidden) openDrawer('reservations');
  }

  /* ---------- الدرج: محفوظة / إشعارات / حجوزات ---------- */
  function openDrawer(kind) {
    var titles = { saved: 'المنشآت المحفوظة', notifications: 'إشعاراتي', reservations: 'حجوزاتي' };
    $('drawerTitle').textContent = titles[kind];
    var body = '';
    if (kind === 'saved') {
      body = store.saved.length ? store.saved.map(function (id) {
        var f = facById(id); if (!f) return '';
        var item = f.stock[state.caseId];
        return '<div class="drawer-item"><strong>' + esc(f.name) + '</strong>' +
          '<span class="muted">' + esc(cityName(f.city)) + '، ' + esc(f.district) + ' · وصول ~' + f.etaMin + ' دقيقة</span><br>' +
          '<span class="muted">' + esc(caseById(state.caseId).item) + ': ' +
          (item ? item.doses + ' جرعة — آخر تأكيد ' + L.formatRelative(item.confirmedMins) : 'غير مدرجة') + '</span>' +
          '<div class="fac-actions"><a class="btn btn--ghost btn--sm" href="tel:' + f.phone + '">اتصال</a>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="unsave" data-id="' + f.id + '">إزالة</button></div></div>';
      }).join('') : '<p class="alerts-empty">لا منشآت محفوظة بعد — اضغط علامة الحفظ على أي بطاقة.</p>';
    } else if (kind === 'notifications') {
      body = store.notifications.length ? store.notifications.map(function (n) {
        return '<div class="drawer-item"><span>' + esc(n.text) + '</span><br><span class="muted">' +
          new Date(n.at).toLocaleString('ar-EG') + '</span></div>';
      }).join('') : '<p class="alerts-empty">لا إشعارات بعد.</p>';
      store.notifications.forEach(function (n) { n.read = true; });
      persist(); renderBadges();
    } else {
      body = store.reservations.length ? store.reservations.map(function (r) {
        var f = facById(r.facId), c = caseById(r.caseId);
        var statusText = r.status === 'active' ? 'نشط — الجرعة محتجزة لك'
          : r.status === 'expired' ? 'منتهي الاحتفاظ' : 'ملغي';
        return '<div class="drawer-item"><span class="ref-code">' + r.ref + '</span>' +
          '<strong>' + esc(c.item) + ' — ' + esc(f ? f.name : '') + '</strong>' +
          '<span class="muted">' + statusText + (r.name ? ' · باسم ' + esc(r.name) : '') + '</span>' +
          (r.status === 'active'
            ? '<br>الاحتفاظ المتبقي: <span class="countdown" data-countdown="' + r.id + '">--:--</span>' +
              '<div class="fac-actions"><a class="btn btn--ghost btn--sm" href="tel:' + (f ? f.phone : '') + '">اتصال بالمنشأة</a>' +
              '<button type="button" class="btn btn--ghost btn--sm" data-action="cancel-res" data-id="' + r.id + '">إلغاء الحجز</button></div>'
            : '') + '</div>';
      }).join('') : '<p class="alerts-empty">لا حجوزات بعد — احجز جرعة من أي بطاقة منشأة متوفرة.</p>';
    }
    $('drawerBody').innerHTML = body;
    $('drawer').hidden = false;
    $('drawerBackdrop').hidden = false;
    tickCountdowns();
  }
  function closeDrawer() { $('drawer').hidden = true; $('drawerBackdrop').hidden = true; }
  $('drawerClose').addEventListener('click', closeDrawer);
  $('drawerBackdrop').addEventListener('click', closeDrawer);
  $('savedBtn').addEventListener('click', function () { location.hash = '#/saved'; });
  $('bellBtn').addEventListener('click', function () { location.hash = '#/alerts'; });

  /* ---------- إجراءات البطاقات ---------- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-action'), id = btn.getAttribute('data-id');
    if (action === 'save' || action === 'unsave') {
      var idx = store.saved.indexOf(id);
      if (idx > -1) { store.saved.splice(idx, 1); toast('أُزيلت من المحفوظة'); }
      else {
        store.saved.push(id);
        toast('حُفظت ' + facById(id).name + ' في منشآتك');
        notify('حفظت ' + facById(id).name + ' — سننبهك عند تغيّر مخزونها في التشغيل الحقيقي.', 'info');
      }
      persist(); renderBadges(); renderResults(); renderSavedPage();
    } else if (action === 'reserve') openReserve(id);
    else if (action === 'watch') {
      notify('سننبهك عند توفر ' + caseById(state.caseId).item + ' في ' + facById(id).name + ' (تنبيه تجريبي).', 'warn');
      toast('تم تفعيل تنبيه التوفر لهذه المنشأة', 'warn');
    } else if (action === 'cancel-res') cancelReservation(id, false);
    else if (action === 'share') {
      var f = facById(id), item = f.stock[state.caseId], c = caseById(state.caseId);
      var text = 'ترياق (عرض تجريبي): ' + c.item + ' متوفر في ' + f.name + ' — ' + item.doses +
        ' جرعة، آخر تأكيد ' + L.formatRelative(item.confirmedMins) + '، وصول ~' + f.etaMin +
        ' دقيقة، ' + f.district + '، ' + cityName(f.city) + '. في طارئ حقيقي اتصل بالإسعاف 123.';
      if (navigator.share) navigator.share({ title: 'ترياق', text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('تم نسخ ملخص المنشأة — الصقه لأي حد من الأسرة'); });
      else toast(text);
    }
  });

  /* ---------- عدّادات وتحديث دوري خفيف ---------- */
  function tickCountdowns() {
    var now = Date.now();
    Array.prototype.forEach.call(document.querySelectorAll('[data-countdown]'), function (el) {
      var r = store.reservations.filter(function (x) { return x.id === el.getAttribute('data-countdown'); })[0];
      if (!r) return;
      var left = r.expiresAt - now;
      el.textContent = L.formatCountdown(left);
      el.classList.toggle('expired', left <= 0);
      if (left <= 0 && r.status === 'active') cancelReservation(r.id, true);
    });
  }
  setInterval(tickCountdowns, 1000);
  /* تقدم عمر التأكيدات كل دقيقة وإعادة الترتيب */
  setInterval(function () {
    facilities.forEach(function (f) {
      Object.keys(f.stock).forEach(function (k) { f.stock[k].confirmedMins += 1; });
    });
    renderResults(); renderMap(); renderAlerts();
  }, 60000);
  /* محاكاة تحديثات حية للعرض: منشأة عشوائية تؤكد مخزونها كل ~50 ثانية */
  setInterval(function () {
    if (!state.liveSim || store.lowNet || document.hidden) return;
    var f = facilities[Math.floor(Math.random() * facilities.length)];
    var keys = Object.keys(f.stock);
    var caseId = keys[Math.floor(Math.random() * keys.length)];
    f.stock[caseId].confirmedMins = 0;
    saveOverride(f.id, caseId);
    if (f.city === state.cityId && caseId === state.caseId) {
      toast('تحديث حي (محاكاة عرض): أكّدت ' + f.name + ' مخزون ' + caseById(caseId).item + ' الآن');
    }
    renderResults(); renderMap(); renderStats();
  }, 50000);

  /* ---------- ظهور تدريجي خفيف ---------- */
  function initReveal() {
    if (store.lowNet || !('IntersectionObserver' in window) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('revealed'); io.unobserve(en.target); }
      });
    }, { threshold: 0.08 });
    Array.prototype.forEach.call(document.querySelectorAll('.section'), function (s) {
      s.classList.add('reveal'); io.observe(s);
    });
  }

  function renderBookingsPage() {
    var list = $('bookingsList'); if (!list) return;
    $('bookingsCount').textContent = store.reservations.length;
    list.innerHTML = store.reservations.length ? store.reservations.map(function (r) {
      var f = facById(r.facId), c = caseById(r.caseId);
      var statusText = r.status === 'active' ? 'نشط — الجرعة محتجزة لك' : r.status === 'expired' ? 'منتهي الاحتفاظ' : 'ملغي';
      return '<div class="drawer-item page-item"><span class="ref-code">' + r.ref + '</span>' +
        '<strong>' + esc(c.item) + ' — ' + esc(f ? f.name : '') + '</strong>' +
        '<span class="muted">' + statusText + (r.name ? ' · باسم ' + esc(r.name) : '') + ' · ' +
        esc(f ? cityName(f.city) + '، ' + f.district : '') + '</span>' +
        (r.status === 'active' ? '<br>الاحتفاظ المتبقي: <span class="countdown" data-countdown="' + r.id + '">--:--</span>' +
          '<div class="fac-actions"><a class="btn btn--ghost btn--sm" href="tel:' + (f ? f.phone : '') + '">اتصال بالمنشأة</a>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="cancel-res" data-id="' + r.id + '">إلغاء الحجز</button></div>' : '') + '</div>';
    }).join('') : '<p class="alerts-empty">لا حجوزات بعد — <a href="#/results">احجز جرعة من النتائج</a>.</p>';
  }
  function renderSavedPage() {
    var list = $('savedList'); if (!list) return;
    $('savedCount').textContent = store.saved.length;
    list.innerHTML = store.saved.length ? store.saved.map(function (id) {
      var f = facById(id); if (!f) return '';
      var item = f.stock[state.caseId];
      return '<div class="drawer-item page-item"><strong>' + esc(f.name) + '</strong>' +
        '<span class="muted">' + esc(cityName(f.city)) + '، ' + esc(f.district) + ' · وصول ~' + f.etaMin + ' دقيقة</span><br>' +
        '<span class="muted">' + esc(caseById(state.caseId).item) + ': ' +
        (item ? item.doses + ' جرعة — آخر تأكيد ' + L.formatRelative(item.confirmedMins) : 'غير مدرجة لهذه الحالة') + '</span>' +
        '<div class="fac-actions"><a class="btn btn--ghost btn--sm" href="tel:' + f.phone + '">اتصال</a>' +
        '<a class="btn btn--ghost btn--sm" href="#/map?case=' + state.caseId + '&city=' + f.city + '">على الخريطة</a>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="unsave" data-id="' + f.id + '">إزالة</button></div></div>';
    }).join('') : '<p class="alerts-empty">لا منشآت محفوظة بعد — <a href="#/results">ابحث واحفظ منشأة</a>.</p>';
  }
  function refreshAll() {
    renderResults(); renderMap(); renderAlerts(); renderPanel(); renderStats(); renderBadges();
    renderBookingsPage(); renderSavedPage(); tickCountdowns();
  }
  window.TIRYAQ_APP = {
    setContext: function (caseId, cityId) {
      var changed = false;
      if (caseId && caseById(caseId) && state.caseId !== caseId) { state.caseId = caseId; changed = true; }
      if (cityId && DATA.CITIES.some(function (c) { return c.id === cityId; }) && state.cityId !== cityId) {
        state.cityId = cityId; $('citySelect').value = cityId; changed = true;
      }
      if (changed) { renderCases(); refreshAll(); }
    },
    getContext: function () { return { caseId: state.caseId, cityId: state.cityId }; },
    refreshAll: refreshAll
  };

  /* ---------- بدء التشغيل ---------- */
  applyTheme(); applyLowNet(); updateOnline();
  $('citySelect').value = state.cityId;
  renderCases(); renderUrgency(); renderMyNotifications(); refreshAll(); initReveal();
  /* حجوزات انتهت أثناء غياب المستخدم */
  store.reservations.slice().forEach(function (r) {
    if (r.status === 'active' && r.expiresAt <= Date.now()) cancelReservation(r.id, true);
  });
  tickCountdowns();
})();
