/* ترياق — واجهة متصلة بـAPI حقيقي (نفس الـorigin) افتراضيًا.
   وضع العرض التجريبي منفصل تمامًا ولا يعمل إلا عند ?demo=1 في الرابط. */
(function () {
  'use strict';
  var DATA = window.TIRYAQ_DATA, L = window.TIRYAQ_LOGIC;
  var DEMO = false;
  try { DEMO = new URLSearchParams(location.search).get('demo') === '1'; } catch (e) { /* متصفح قديم */ }
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- الحالة والحفظ المحلي ---------- */
  var LS_KEY = 'tiryaq-demo-v1';
  var store = {
    theme: 'dark', lowNet: false, saved: [], savedReal: [], reservations: [],
    realBookings: [], notifications: [], overrides: {}, flags: {}, rabiesStart: ''
  };
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) store = Object.assign(store, JSON.parse(raw));
  } catch (e) { /* تخزين غير متاح — نكمل بالذاكرة */ }
  ['saved', 'savedReal', 'reservations', 'realBookings', 'notifications'].forEach(function (k) {
    if (!Array.isArray(store[k])) store[k] = [];
  });
  function persist() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(store, function (k, v) { return k === '_expiryChecked' ? undefined : v; })); } catch (e) { /* تجاهل */ }
  }
  function savedList() { return DEMO ? store.saved : store.savedReal; }

  /* كتالوج الحالات: الشكل (أيقونة/لون) من ملف العرض، والنصوص في الوضع الحقيقي من /api/meta.
     لا منشآت ولا مخزون تجريبي إطلاقًا في الوضع الحقيقي. */
  var CASE_VISUAL = {};
  DATA.CASES.forEach(function (c) { CASE_VISUAL[c.id] = { color: c.color, icon: c.icon }; });
  var DEFAULT_ICON = '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>';
  var CASES = DATA.CASES.slice();
  var CITIES = DEMO ? DATA.CITIES.slice() : [];

  var state = {
    caseId: 'snake', cityId: DEMO ? 'cairo' : '', sort: 'smart',
    onlyInStock: true, onlyFresh: false, type: 'all',
    panelFacilityId: DEMO ? DATA.FACILITIES[0].id : null, mapSelectedId: null,
    loading: !DEMO, loadError: null, loadedOnce: DEMO, meta: null,
    userLatLng: null, serverAlerts: [],
    auth: { checked: DEMO, user: null, facility: null },
    inventory: [], facilityBookings: [], facilityDataError: null
  };
  /* رابط عميق قبل اكتمال التحميل: احتفظ بالحالة/المدينة المطلوبة */
  try {
    var hashParams = new URLSearchParams((location.hash.split('?')[1] || ''));
    if (hashParams.get('case')) state.caseId = hashParams.get('case');
    if (hashParams.get('city')) state.cityId = hashParams.get('city');
  } catch (e) { /* تجاهل */ }

  var facilities = DEMO ? DATA.FACILITIES.map(function (f) {
    var copy = JSON.parse(JSON.stringify(f));
    var ov = store.overrides[f.id];
    if (ov) Object.keys(ov).forEach(function (caseId) {
      if (copy.stock[caseId]) Object.assign(copy.stock[caseId], ov[caseId]);
    });
    return copy;
  }) : [];

  function facById(id) { return facilities.filter(function (f) { return f.id === id; })[0]; }
  function caseById(id) {
    return CASES.filter(function (c) { return c.id === id; })[0] || CASES[0] ||
      { id: id, name: id, item: id, hint: '', color: '#12d6b5', icon: DEFAULT_ICON };
  }
  function cityName(id) {
    if (!id) return '—';
    var c = CITIES.filter(function (x) { return x.id === id; })[0];
    if (c) return c.name;
    var f = facilities.filter(function (x) { return x.city === id && x.cityName; })[0];
    return f ? f.cityName : id;
  }
  function saveOverride(facId, caseId) {
    if (!DEMO) return;
    var item = facById(facId).stock[caseId];
    store.overrides[facId] = store.overrides[facId] || {};
    store.overrides[facId][caseId] = {
      doses: item.doses, confirmedMins: item.confirmedMins,
      expiryDays: item.expiryDays, batch: item.batch
    };
    persist();
  }
  function workCities() {
    var list = CITIES.slice(), seen = {};
    list.forEach(function (c) { seen[c.id] = true; });
    facilities.forEach(function (f) {
      if (f.city && !seen[f.city]) { seen[f.city] = true; list.push({ id: f.city, name: f.cityName || f.city, region: '' }); }
    });
    return list;
  }
  function workData() { return { CASES: CASES, CITIES: workCities(), FACILITIES: facilities }; }

  /* ---------- عميل API ---------- */
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    return fetch(path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* رد غير JSON */ }
        if (!res.ok) {
          var err = new Error((data && (data.message || data.error)) ||
            ('تعذّر إتمام الطلب (رمز ' + res.status + ')'));
          err.status = res.status; err.data = data;
          throw err;
        }
        return data;
      });
    }, function () {
      var err = new Error('لا اتصال بالخادم الآن — تحقق من الشبكة وحاول مجددًا. في طارئ اتصل بالإسعاف 123.');
      err.status = 0;
      throw err;
    });
  }
  function apiErrorText(err, fallback) {
    if (err && err.data && err.data.error === 'out_of_stock')
      return (err.data.message || 'نفد المخزون في هذه المنشأة قبل إتمام الحجز — اختر البديل التالي.');
    return (err && err.message) || fallback || 'حدث خطأ غير متوقع — حاول مجددًا.';
  }

  /* ---------- تطبيع بيانات الخادم لشكل منطق الترتيب ---------- */
  function normalizeItem(item) {
    item = item || {};
    var confirmedMins = item.confirmedMins;
    if (confirmedMins == null && item.confirmedAt) {
      var t = Date.parse(item.confirmedAt);
      if (!isNaN(t)) confirmedMins = Math.max(0, Math.round((Date.now() - t) / 60000));
    }
    var expiryDays = item.expiryDays;
    if (expiryDays == null && item.expiryDate) {
      var d = Date.parse(item.expiryDate);
      if (!isNaN(d)) expiryDays = Math.round((d - Date.now()) / 86400000);
    }
    return {
      doses: Number(item.doses) || 0,
      confirmedMins: confirmedMins == null ? 100000 : Number(confirmedMins),
      confirmedAt: item.confirmedAt || null,
      expiryDays: expiryDays == null ? 0 : Number(expiryDays),
      expiryDate: item.expiryDate || null,
      batch: item.batch || '—'
    };
  }
  function normalizeFacility(f) {
    var stock = {};
    Object.keys(f.stock || {}).forEach(function (caseId) { stock[caseId] = normalizeItem(f.stock[caseId]); });
    var etaReal = (f.etaMin == null || f.etaEstimated === false) ? null : Number(f.etaMin);
    return {
      id: f.id, name: f.name || 'منشأة بلا اسم', type: f.type || 'منشأة صحية',
      city: f.city || '', cityName: f.cityName || '', district: f.district || '',
      phone: f.phone || '', address: f.address || '',
      distanceKm: f.distanceKm == null ? null : Number(f.distanceKm),
      /* etaMin الداخلي للترتيب فقط: غياب التقدير = آخر الترتيب، ولا يُعرض أبدًا */
      etaMin: etaReal == null ? 999 : etaReal, etaReal: etaReal,
      etaEstimated: etaReal != null,
      mapX: f.mapX == null ? null : Math.max(4, Math.min(96, Number(f.mapX))),
      mapY: f.mapY == null ? null : Math.max(6, Math.min(92, Number(f.mapY))),
      open24: !!f.open24, verified: f.verified == null ? true : !!f.verified,
      rating: f.rating == null ? null : f.rating,
      stock: stock
    };
  }
  /* نصوص صادقة: لا رقم وهمي عند غياب المسافة/الزمن/التأكيد */
  function etaText(f) {
    return f.etaReal != null ? 'وصول ~' + Math.round(f.etaReal) + ' دقيقة' : 'زمن الوصول غير محسوب';
  }
  function distText(f) {
    return f.distanceKm != null ? f.distanceKm + ' كم' : 'المسافة غير محسوبة';
  }
  function expiryText(item) {
    if (item.expiryDate) return String(item.expiryDate).slice(0, 10);
    return L.expiryDateLabel(item.expiryDays);
  }
  function confirmedText(item) {
    if (!DEMO && !item.confirmedAt && item.confirmedMins >= 100000) return 'وقت آخر تأكيد غير معروف';
    return 'آخر تأكيد ' + L.formatRelative(item.confirmedMins);
  }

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
    $('savedBadge').hidden = savedList().length === 0;
    $('savedBadge').textContent = savedList().length;
    $('myNotifCount').textContent = store.notifications.length;
  }

  /* ---------- شريط الوضع والنصوص حسب الوضع ---------- */
  function renderModeBar() {
    var bar = $('modeBar'), text = $('modeBarText'), actions = $('modeBarActions');
    bar.className = 'demo-bar mode-bar';
    if (DEMO) {
      text.innerHTML = '<strong>وضع عرض تجريبي منفصل — بيانات وهمية:</strong> كل المنشآت والمخزون والحجوزات هنا للعرض فقط وليست حقيقية. ' +
        'في طارئ حقيقي اتصل بالإسعاف <a href="tel:123" class="demo-bar__call">123</a> ولا تعتمد على بيانات هذا العرض.';
      actions.innerHTML = '<a class="btn btn--primary btn--sm" href="' +
        esc(location.pathname + location.hash) + '">العودة للوضع الحقيقي</a>';
      return;
    }
    if (state.loading && !state.loadedOnce) {
      bar.classList.add('mode-bar--real');
      text.innerHTML = '<strong>جارٍ تحميل البيانات الحقيقية من الخادم…</strong> ' +
        'في طارئ حقيقي اتصل بالإسعاف <a href="tel:123" class="demo-bar__call">123</a> ولا تنتظر أي موقع.';
      actions.innerHTML = '';
      return;
    }
    if (state.loadError && !state.loadedOnce) {
      bar.classList.add('mode-bar--error');
      text.innerHTML = '<strong>تعذّر تحميل البيانات الحقيقية من الخادم.</strong> ' + esc(state.loadError) +
        ' في طارئ اتصل بالإسعاف <a href="tel:123" class="demo-bar__call">123</a>.';
      actions.innerHTML = '<button type="button" class="btn btn--primary btn--sm" data-action="retry-load">إعادة المحاولة</button>';
      return;
    }
    if (!facilities.length) {
      bar.classList.add('mode-bar--empty');
      text.innerHTML = '<strong>النظام حقيقي لكن لا توجد منشآت حقيقية مسجلة ومعتمدة بعد — النتائج فارغة حتى تسجل منشأة وتُعتمد.</strong> ' +
        'في طارئ اتصل بالإسعاف <a href="tel:123" class="demo-bar__call">123</a> أو توجّه لأقرب مستشفى فورًا.';
      actions.innerHTML = '<a class="btn btn--danger btn--sm" href="#/facility">سجّل منشأتك</a>';
      return;
    }
    bar.classList.add('mode-bar--real');
    text.innerHTML = '<strong>بيانات حقيقية من المنشآت المعتمدة:</strong> المخزون من إدخال المنشآت نفسها، وآخر تأكيد ظاهر بجانب كل رقم — اتصل بالمنشأة قبل التحرك. ' +
      'في طارئ اتصل بالإسعاف <a href="tel:123" class="demo-bar__call">123</a>.';
    actions.innerHTML = '<a class="btn btn--ghost btn--sm" href="#/facility">سجّل منشأتك</a>';
  }
  function applyModeChrome() {
    if (DEMO) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-demo]'), function (el) {
        el.textContent = el.getAttribute('data-demo');
      });
      document.title = document.title + ' (عرض تجريبي)';
    }
    $('geoRow').hidden = DEMO;
    $('mapYou').hidden = !DEMO;
    $('demoFacilityPanel').hidden = !DEMO;
    $('realFacilityPanel').hidden = DEMO;
    document.body.classList.toggle('is-demo', DEMO);
    renderModeBar();
  }

  /* ---------- الثيم ووضع الشبكة ---------- */
  function applyTheme() { document.documentElement.setAttribute('data-theme', store.theme); }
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
      ? 'وضع ضعف الشبكة مفعّل: نسخة خفيفة سريعة بلا حركات'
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
    CASES.forEach(function (c) {
      if (c.name.indexOf(q) > -1 || c.item.indexOf(q) > -1)
        items.push({ kind: 'حالة', title: c.name, sub: c.item, action: 'case', id: c.id });
    });
    workCities().forEach(function (c) {
      if (c.name.indexOf(q) > -1)
        items.push({ kind: 'مدينة', title: c.name, sub: c.region || '', action: 'city', id: c.id });
    });
    facilities.forEach(function (f) {
      if (f.name.indexOf(q) > -1 || (f.district || '').indexOf(q) > -1 || f.type.indexOf(q) > -1)
        items.push({ kind: f.type, title: f.name, sub: cityName(f.city) + (f.district ? ' — ' + f.district : ''), action: 'facility', id: f.id });
    });
    if (!items.length) {
      suggest.innerHTML = '<button type="button" disabled><span class="s-sub">لا نتائج لـ «' + esc(q) + '»' +
        (!DEMO && !facilities.length ? ' — لا منشآت معتمدة مسجلة بعد' : ' — جرّب: ثعبان، القاهرة، سموم') + '</span></button>';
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
    else if (it.action === 'city') { state.cityId = it.id; renderCityOptions(); refreshAll(); scrollToResults(); }
    else {
      var f = facById(it.id);
      state.cityId = f.city; renderCityOptions();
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

  /* ---------- اختيار الحالة والمدينة والموقع ---------- */
  function renderCases() {
    $('caseGrid').innerHTML = CASES.map(function (c) {
      return '<button type="button" class="case-card" role="radio" data-case="' + esc(c.id) + '"' +
        ' aria-checked="' + (state.caseId === c.id) + '" style="--case-color:' + (c.color || '#12d6b5') + '">' +
        '<span class="case-card__icon"><svg viewBox="0 0 24 24">' + (c.icon || DEFAULT_ICON) + '</svg></span>' +
        '<strong>' + esc(c.name) + '</strong><small>' + esc(c.item) + '</small></button>';
    }).join('');
    $('caseHint').textContent = caseById(state.caseId).hint || '';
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

  function renderCityOptions() {
    var sel = $('citySelect');
    var cities = workCities();
    if (!cities.length) {
      sel.innerHTML = '<option value="">لا مدن مسجلة بعد</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    var html = cities.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + (c.region ? ' — ' + esc(c.region) : '') + '</option>';
    }).join('');
    if (state.cityId && !cities.some(function (c) { return c.id === state.cityId; })) {
      html += '<option value="' + esc(state.cityId) + '">' + esc(cityName(state.cityId)) + '</option>';
    }
    sel.innerHTML = html;
    sel.value = state.cityId || cities[0].id;
    if (!state.cityId) state.cityId = sel.value;
  }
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
    if (!DEMO && state.loading && !state.loadedOnce) { toast('جارٍ تحميل البيانات الحقيقية…'); return; }
    if (!DEMO && !facilities.length) {
      toast('لا توجد منشآت حقيقية مسجلة ومعتمدة بعد — في طارئ اتصل بالإسعاف 123', 'error');
      return;
    }
    var r = currentRanking();
    var best = r.results.filter(function (x) { return x.inStock; })[0] || r.fallback[0];
    if (best) toast('أسرع مخزون موثوق: ' + best.facility.name + ' — ' + best.item.doses + ' جرعة، ' + etaText(best.facility));
    else toast('لا مخزون مؤكد لهذه الحالة في المدينة المختارة — راجع البدائل والتنبيهات، وفي طارئ اتصل 123', 'error');
  });
  function scrollToResults() {
    location.hash = '#/results?case=' + state.caseId + '&city=' + state.cityId;
  }
  $('geoBtn').addEventListener('click', function () {
    if (DEMO) return;
    if (!navigator.geolocation) {
      $('geoStatus').textContent = 'المتصفح لا يدعم تحديد الموقع — زمن الوصول يبقى غير محسوب.';
      return;
    }
    $('geoStatus').textContent = 'جارٍ تحديد موقعك…';
    navigator.geolocation.getCurrentPosition(function (pos) {
      state.userLatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      $('geoStatus').textContent = 'تم استخدام موقعك — المسافة وزمن الوصول محسوبان من الخادم الآن.';
      loadReal({ silent: true }).then(function () {
        toast('حُدّثت المسافات وأزمنة الوصول من موقعك');
      });
    }, function () {
      $('geoStatus').textContent = 'تعذّر تحديد الموقع (رفض أو خطأ) — زمن الوصول يبقى غير محسوب، ولن نعرض رقمًا وهميًا.';
      toast('تعذّر تحديد موقعك — النتائج بدون زمن وصول محسوب', 'warn');
    }, { timeout: 10000, maximumAge: 60000 });
  });

  /* فلاتر */
  function renderTypeFilter() {
    var types = [];
    facilities.forEach(function (f) { if (types.indexOf(f.type) < 0) types.push(f.type); });
    var sel = $('typeFilter');
    sel.innerHTML = '<option value="all">كل أنواع المنشآت</option>' +
      types.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
    sel.value = types.indexOf(state.type) > -1 ? state.type : 'all';
    state.type = sel.value;
  }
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
    var saved = savedList().indexOf(f.id) > -1;
    var stockCls = item.doses <= 0 ? ' zero' : item.doses <= L.LOW_STOCK ? ' low' : '';
    return '<article class="' + (isBest ? 'best-card' : 'fac-card' + (item.doses <= 0 ? ' fac-card--zero' : '')) + '">' +
      '<div class="fac-head"><div>' +
        '<div class="fac-name">' + esc(f.name) + '</div>' +
        '<div class="fac-meta">' + esc(f.type) + ' — ' + esc(f.cityName || cityName(f.city)) +
        (f.district ? '، ' + esc(f.district) : '') +
        ' · ' + distText(f) + ' · ' + etaText(f) +
        (f.rating != null ? ' · تقييم ' + f.rating : '') + '</div>' +
        (f.address ? '<div class="fac-meta">' + esc(f.address) + '</div>' : '') +
      '</div>' +
      '<button type="button" class="save-btn' + (saved ? ' saved' : '') + '" data-action="save" data-id="' + esc(f.id) + '"' +
        ' title="' + (saved ? 'إزالة من المحفوظة' : 'حفظ المنشأة') + '" aria-label="حفظ ' + esc(f.name) + '">' +
        '<svg viewBox="0 0 24 24" fill="' + (saved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3.5h12V21l-6-4.2L6 21z"/></svg></button></div>' +
      '<div class="tags">' +
        (f.verified ? '<span class="tag tag--verified">✓ منشأة معتمدة</span>' : '<span class="tag">غير موثقة بعد</span>') +
        (f.open24 ? '<span class="tag tag--24">تعمل 24 ساعة</span>' : '<span class="tag">ساعات عمل محدودة</span>') +
        '<span class="tag">' + esc(L.trustLabel(r.trust).text) + '</span>' +
        (DEMO ? '<span class="tag">بيانات وهمية</span>' : '') +
      '</div>' +
      '<div class="stock-row">' + (isBest ? trustRing(r.trust) : '') +
        '<span class="stock-num' + stockCls + '">' + item.doses + '</span>' +
        '<span class="stock-info"><b>جرعة ' + esc(c.item) + '</b>' +
        '<span>التشغيلة ' + esc(item.batch) + ' · الصلاحية حتى ' + expiryText(item) +
        (item.expiryDays < 0 ? ' (منتهية الصلاحية!)' : item.expiryDays > 0 && item.expiryDays <= L.EXPIRY_WARN_DAYS ? ' (قريبة!)' : '') + '</span>' +
        '<span class="fresh-note ' + fresh.key + '">● ' + fresh.text + ' — ' + confirmedText(item) + '</span></span>' +
      '</div>' +
      '<div class="meters">' + meterHTML('مؤشر الثقة', r.trust) + meterHTML('حداثة التأكيد', r.freshness) + '</div>' +
      '<div class="reasons">' + r.reasons.map(function (x) { return '<span class="reason">' + esc(x) + '</span>'; }).join('') + '</div>' +
      '<div class="fac-actions">' +
        (f.phone ? '<a class="btn btn--ghost" href="tel:' + esc(f.phone) + '">اتصال فوري</a>' : '') +
        (item.doses > 0
          ? '<button type="button" class="btn btn--primary" data-action="reserve" data-id="' + esc(f.id) + '">احجز جرعة' + (DEMO ? ' (تجريبي)' : '') + '</button>'
          : '<button type="button" class="btn btn--ghost" data-action="watch" data-id="' + esc(f.id) + '">نبّهني عند التوفر</button>') +
        (isBest ? '<button type="button" class="btn btn--ghost" data-action="share" data-id="' + esc(f.id) + '">نسخ الملخص</button>' : '') +
      '</div></article>';
  }

  function currentRanking() {
    return L.rankFacilities(facilities, state.caseId, state.cityId, {
      sort: state.sort, onlyInStock: state.onlyInStock, onlyFresh: state.onlyFresh, type: state.type
    });
  }
  function emptyResultsHTML() {
    if (!DEMO && state.loading && !state.loadedOnce)
      return '<div class="empty-state"><strong>جارٍ تحميل المنشآت المعتمدة من الخادم…</strong>في طارئ لا تنتظر: اتصل بالإسعاف 123.</div>';
    if (!DEMO && state.loadError && !state.loadedOnce)
      return '<div class="empty-state"><strong>تعذّر تحميل البيانات الحقيقية</strong>' + esc(state.loadError) +
        '<div class="fac-actions" style="justify-content:center;margin-top:1rem">' +
        '<button type="button" class="btn btn--primary" data-action="retry-load">إعادة المحاولة</button>' +
        '<a class="btn btn--danger" href="tel:123">اتصل بالإسعاف 123</a></div></div>';
    if (!DEMO && !facilities.length)
      return '<div class="empty-state"><strong>لا توجد منشآت حقيقية مسجلة ومعتمدة بعد</strong>' +
        'النتائج فارغة بصراحة حتى تسجل منشأة وتُعتمد من الإدارة — لن نعرض مخزونًا وهميًا. في طارئ اتصل بالإسعاف 123 أو توجّه لأقرب مستشفى.' +
        '<div class="fac-actions" style="justify-content:center;margin-top:1rem">' +
        '<a class="btn btn--danger" href="#/facility">سجّل منشأتك</a>' +
        '<a class="btn btn--ghost" href="tel:123">اتصل بالإسعاف 123</a></div></div>';
    return '<div class="empty-state"><strong>لا منشآت مطابقة للفلاتر الحالية</strong>' +
      'جرّب إلغاء «تأكيد حديث» أو تغيير نوع المنشأة — أو راجع بدائل المدن الأخرى والتنبيهات بالأسفل. في طارئ اتصل 123.</div>';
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
            '<span>' + p.item.doses + ' جرعة · ' + etaText(p.facility) + ' · ثقة ' + p.trust + '% · ' +
            confirmedText(p.item) + '</span></div>';
        }).join('') + '</div></div>'
      : '';

    var rest = ranking.results.filter(function (r) { return !best || r.facility.id !== best.facility.id; });
    $('resultsGrid').innerHTML = rest.length
      ? rest.map(function (r) { return facilityCardHTML(r, false); }).join('')
      : (best ? '' : emptyResultsHTML());

    $('fallbackWrap').innerHTML = ranking.fallback.length
      ? '<div class="fallback-box"><h3>لا مخزون مؤكد في ' + esc(cityName(state.cityId)) + ' — بدائل من مدن أخرى</h3>' +
        '<p class="muted" style="margin:0">اتصل قبل التحرك لمسافة بعيدة، وفكّر في الإسعاف 123 للنقل الآمن.</p>' +
        '<div class="results-grid">' + ranking.fallback.map(function (r) { return facilityCardHTML(r, false); }).join('') + '</div></div>'
      : '';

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
    var cityFacs = facilities.filter(function (f) { return f.city === state.cityId && f.mapX != null && f.mapY != null; });
    $('mapPins').innerHTML = cityFacs.map(function (f) {
      var item = f.stock[state.caseId];
      return '<button type="button" class="map-pin map-pin--' + pinClass(f) +
        (state.mapSelectedId === f.id ? ' selected' : '') + '" data-pin="' + esc(f.id) + '"' +
        ' style="left:' + f.mapX + '%;top:' + f.mapY + '%"' +
        ' aria-label="' + esc(f.name) + (item ? ' — ' + item.doses + ' جرعة' : ' — لا توفر الحالة') + '">' +
        '<span class="map-pin__head"><b>' + (item ? item.doses : '—') + '</b></span>' +
        '<span class="map-pin__label">' + esc(f.district || f.name) + '</span></button>';
    }).join('');
    renderMapDetail();
  }
  function renderMapDetail() {
    var f = state.mapSelectedId ? facById(state.mapSelectedId) : null;
    if (!f || f.city !== state.cityId) {
      var msg;
      if (!DEMO && state.loading && !state.loadedOnce) msg = 'جارٍ تحميل المنشآت المعتمدة من الخادم…';
      else if (!DEMO && !facilities.length)
        msg = 'لا توجد منشآت حقيقية مسجلة ومعتمدة بعد، فالخريطة فارغة بصراحة. <a href="#/facility">سجّل منشأتك</a> — وفي طارئ اتصل بالإسعاف 123.';
      else if (!facilities.some(function (x) { return x.city === state.cityId; }))
        msg = 'لا منشآت معتمدة في ' + esc(cityName(state.cityId)) + ' بعد — راجع بدائل المدن الأخرى في النتائج، وفي طارئ اتصل 123.';
      else msg = 'اختر نقطة على الخريطة لعرض مخزون «' + esc(caseById(state.caseId).item) + '» في ' +
        esc(cityName(state.cityId)) + ' وآخر تأكيد وخيارات الاتصال والحجز.';
      $('mapDetail').innerHTML = '<h3>تفاصيل المنشأة</h3><p class="muted">' + msg + '</p>';
      return;
    }
    var item = f.stock[state.caseId];
    var head = '<h3>' + esc(f.name) + '</h3><p class="muted" style="margin-top:0">' + esc(f.type) +
      (f.district ? ' — ' + esc(f.district) : '') + ' · ' + distText(f) + ' · ' + etaText(f) +
      (f.open24 ? ' · 24 ساعة' : '') + (f.verified ? ' · معتمدة ✓' : '') + '</p>' +
      (f.address ? '<p class="muted" style="margin-top:0">' + esc(f.address) + '</p>' : '');
    if (!item) {
      $('mapDetail').innerHTML = head + '<p class="fresh-note stale">هذه المنشأة لا توفّر ' +
        esc(caseById(state.caseId).item) + (DEMO ? ' في بيانات العرض.' : ' في مخزونها المُدخل.') + '</p>' +
        '<div class="fac-actions">' + (f.phone ? '<a class="btn btn--ghost" href="tel:' + esc(f.phone) + '">اتصال للاستفسار</a>' : '') + '</div>';
      return;
    }
    var fresh = L.freshnessLabel(item.confirmedMins);
    $('mapDetail').innerHTML = head +
      '<div class="stock-row"><span class="stock-num' + (item.doses <= 0 ? ' zero' : item.doses <= L.LOW_STOCK ? ' low' : '') + '">' +
      item.doses + '</span><span class="stock-info"><b>جرعة ' + esc(caseById(state.caseId).item) + '</b>' +
      '<span>الصلاحية حتى ' + expiryText(item) + ' · تشغيلة ' + esc(item.batch) + '</span>' +
      '<span class="fresh-note ' + fresh.key + '">● ' + fresh.text + ' — ' + confirmedText(item) + '</span></span></div>' +
      '<div class="meters" style="margin:1rem 0">' + meterHTML('مؤشر الثقة', L.trustScore(f, item)) +
      meterHTML('حداثة التأكيد', L.freshnessScore(item.confirmedMins)) + '</div>' +
      '<div class="fac-actions">' + (f.phone ? '<a class="btn btn--ghost" href="tel:' + esc(f.phone) + '">اتصال فوري</a>' : '') +
      (item.doses > 0
        ? '<button type="button" class="btn btn--primary" data-action="reserve" data-id="' + esc(f.id) + '">احجز جرعة</button>'
        : '<button type="button" class="btn btn--ghost" data-action="watch" data-id="' + esc(f.id) + '">نبّهني عند التوفر</button>') +
      '</div>';
  }
  $('mapPins').addEventListener('click', function (e) {
    var pin = e.target.closest('[data-pin]');
    if (!pin) return;
    state.mapSelectedId = pin.getAttribute('data-pin');
    renderMap();
  });

  /* ---------- التنبيهات والإشعارات ---------- */
  var ALERT_ICONS = {
    zero: '⛔', low: '📉', expiry: '⏳', stale: '🕐',
    shortage: '📉', report: '📣', out_of_stock: '⛔'
  };
  function renderAlerts() {
    var alerts;
    if (DEMO) {
      alerts = L.alertsFromData(workData());
      Object.keys(store.flags).forEach(function (key) {
        var parts = key.split(':'), f = facById(parts[0]);
        if (!f) return;
        alerts.unshift({
          kind: parts[2], severity: parts[2] === 'shortage' ? 'critical' : 'warn',
          text: (parts[2] === 'shortage' ? 'بلاغ نقص من المنشأة: ' : 'بلاغ قرب انتهاء صلاحية: ') +
            caseById(parts[1]).name + ' — ' + f.name, city: cityName(f.city)
        });
      });
    } else {
      alerts = state.serverAlerts.map(function (a) {
        var f = a.facilityId ? facById(a.facilityId) : null;
        var sub = [];
        if (f) sub.push(f.cityName || cityName(f.city));
        if (a.caseId) sub.push(caseById(a.caseId).name);
        if (a.at) sub.push(new Date(a.at).toLocaleString('ar-EG'));
        return { kind: a.kind, severity: a.severity || 'info', text: a.text || '', city: sub.join(' — ') };
      });
    }
    $('alertsCount').textContent = alerts.length;
    $('alertsList').innerHTML = alerts.length ? alerts.slice(0, 30).map(function (a) {
      return '<div class="alert-item ' + esc(a.severity) + '"><span class="a-icon" aria-hidden="true">' +
        (ALERT_ICONS[a.kind] || '🔔') + '</span><span>' + esc(a.text) +
        '<small>' + esc(a.city || '') + (DEMO ? ' — بيانات عرض تجريبية' : '') + '</small></span></div>';
    }).join('') : '<p class="alerts-empty">' +
      (!DEMO && !facilities.length
        ? 'لا تنبيهات — لا توجد منشآت حقيقية مسجلة ومعتمدة بعد أصلًا.'
        : 'لا تنبيهات حاليًا — الشبكة مستقرة.') + '</p>';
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

  /* ---------- لوحة المنشأة التجريبية (وضع العرض فقط) ---------- */
  function renderDemoPanelOptions() {
    $('panelFacilitySelect').innerHTML = facilities.map(function (f) {
      return '<option value="' + esc(f.id) + '">' + esc(f.name) + ' (' + esc(cityName(f.city)) + ')</option>';
    }).join('');
    if (state.panelFacilityId) $('panelFacilitySelect').value = state.panelFacilityId;
  }
  $('panelFacilitySelect').addEventListener('change', function () {
    state.panelFacilityId = this.value; renderPanel();
  });
  function renderPanel() {
    if (!DEMO) return;
    var f = facById(state.panelFacilityId) || facilities[0];
    if (!f) return;
    state.panelFacilityId = f.id;
    $('panelMeta').innerHTML = esc(f.type) + ' — ' + esc(cityName(f.city)) + '، ' + esc(f.district) +
      '<br>' + (f.verified ? 'منشأة موثقة ✓' : 'غير موثقة بعد') + (f.open24 ? ' · تعمل 24 ساعة' : ' · ساعات محدودة');
    $('panelItems').innerHTML = Object.keys(f.stock).map(function (caseId) {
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
    if (!DEMO) return;
    var btn = e.target.closest('[data-panel]');
    if (!btn) return;
    var f = facById(state.panelFacilityId), caseId = btn.getAttribute('data-case');
    var item = f.stock[caseId], action = btn.getAttribute('data-panel'), c = caseById(caseId);
    if (action === 'inc') { item.doses = Math.min(999, item.doses + 1); item.confirmedMins = 0; }
    else if (action === 'dec') { item.doses = Math.max(0, item.doses - 1); item.confirmedMins = 0; }
    else if (action === 'confirm') {
      item.confirmedMins = 0;
      toast('تم تأكيد مخزون ' + c.item + ' في ' + f.name + ' — ارتفع مؤشر الثقة فورًا (تجريبي)');
      notify('أكّدت ' + f.name + ' مخزون ' + c.item + ' (' + item.doses + ' جرعة) الآن. (عرض تجريبي)', 'info');
    } else if (action === 'shortage' || action === 'expiry') {
      var key = f.id + ':' + caseId + ':' + action;
      if (store.flags[key]) { delete store.flags[key]; toast('تم إلغاء البلاغ'); }
      else {
        store.flags[key] = Date.now();
        toast(action === 'shortage' ? 'تم نشر بلاغ النقص في تنبيهات الشبكة (تجريبي)' : 'تم نشر بلاغ قرب انتهاء الصلاحية (تجريبي)', 'warn');
        notify((action === 'shortage' ? 'بلاغ نقص: ' : 'بلاغ قرب انتهاء: ') + c.name + ' — ' + f.name + ' (عرض تجريبي)', 'warn');
      }
      persist();
    }
    saveOverride(f.id, caseId);
    refreshAll();
  });

  /* ---------- لوحة المنشأة الحقيقية: حساب ومخزون وبلاغات وحجوزات واردة ---------- */
  var FACILITY_TYPES = ['مستشفى عام', 'مستشفى تخصصي', 'مستشفى جامعي', 'مركز سموم', 'مركز لقاحات', 'صيدلية', 'بنك دم', 'منشأة صحية أخرى'];
  function bookingStatusText(status) {
    return {
      held: 'محتجزة — بانتظار الاستلام', active: 'نشطة — الجرعة محتجزة',
      cancelled: 'ملغاة', canceled: 'ملغاة', expired: 'انتهى الاحتفاظ',
      fulfilled: 'تم التسليم', completed: 'مكتملة', delivered: 'تم التسليم'
    }[status] || status || 'غير معروفة';
  }
  function fieldHTML(id, label, type, attrs) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" type="' + type + '" ' + (attrs || '') + '></div>';
  }
  function renderRealFacilityPanel() {
    if (DEMO) return;
    var box = $('realFacilityPanel');
    if (!state.auth.checked) {
      box.innerHTML = '<div class="panel"><p class="muted">جارٍ التحقق من جلسة المنشأة…</p></div>';
      return;
    }
    if (!state.auth.user) {
      var cityOptions = workCities().map(function (c) {
        return '<option value="' + esc(c.id) + '" data-name="' + esc(c.name) + '">' + esc(c.name) + '</option>';
      }).join('');
      box.innerHTML =
        '<div class="auth-grid">' +
        '<form class="panel auth-form" id="registerForm" novalidate>' +
          '<h3>تسجيل منشأة جديدة + مسؤولها</h3>' +
          '<p class="muted small">بعد التسجيل تبقى المنشأة <strong>بانتظار اعتماد الإدارة</strong> ولا تظهر للعامة حتى تُعتمد. يمكنك إدخال مخزونك من الآن.</p>' +
          '<div class="form-grid">' +
            fieldHTML('regFacName', 'اسم المنشأة *', 'text', 'required autocomplete="organization" placeholder="مثال: مستشفى … العام"') +
            '<div class="field"><label for="regFacType">نوع المنشأة *</label><select id="regFacType">' +
              FACILITY_TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label for="regCity">المدينة *</label><select id="regCity">' + cityOptions +
              '<option value="__other">مدينة أخرى…</option></select></div>' +
            '<div class="field" id="regCityOtherWrap" hidden><label for="regCityOther">اسم المدينة *</label>' +
              '<input id="regCityOther" type="text" placeholder="اكتب اسم المدينة"></div>' +
            fieldHTML('regDistrict', 'الحي / المنطقة', 'text', 'placeholder="مثال: مدينة نصر"') +
            fieldHTML('regPhone', 'هاتف المنشأة *', 'tel', 'required inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx"') +
            fieldHTML('regAddress', 'العنوان', 'text', 'autocomplete="street-address" placeholder="الشارع وعلامة مميزة"') +
            fieldHTML('regLat', 'خط العرض (اختياري)', 'number', 'step="any" inputmode="decimal" placeholder="30.0444"') +
            fieldHTML('regLng', 'خط الطول (اختياري)', 'number', 'step="any" inputmode="decimal" placeholder="31.2357"') +
          '</div>' +
          '<div class="geo-row"><button type="button" class="btn btn--ghost btn--sm" data-fac-action="reg-geo">استخدم موقعي الحالي للمنشأة</button>' +
          '<span class="muted small">الإحداثيات تساعد في حساب المسافة وزمن الوصول للمرضى.</span></div>' +
          '<label class="check" style="margin-top:.8rem"><input type="checkbox" id="regOpen24"> تعمل 24 ساعة</label>' +
          '<h4 class="auth-subhead">بيانات المسؤول</h4>' +
          '<div class="form-grid">' +
            fieldHTML('regUserName', 'اسم المسؤول *', 'text', 'required autocomplete="name"') +
            fieldHTML('regEmail', 'البريد الإلكتروني *', 'email', 'required autocomplete="email" placeholder="name@example.com"') +
            fieldHTML('regPassword', 'كلمة المرور *', 'password', 'required autocomplete="new-password"') +
          '</div>' +
          '<p class="form-error" id="registerError" role="alert"></p>' +
          '<button type="submit" class="btn btn--danger btn--lg" style="width:100%">سجّل المنشأة</button>' +
        '</form>' +
        '<form class="panel auth-form" id="loginForm" novalidate>' +
          '<h3>تسجيل دخول مسؤول منشأة</h3>' +
          '<p class="muted small">لإدارة مخزون منشأتك وبلاغاتها وحجوزاتها الواردة.</p>' +
          fieldHTML('loginEmail', 'البريد الإلكتروني', 'email', 'required autocomplete="email"') +
          fieldHTML('loginPassword', 'كلمة المرور', 'password', 'required autocomplete="current-password"') +
          '<p class="form-error" id="loginError" role="alert"></p>' +
          '<button type="submit" class="btn btn--primary btn--lg" style="width:100%">تسجيل الدخول</button>' +
        '</form></div>';
      return;
    }
    var user = state.auth.user, fac = state.auth.facility || {};
    var pending = fac.status !== 'approved';
    var invByCase = {};
    state.inventory.forEach(function (it) { invByCase[it.caseId] = it; });
    var invRows = CASES.map(function (c) {
      var it = invByCase[c.id];
      var confirmed = it
        ? 'آخر تأكيد ' + (it.confirmedMins != null ? L.formatRelative(it.confirmedMins)
            : it.confirmedAt ? new Date(it.confirmedAt).toLocaleString('ar-EG') : 'غير معروف')
        : 'لا مخزون مسجل بعد — أدخل الجرعات واحفظ';
      return '<div class="panel-item inv-item"><div><h4>' + esc(c.item) + '</h4>' +
        '<div class="pi-meta">' + esc(c.name) + ' · ' + esc(confirmed) + '</div></div>' +
        '<div class="inv-fields">' +
          '<div class="field"><label for="inv-doses-' + esc(c.id) + '">جرعات</label>' +
            '<input id="inv-doses-' + esc(c.id) + '" type="number" min="0" step="1" inputmode="numeric" value="' +
            (it ? esc(it.doses) : '') + '" placeholder="0"></div>' +
          '<div class="field"><label for="inv-batch-' + esc(c.id) + '">التشغيلة</label>' +
            '<input id="inv-batch-' + esc(c.id) + '" type="text" value="' + (it ? esc(it.batch || '') : '') + '" placeholder="مثال: SN-2401"></div>' +
          '<div class="field"><label for="inv-expiry-' + esc(c.id) + '">تاريخ الصلاحية</label>' +
            '<input id="inv-expiry-' + esc(c.id) + '" type="date" value="' +
            (it && it.expiryDate ? esc(String(it.expiryDate).slice(0, 10)) : '') + '"></div>' +
        '</div>' +
        '<div class="panel-item__actions">' +
          '<button type="button" class="btn btn--primary btn--sm" data-fac-action="save-inv" data-case="' + esc(c.id) + '">حفظ وتأكيد الآن</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-fac-action="confirm-inv" data-case="' + esc(c.id) + '"' +
            (it ? '' : ' disabled title="احفظ المخزون أولًا"') + '>تأكيد الآن</button>' +
        '</div></div>';
    }).join('');
    var bookingRows = state.facilityBookings.length ? state.facilityBookings.map(function (b) {
      var held = b.status === 'held' || b.status === 'active';
      return '<div class="drawer-item page-item"><span class="ref-code">' + esc(b.ref) + '</span>' +
        '<strong>' + esc(caseById(b.caseId).item) + (b.patientName ? ' — ' + esc(b.patientName) : '') + '</strong>' +
        '<span class="muted">' + esc(bookingStatusText(b.status)) +
        (b.phone ? ' · ' + esc(b.phone) : '') +
        (b.expiresAt ? ' · الاحتفاظ حتى ' + new Date(b.expiresAt).toLocaleString('ar-EG') : '') + '</span>' +
        (held ? '<div class="fac-actions"><button type="button" class="btn btn--primary btn--sm" ' +
          'data-fac-action="fulfill" data-ref="' + esc(b.ref) + '">تسليم / إتمام الحجز</button></div>' : '') +
        '</div>';
    }).join('') : '<p class="alerts-empty">لا حجوزات واردة بعد.</p>';

    box.innerHTML =
      '<div class="panel facility-account">' +
        '<div class="facility-panel__top"><div><h3 style="margin-bottom:.3rem">' + esc(fac.name || 'منشأتك') + '</h3>' +
        '<p class="muted" style="margin:0">' + esc(user.name || '') + (user.email ? ' · ' + esc(user.email) : '') + '</p></div>' +
        '<div class="facility-panel__meta"><span class="status-pill ' + (pending ? 'pending' : 'approved') + '">' +
          (pending ? 'بانتظار اعتماد الإدارة' : 'معتمدة — ظاهرة للعامة ✓') + '</span><br>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-fac-action="logout" style="margin-top:.6rem">تسجيل الخروج</button></div></div>' +
        (pending
          ? '<p class="case-hint" style="margin:0 0 1rem">منشأتك مسجلة لكنها <strong>بانتظار اعتماد الإدارة</strong> ولا تظهر للعامة في النتائج أو الخريطة بعد. أدخل مخزونك الآن ليكون جاهزًا فور الاعتماد.</p>'
          : '<p class="muted" style="margin:0 0 1rem">منشأتك معتمدة وظاهرة للعامة. كل حفظ أو «تأكيد الآن» يحدّث وقت آخر تأكيد الذي يراه المرضى.</p>') +
        (state.facilityDataError ? '<p class="form-error">' + esc(state.facilityDataError) + '</p>' : '') +
      '</div>' +
      '<div class="panel" style="margin-top:1.2rem"><h3>محرر المخزون — الحالات الست</h3>' +
        '<div class="panel-items">' + invRows + '</div>' +
        '<p class="muted small">«حفظ وتأكيد الآن» يرسل الجرعات والتشغيلة وتاريخ الصلاحية ويؤكد المخزون الآن. «تأكيد الآن» وحدها تجدّد وقت التأكيد دون تغيير الكمية.</p></div>' +
      '<div class="auth-grid" style="margin-top:1.2rem">' +
        '<form class="panel auth-form" id="reportForm" novalidate><h3>بلاغ نقص / صلاحية</h3>' +
          '<div class="field"><label for="reportCase">الحالة</label><select id="reportCase">' +
            CASES.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' — ' + esc(c.item) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="field"><label for="reportKind">نوع البلاغ</label><select id="reportKind">' +
            '<option value="shortage">نقص مخزون</option><option value="expiry">قرب انتهاء الصلاحية</option></select></div>' +
          '<div class="field"><label for="reportNote">ملاحظة (اختياري)</label>' +
            '<input id="reportNote" type="text" placeholder="مثال: باقي جرعتين فقط"></div>' +
          '<p class="form-error" id="reportError" role="alert"></p>' +
          '<button type="submit" class="btn btn--danger" style="width:100%">إرسال البلاغ</button></form>' +
        '<div class="panel"><h3>الحجوزات الواردة <span class="count-pill">' + state.facilityBookings.length + '</span></h3>' +
          '<div id="facilityBookingsList">' + bookingRows + '</div>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-fac-action="refresh-facility">تحديث القائمة</button></div>' +
      '</div>';
  }
  function loadFacilityData() {
    if (DEMO || !state.auth.user) return Promise.resolve();
    return Promise.all([
      api('/api/facility/inventory'),
      api('/api/facility/bookings')
    ]).then(function (res) {
      if (res[0].facility) state.auth.facility = res[0].facility;
      state.inventory = res[0].inventory || [];
      state.facilityBookings = res[1].bookings || [];
      state.facilityDataError = null;
    }).catch(function (err) {
      state.facilityDataError = 'تعذّر تحميل بيانات المنشأة: ' + apiErrorText(err);
    }).then(renderRealFacilityPanel);
  }
  function checkAuth() {
    if (DEMO) return Promise.resolve();
    return api('/api/auth/me').then(function (data) {
      state.auth = { checked: true, user: data.user || null, facility: data.facility || null };
    }).catch(function (err) {
      state.auth = { checked: true, user: null, facility: null };
      if (err.status && err.status !== 401) { /* خادم غير متاح — نموذج الدخول يظهر وخطأه عند المحاولة */ }
    }).then(function () {
      renderRealFacilityPanel();
      if (state.auth.user) return loadFacilityData();
    });
  }
  function setBusy(btn, busy) { if (btn) btn.disabled = !!busy; }

  $('realFacilityPanel').addEventListener('change', function (e) {
    if (e.target.id === 'regCity') $('regCityOtherWrap').hidden = e.target.value !== '__other';
  });
  $('realFacilityPanel').addEventListener('submit', function (e) {
    e.preventDefault();
    var form = e.target;
    var btn = form.querySelector('[type="submit"]');
    if (form.id === 'loginForm') {
      setBusy(btn, true);
      api('/api/auth/login', { method: 'POST', body: {
        email: $('loginEmail').value.trim(), password: $('loginPassword').value
      } }).then(function (data) {
        state.auth = { checked: true, user: data.user, facility: data.facility };
        toast('أهلًا بك — تم تسجيل الدخول إلى لوحة ' + ((data.facility || {}).name || 'منشأتك'));
        renderRealFacilityPanel();
        return loadFacilityData();
      }).catch(function (err) {
        $('loginError').textContent = apiErrorText(err, 'بيانات الدخول غير صحيحة.');
      }).then(function () { setBusy(btn, false); });
    } else if (form.id === 'registerForm') {
      var citySel = $('regCity');
      var other = citySel.value === '__other';
      var cityNameVal = other ? $('regCityOther').value.trim()
        : (citySel.options[citySel.selectedIndex] || {}).getAttribute('data-name') || citySel.value;
      var payload = {
        facility: {
          name: $('regFacName').value.trim(), type: $('regFacType').value,
          city: other ? cityNameVal : citySel.value, cityName: cityNameVal,
          district: $('regDistrict').value.trim(), phone: $('regPhone').value.trim(),
          address: $('regAddress').value.trim(),
          lat: $('regLat').value === '' ? null : Number($('regLat').value),
          lng: $('regLng').value === '' ? null : Number($('regLng').value),
          open24: $('regOpen24').checked
        },
        user: {
          name: $('regUserName').value.trim(), email: $('regEmail').value.trim(),
          password: $('regPassword').value
        }
      };
      if (!payload.facility.name || !payload.facility.cityName || !payload.facility.phone ||
          !payload.user.name || !payload.user.email || !payload.user.password) {
        $('registerError').textContent = 'املأ الحقول المطلوبة (*) — اسم المنشأة والمدينة وهاتفها وبيانات المسؤول.';
        return;
      }
      setBusy(btn, true);
      api('/api/auth/register', { method: 'POST', body: payload }).then(function (data) {
        state.auth = { checked: true, user: data.user, facility: data.facility };
        toast(data.facility && data.facility.status === 'approved'
          ? 'تم تسجيل المنشأة واعتمادها — ظاهرة للعامة الآن'
          : 'تم تسجيل المنشأة — بانتظار اعتماد الإدارة قبل الظهور للعامة', 'warn');
        notify('سجّلت منشأة «' + payload.facility.name + '» في ترياق' +
          (data.facility && data.facility.status === 'approved' ? ' وهي معتمدة.' : ' وهي بانتظار اعتماد الإدارة.'), 'info');
        renderRealFacilityPanel();
        return loadFacilityData();
      }).catch(function (err) {
        $('registerError').textContent = apiErrorText(err, 'تعذّر تسجيل المنشأة — راجع البيانات وحاول مجددًا.');
      }).then(function () { setBusy(btn, false); });
    } else if (form.id === 'reportForm') {
      setBusy(btn, true);
      api('/api/facility/reports', { method: 'POST', body: {
        caseId: $('reportCase').value, kind: $('reportKind').value, note: $('reportNote').value.trim()
      } }).then(function () {
        toast('تم إرسال البلاغ — سيظهر في تنبيهات الشبكة');
        $('reportNote').value = '';
        return loadReal({ silent: true });
      }).catch(function (err) {
        $('reportError').textContent = apiErrorText(err, 'تعذّر إرسال البلاغ.');
      }).then(function () { setBusy(btn, false); });
    }
  });
  $('realFacilityPanel').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-fac-action]');
    if (!btn || btn.disabled) return;
    var action = btn.getAttribute('data-fac-action'), caseId = btn.getAttribute('data-case');
    if (action === 'reg-geo') {
      if (!navigator.geolocation) { toast('المتصفح لا يدعم تحديد الموقع', 'warn'); return; }
      navigator.geolocation.getCurrentPosition(function (pos) {
        $('regLat').value = pos.coords.latitude.toFixed(6);
        $('regLng').value = pos.coords.longitude.toFixed(6);
        toast('تم ملء إحداثيات موقعك الحالي');
      }, function () { toast('تعذّر تحديد الموقع — أدخل الإحداثيات يدويًا أو اتركها فارغة', 'warn'); },
      { timeout: 10000 });
    } else if (action === 'logout') {
      setBusy(btn, true);
      api('/api/auth/logout', { method: 'POST' }).catch(function () { /* نخرج محليًا على أي حال */ })
        .then(function () {
          state.auth = { checked: true, user: null, facility: null };
          state.inventory = []; state.facilityBookings = [];
          renderRealFacilityPanel();
          toast('تم تسجيل الخروج من لوحة المنشأة');
        });
    } else if (action === 'save-inv') {
      var doses = Number($('inv-doses-' + caseId).value);
      if ($('inv-doses-' + caseId).value === '' || isNaN(doses) || doses < 0) {
        toast('أدخل عدد جرعات صحيحًا (صفر أو أكثر) لـ' + caseById(caseId).item, 'error');
        return;
      }
      setBusy(btn, true);
      api('/api/facility/inventory/' + encodeURIComponent(caseId), { method: 'PUT', body: {
        doses: Math.floor(doses),
        batch: $('inv-batch-' + caseId).value.trim(),
        expiryDate: $('inv-expiry-' + caseId).value || null
      } }).then(function (data) {
        toast('تم حفظ وتأكيد مخزون ' + caseById(caseId).item + ' الآن');
        if (data && data.item) {
          var found = false;
          state.inventory = state.inventory.map(function (it) {
            if (it.caseId === caseId) { found = true; return data.item; } return it;
          });
          if (!found) state.inventory.push(data.item);
        }
        renderRealFacilityPanel();
        return loadReal({ silent: true });
      }).catch(function (err) {
        toast(apiErrorText(err, 'تعذّر حفظ المخزون.'), 'error');
      }).then(function () { setBusy(btn, false); });
    } else if (action === 'confirm-inv') {
      setBusy(btn, true);
      api('/api/facility/inventory/' + encodeURIComponent(caseId) + '/confirm', { method: 'POST' })
        .then(function (data) {
          toast('تم تأكيد مخزون ' + caseById(caseId).item + ' الآن — حدّثنا وقت آخر تأكيد');
          if (data && data.item) {
            state.inventory = state.inventory.map(function (it) {
              return it.caseId === caseId ? data.item : it;
            });
          }
          renderRealFacilityPanel();
          return loadReal({ silent: true });
        }).catch(function (err) {
          toast(apiErrorText(err, 'تعذّر تأكيد المخزون.'), 'error');
        }).then(function () { setBusy(btn, false); });
    } else if (action === 'fulfill') {
      var ref = btn.getAttribute('data-ref');
      setBusy(btn, true);
      api('/api/facility/bookings/' + encodeURIComponent(ref) + '/fulfill', { method: 'POST' })
        .then(function (data) {
          toast('تم تسليم/إتمام الحجز ' + ref);
          if (data && data.booking) {
            state.facilityBookings = state.facilityBookings.map(function (b) {
              return b.ref === ref ? Object.assign({}, b, data.booking) : b;
            });
            renderRealFacilityPanel();
          } else return loadFacilityData();
          return loadReal({ silent: true });
        }).catch(function (err) {
          toast(apiErrorText(err, 'تعذّر إتمام الحجز.'), 'error');
        }).then(function () { setBusy(btn, false); });
    } else if (action === 'refresh-facility') {
      setBusy(btn, true);
      loadFacilityData().then(function () { setBusy(btn, false); });
    }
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
    var citiesCovered = {};
    facilities.forEach(function (f) { if (f.city) citiesCovered[f.city] = true; });
    var coveredCount = Object.keys(citiesCovered).length;
    if (!DEMO && state.loading && !state.loadedOnce) {
      $('heroStats').innerHTML = '<li><b>—</b><span>جارٍ تحميل البيانات الحقيقية…</span></li>';
      $('radarChipA').textContent = '—';
      $('radarChipB').textContent = '—';
    } else {
      $('heroStats').innerHTML =
        '<li><b data-count="' + s.facilities + '">0</b><span>' +
          (DEMO ? 'منشأة في شبكة العرض' : 'منشأة معتمدة في الشبكة') + '</span></li>' +
        '<li><b data-count="' + (DEMO ? s.cities : coveredCount) + '">0</b><span>مدن بها منشآت معتمدة</span></li>' +
        '<li><b data-count="' + s.totalDoses + '">0</b><span>جرعة مؤكدة إجمالًا</span></li>' +
        '<li><b data-count="' + s.freshPct + '" data-suffix="%">0</b><span>بيانات حديثة التأكيد</span></li>';
      Array.prototype.forEach.call($('heroStats').querySelectorAll('[data-count]'), function (el) {
        animateCount(el, Number(el.getAttribute('data-count')), el.getAttribute('data-suffix') || '');
      });
      $('radarChipA').textContent = s.totalDoses;
      $('radarChipB').textContent = s.totalItems ? s.freshPct + '%' : '—';
    }

    $('statsCards').innerHTML =
      '<div class="stat-card"><b>' + s.facilities + '</b><span>' +
        (DEMO ? 'منشأة في الشبكة' : 'منشأة معتمدة في الشبكة') + '</span></div>' +
      '<div class="stat-card"><b>' + s.totalDoses + '</b><span>جرعة إجمالية مؤكدة</span></div>' +
      '<div class="stat-card' + (s.totalItems && s.freshPct < 50 ? ' warn' : '') + '"><b>' +
        (s.totalItems ? s.freshPct + '%' : '—') + '</b><span>بيانات حديثة التأكيد (≤ ساعة)</span></div>' +
      '<div class="stat-card warn"><b>' + s.weakCities.length + '</b><span>مدن ضعيفة التغطية تحتاج ضم منشآت</span></div>';

    if (!DEMO && !facilities.length) {
      var emptyMsg = state.loading && !state.loadedOnce
        ? 'جارٍ تحميل البيانات الحقيقية…'
        : 'لا توجد منشآت حقيقية مسجلة ومعتمدة بعد — لا أرقام وهمية هنا. <a href="#/facility">سجّل منشأتك</a>';
      $('caseChart').innerHTML = '<p class="alerts-empty">' + emptyMsg + '</p>';
      $('cityChart').innerHTML = '<p class="alerts-empty">' + emptyMsg + '</p>';
      $('shortageBoard').innerHTML = '<p class="alerts-empty">' + emptyMsg + '</p>';
      return;
    }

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
    var f = facById(facId);
    if (!f) return;
    var item = f.stock[state.caseId], c = caseById(state.caseId);
    if (!item || item.doses <= 0) { toast('نفد المخزون في هذه المنشأة — اختر البديل التالي', 'error'); return; }
    pendingReserve = { facId: facId, caseId: state.caseId };
    openModal(
      '<h3>' + (DEMO ? 'حجز جرعة تجريبي' : 'حجز جرعة حقيقي') + '</h3>' +
      '<p class="muted" style="margin:0">' + (DEMO
        ? 'حجز عرضي برقم مرجعي وعدّاد احتفاظ 30 دقيقة. لا يغني عن الاتصال بالمنشأة أو الإسعاف 123 في طارئ حقيقي.'
        : 'سنحجز لك جرعة عند المنشأة برقم مرجعي وعدّاد احتفاظ. رقم موبايلك المصري مطلوب لمتابعة الحجز وإلغائه. الحجز لا يغني عن الاتصال بالمنشأة أو الإسعاف 123 في طارئ.') + '</p>' +
      '<div class="reserve-summary"><span><b>' + esc(c.item) + '</b> — ' + esc(f.name) + '</span>' +
      '<span>المخزون المؤكد: ' + item.doses + ' جرعة · ' + confirmedText(item) + '</span>' +
      '<span>' + etaText(f) + ' (' + distText(f) + ')' +
      (f.district ? ' · ' + esc(f.district) : '') + '، ' + esc(f.cityName || cityName(f.city)) + '</span></div>' +
      '<div class="field"><label for="resName">اسم المريض' + (DEMO ? ' (اختياري)' : ' *') + '</label>' +
        '<input id="resName" type="text" placeholder="مثال: أحمد محمد" autocomplete="name"></div>' +
      '<div class="field"><label for="resPhone">رقم الموبايل المصري' + (DEMO ? ' (اختياري — للتنبيه)' : ' * — للإلغاء والمتابعة') + '</label>' +
        '<input id="resPhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel"></div>' +
      '<p class="form-error" id="resError" role="alert"></p>' +
      '<button type="button" class="btn btn--danger btn--lg" id="confirmReserveBtn" style="width:100%">أكّد حجز الجرعة الآن</button>');
    $('confirmReserveBtn').addEventListener('click', confirmReserve);
  }
  function validEgyptPhoneRequired(phone) {
    return /^01[0125]\d{8}$/.test(String(phone || '').replace(/[\s-]/g, ''));
  }
  function bookingSuccessModal(b, f, c) {
    openModal(
      '<div class="center"><div class="success-mark">✓</div><h3>تم حجز الجرعة' + (DEMO ? ' (تجريبي)' : '') + '</h3>' +
      '<p class="muted">اعرض الرقم المرجعي عند الوصول، واتصل بالمنشأة الآن لتأكيد الاستعداد.</p>' +
      '<p class="ref-code">' + esc(b.ref) + '</p>' +
      '<p>الاحتفاظ المتبقي: <span class="countdown" ' +
        (DEMO ? 'data-countdown="' + esc(b.id) + '"' : 'data-countdown-real="' + esc(b.ref) + '"') +
        '>--:--</span>' +
        (b.expiresAt ? '<br><span class="muted small">حتى ' + new Date(b.expiresAt).toLocaleString('ar-EG') + '</span>' : '') +
      '</p></div>' +
      '<div class="reserve-summary"><span><b>' + esc(c.item) + '</b> — ' + esc(b.facilityName || (f && f.name) || '') + '</span>' +
      (f ? '<span>' + (f.district ? esc(f.district) + '، ' : '') + esc(f.cityName || cityName(f.city)) +
        ' · ' + etaText(f) + '</span>' : '') + '</div>' +
      '<div class="fac-actions" style="margin-top:1.1rem">' +
      (f && f.phone ? '<a class="btn btn--ghost" href="tel:' + esc(f.phone) + '">اتصال بالمنشأة</a>' : '') +
      '<button type="button" class="btn btn--primary" id="viewReservationsBtn">حجوزاتي</button></div>');
    $('viewReservationsBtn').addEventListener('click', function () { closeModal(); location.hash = '#/bookings'; });
    tickCountdowns();
  }
  function confirmReserve() {
    if (!pendingReserve) return;
    var phone = $('resPhone').value.trim(), name = $('resName').value.trim();
    var f = facById(pendingReserve.facId), c = caseById(pendingReserve.caseId);
    if (DEMO) {
      if (!L.validateEgyptPhone(phone)) {
        $('resError').textContent = 'رقم الموبايل غير صحيح — اكتب رقمًا مصريًا من 11 رقمًا يبدأ بـ 01، أو اتركه فارغًا.';
        return;
      }
      var item = f.stock[pendingReserve.caseId];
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
      notify('تم حجز جرعة ' + c.item + ' في ' + f.name + ' برقم مرجعي ' + reservation.ref + ' — الاحتفاظ 30 دقيقة. (عرض تجريبي)', 'info');
      bookingSuccessModal(reservation, f, c);
      refreshAll();
      return;
    }
    /* حجز حقيقي عبر API */
    if (!name) { $('resError').textContent = 'اكتب اسم المريض ليُحتجَز الحجز باسمه.'; return; }
    if (!validEgyptPhoneRequired(phone)) {
      $('resError').textContent = 'رقم موبايل مصري صحيح مطلوب (11 رقمًا يبدأ بـ 01) — به تتابع حجزك وتلغيه.';
      return;
    }
    var btn = $('confirmReserveBtn');
    btn.disabled = true;
    btn.textContent = 'جارٍ تأكيد الحجز مع المنشأة…';
    api('/api/bookings', { method: 'POST', body: {
      facilityId: pendingReserve.facId, caseId: pendingReserve.caseId, name: name, phone: phone
    } }).then(function (data) {
      var b = data.booking || {};
      var saved = {
        ref: b.ref, phone: b.phone || phone, facilityId: b.facilityId || pendingReserve.facId,
        facilityName: b.facilityName || (f && f.name) || '', caseId: b.caseId || pendingReserve.caseId,
        status: b.status || 'held', expiresAt: b.expiresAt || null, createdAt: b.createdAt || null, name: name
      };
      store.realBookings = store.realBookings.filter(function (x) { return x.ref !== saved.ref; });
      store.realBookings.unshift(saved);
      persist();
      notify('تم حجز جرعة ' + c.item + ' في ' + saved.facilityName + ' برقم مرجعي ' + saved.ref +
        (saved.expiresAt ? ' — الاحتفاظ حتى ' + new Date(saved.expiresAt).toLocaleString('ar-EG') : '') + '.', 'info');
      bookingSuccessModal(saved, f, c);
      refreshAll();
      loadReal({ silent: true });
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = 'أكّد حجز الجرعة الآن';
      $('resError').textContent = apiErrorText(err, 'تعذّر إتمام الحجز — حاول مجددًا أو اتصل بالمنشأة.');
      if (err.status === 409) loadReal({ silent: true });
    });
  }
  function cancelReservation(id, expired) {
    var r = store.reservations.filter(function (x) { return x.id === id; })[0];
    if (!r || r.status !== 'active') return;
    r.status = expired ? 'expired' : 'cancelled';
    var f = facById(r.facId);
    if (f && f.stock[r.caseId]) { f.stock[r.caseId].doses += 1; saveOverride(f.id, r.caseId); }
    persist();
    notify(expired
      ? 'انتهى احتفاظ الحجز التجريبي ' + r.ref + ' وعادت الجرعة للمخزون المعروض.'
      : 'تم إلغاء الحجز التجريبي ' + r.ref + ' وعادت الجرعة للمخزون المعروض.', expired ? 'warn' : 'info');
    refreshAll();
    if (!$('drawer').hidden) openDrawer('reservations');
  }
  function cancelRealBooking(ref) {
    var b = store.realBookings.filter(function (x) { return x.ref === ref; })[0];
    if (!b) return;
    api('/api/bookings/' + encodeURIComponent(ref) + '/cancel', { method: 'POST', body: { phone: b.phone } })
      .then(function (data) {
        b.status = (data.booking && data.booking.status) || 'cancelled';
        persist();
        toast('تم إلغاء الحجز ' + ref);
        notify('أُلغي حجزك ' + ref + ' في ' + (b.facilityName || 'المنشأة') + '.', 'info');
        refreshAll();
        if (!$('drawer').hidden) openDrawer('reservations');
        loadReal({ silent: true });
      }).catch(function (err) {
        toast(apiErrorText(err, 'تعذّر إلغاء الحجز — حاول مجددًا أو اتصل بالمنشأة.'), 'error');
      });
  }
  function refreshRealBookingStatuses() {
    if (DEMO || !store.realBookings.length) return Promise.resolve();
    return Promise.all(store.realBookings.map(function (b) {
      if (!b.ref || !b.phone) return Promise.resolve();
      return api('/api/bookings/' + encodeURIComponent(b.ref) + '?phone=' + encodeURIComponent(b.phone))
        .then(function (data) {
          if (data && data.booking) {
            b.status = data.booking.status || b.status;
            if (data.booking.expiresAt) b.expiresAt = data.booking.expiresAt;
            if (data.booking.facilityName) b.facilityName = data.booking.facilityName;
          }
        }).catch(function () { /* نبقي آخر حالة معروفة */ });
    })).then(function () { persist(); renderBookingsPage(); tickCountdowns(); });
  }

  /* ---------- قوائم الحجوزات والمحفوظة ---------- */
  function bookingsHTML() {
    if (DEMO) {
      return store.reservations.length ? store.reservations.map(function (r) {
        var f = facById(r.facId), c = caseById(r.caseId);
        var statusText = r.status === 'active' ? 'نشط — الجرعة محتجزة لك (تجريبي)'
          : r.status === 'expired' ? 'منتهي الاحتفاظ' : 'ملغي';
        return '<div class="drawer-item page-item"><span class="ref-code">' + esc(r.ref) + '</span>' +
          '<strong>' + esc(c.item) + ' — ' + esc(f ? f.name : '') + '</strong>' +
          '<span class="muted">' + statusText + (r.name ? ' · باسم ' + esc(r.name) : '') +
          (f ? ' · ' + esc(cityName(f.city) + (f.district ? '، ' + f.district : '')) : '') + '</span>' +
          (r.status === 'active' ? '<br>الاحتفاظ المتبقي: <span class="countdown" data-countdown="' + esc(r.id) + '">--:--</span>' +
            '<div class="fac-actions">' + (f && f.phone ? '<a class="btn btn--ghost btn--sm" href="tel:' + esc(f.phone) + '">اتصال بالمنشأة</a>' : '') +
            '<button type="button" class="btn btn--ghost btn--sm" data-action="cancel-res" data-id="' + esc(r.id) + '">إلغاء الحجز</button></div>' : '') + '</div>';
      }).join('') : '<p class="alerts-empty">لا حجوزات تجريبية بعد — <a href="#/results">احجز جرعة من النتائج</a>.</p>';
    }
    var lookup = '<form id="bookingLookupForm" class="booking-lookup">' +
      '<p class="muted small" style="margin:0 0 .6rem">حجوزاتك محفوظة على هذا الجهاز (الرقم المرجعي + رقم الموبايل). ' +
      'حجزت من جهاز آخر؟ استعده برقمه:</p><div class="form-grid">' +
      '<div class="field"><label for="lookupRef">الرقم المرجعي</label><input id="lookupRef" type="text" placeholder="TRQ-…"></div>' +
      '<div class="field"><label for="lookupPhone">رقم الموبايل</label><input id="lookupPhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></div></div>' +
      '<p class="form-error" id="lookupError" role="alert"></p>' +
      '<button type="submit" class="btn btn--ghost btn--sm">استعادة الحجز</button></form>';
    if (!store.realBookings.length)
      return lookup + '<p class="alerts-empty">لا حجوزات بعد — <a href="#/results">احجز جرعة من النتائج</a>' +
        (!facilities.length && state.loadedOnce ? ' (لا منشآت معتمدة بعد، فالحجز غير متاح حتى تسجل منشأة وتُعتمد)' : '') + '.</p>';
    return lookup + store.realBookings.map(function (b) {
      var f = facById(b.facilityId), c = caseById(b.caseId);
      var held = b.status === 'held' || b.status === 'active';
      return '<div class="drawer-item page-item"><span class="ref-code">' + esc(b.ref) + '</span>' +
        '<strong>' + esc(c.item) + ' — ' + esc(b.facilityName || (f ? f.name : '')) + '</strong>' +
        '<span class="muted">' + esc(bookingStatusText(b.status)) +
        (b.name ? ' · باسم ' + esc(b.name) : '') + ' · ' + esc(b.phone || '') +
        (b.expiresAt ? ' · الاحتفاظ حتى ' + new Date(b.expiresAt).toLocaleString('ar-EG') : '') + '</span>' +
        (held ? '<br>الاحتفاظ المتبقي: <span class="countdown" data-countdown-real="' + esc(b.ref) + '">--:--</span>' +
          '<div class="fac-actions">' + (f && f.phone ? '<a class="btn btn--ghost btn--sm" href="tel:' + esc(f.phone) + '">اتصال بالمنشأة</a>' : '') +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="cancel-real" data-id="' + esc(b.ref) + '">إلغاء الحجز</button></div>' : '') + '</div>';
    }).join('');
  }
  function renderBookingsPage() {
    var list = $('bookingsList'); if (!list) return;
    var count = DEMO ? store.reservations.length : store.realBookings.length;
    $('bookingsCount').textContent = count;
    /* لا نعيد بناء نموذج الاستعادة أثناء الكتابة فيه */
    if (!DEMO && list.contains(document.activeElement) &&
        /lookupRef|lookupPhone/.test(document.activeElement.id || '')) return;
    list.innerHTML = bookingsHTML();
    tickCountdowns();
  }
  function savedHTML() {
    var list = savedList();
    return list.length ? list.map(function (id) {
      var f = facById(id);
      if (!f) return '<div class="drawer-item page-item"><strong>منشأة محفوظة لم تعد ظاهرة</strong>' +
        '<span class="muted">ربما أُلغي اعتمادها أو حُذفت من الشبكة.</span>' +
        '<div class="fac-actions"><button type="button" class="btn btn--ghost btn--sm" data-action="unsave" data-id="' + esc(id) + '">إزالة</button></div></div>';
      var item = f.stock[state.caseId];
      return '<div class="drawer-item page-item"><strong>' + esc(f.name) + '</strong>' +
        '<span class="muted">' + esc(f.cityName || cityName(f.city)) + (f.district ? '، ' + esc(f.district) : '') +
        ' · ' + etaText(f) + '</span><br>' +
        '<span class="muted">' + esc(caseById(state.caseId).item) + ': ' +
        (item ? item.doses + ' جرعة — ' + confirmedText(item) : 'غير مدرجة لهذه الحالة') + '</span>' +
        '<div class="fac-actions">' + (f.phone ? '<a class="btn btn--ghost btn--sm" href="tel:' + esc(f.phone) + '">اتصال</a>' : '') +
        '<a class="btn btn--ghost btn--sm" href="#/map?case=' + state.caseId + '&city=' + f.city + '">على الخريطة</a>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-action="unsave" data-id="' + esc(f.id) + '">إزالة</button></div></div>';
    }).join('') : '<p class="alerts-empty">لا منشآت محفوظة بعد — <a href="#/results">ابحث واحفظ منشأة</a>.</p>';
  }
  function renderSavedPage() {
    var list = $('savedList'); if (!list) return;
    $('savedCount').textContent = savedList().length;
    list.innerHTML = savedHTML();
  }
  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'bookingLookupForm') return;
    e.preventDefault();
    var ref = $('lookupRef').value.trim(), phone = $('lookupPhone').value.trim();
    if (!ref || !validEgyptPhoneRequired(phone)) {
      $('lookupError').textContent = 'اكتب الرقم المرجعي ورقم موبايل مصري صحيحًا (11 رقمًا يبدأ بـ 01).';
      return;
    }
    api('/api/bookings/' + encodeURIComponent(ref) + '?phone=' + encodeURIComponent(phone))
      .then(function (data) {
        var b = data.booking || {};
        var saved = {
          ref: b.ref || ref, phone: b.phone || phone, facilityId: b.facilityId || '',
          facilityName: b.facilityName || '', caseId: b.caseId || '', status: b.status || 'held',
          expiresAt: b.expiresAt || null, createdAt: b.createdAt || null
        };
        store.realBookings = store.realBookings.filter(function (x) { return x.ref !== saved.ref; });
        store.realBookings.unshift(saved);
        persist();
        toast('تمت استعادة الحجز ' + saved.ref + ' — ' + bookingStatusText(saved.status));
        renderBookingsPage();
      }).catch(function (err) {
        $('lookupError').textContent = apiErrorText(err, 'لم نجد حجزًا بهذا الرقم ورقم الموبايل.');
      });
  });

  /* ---------- الدرج ---------- */
  function openDrawer(kind) {
    var titles = { saved: 'المنشآت المحفوظة', notifications: 'إشعاراتي', reservations: 'حجوزاتي' };
    $('drawerTitle').textContent = titles[kind];
    var body = '';
    if (kind === 'saved') body = savedHTML();
    else if (kind === 'notifications') {
      body = store.notifications.length ? store.notifications.map(function (n) {
        return '<div class="drawer-item"><span>' + esc(n.text) + '</span><br><span class="muted">' +
          new Date(n.at).toLocaleString('ar-EG') + '</span></div>';
      }).join('') : '<p class="alerts-empty">لا إشعارات بعد.</p>';
      store.notifications.forEach(function (n) { n.read = true; });
      persist(); renderBadges();
    } else body = bookingsHTML();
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
    if (action === 'retry-load') { loadReal(); return; }
    if (action === 'save' || action === 'unsave') {
      var list = savedList(), idx = list.indexOf(id);
      if (idx > -1) { list.splice(idx, 1); toast('أُزيلت من المحفوظة'); }
      else {
        list.push(id);
        var sf = facById(id);
        toast('حُفظت ' + (sf ? sf.name : 'المنشأة') + ' في منشآتك');
        if (sf) notify('حفظت ' + sf.name + ' — راجع مخزونها وآخر تأكيد من صفحة المحفوظة.', 'info');
      }
      persist(); renderBadges(); renderResults(); renderSavedPage();
      if (!$('drawer').hidden) openDrawer('saved');
    } else if (action === 'reserve') openReserve(id);
    else if (action === 'watch') {
      var wf = facById(id);
      notify('سجّلنا اهتمامك بتوفر ' + caseById(state.caseId).item + ' في ' + (wf ? wf.name : '') +
        ' محليًا — راجع الصفحة أو اتصل بالمنشأة، فلا إشعارات دفع بعد.', 'warn');
      toast('سجّلنا اهتمامك محليًا — راجع مخزون المنشأة هنا أو اتصل بها', 'warn');
    } else if (action === 'cancel-res') cancelReservation(id, false);
    else if (action === 'cancel-real') cancelRealBooking(id);
    else if (action === 'share') {
      var f = facById(id), item = f.stock[state.caseId], c = caseById(state.caseId);
      var text = 'ترياق' + (DEMO ? ' (عرض تجريبي — بيانات وهمية)' : '') + ': ' + c.item + ' متوفر في ' + f.name + ' — ' +
        item.doses + ' جرعة، ' + confirmedText(item) + '، ' + etaText(f) + '، ' +
        (f.district ? f.district + '، ' : '') + (f.cityName || cityName(f.city)) +
        '. في طارئ حقيقي اتصل بالإسعاف 123.';
      if (navigator.share) navigator.share({ title: 'ترياق', text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('تم نسخ ملخص المنشأة — الصقه لأي حد من الأسرة'); });
      else toast(text);
    }
  });

  /* ---------- عدّادات ---------- */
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
    Array.prototype.forEach.call(document.querySelectorAll('[data-countdown-real]'), function (el) {
      var b = store.realBookings.filter(function (x) { return x.ref === el.getAttribute('data-countdown-real'); })[0];
      if (!b || !b.expiresAt) { el.textContent = '—'; return; }
      var left = Date.parse(b.expiresAt) - now;
      el.textContent = L.formatCountdown(left);
      el.classList.toggle('expired', left <= 0);
      if (left <= 0 && (b.status === 'held' || b.status === 'active') && !b._expiryChecked) {
        b._expiryChecked = true;
        refreshRealBookingStatuses();
      }
    });
  }
  setInterval(tickCountdowns, 1000);

  /* ---------- تحميل البيانات الحقيقية ---------- */
  function loadReal(opts) {
    if (DEMO) return Promise.resolve();
    opts = opts || {};
    state.loading = true;
    renderModeBar();
    var qs = state.userLatLng
      ? '?lat=' + encodeURIComponent(state.userLatLng.lat) + '&lng=' + encodeURIComponent(state.userLatLng.lng)
      : '';
    return Promise.all([
      api('/api/meta'),
      api('/api/facilities' + qs),
      api('/api/alerts')
    ]).then(function (res) {
      var meta = res[0] || {};
      state.meta = meta;
      if (Array.isArray(meta.cases) && meta.cases.length) {
        CASES = meta.cases.map(function (c) {
          var v = CASE_VISUAL[c.id] || {};
          return {
            id: c.id, name: c.name, item: c.item, hint: c.hint || '',
            color: v.color || '#12d6b5', icon: v.icon || DEFAULT_ICON
          };
        });
        if (!CASES.some(function (c) { return c.id === state.caseId; })) state.caseId = CASES[0].id;
      }
      if (Array.isArray(meta.cities)) {
        CITIES = meta.cities.map(function (c) { return { id: c.id, name: c.name, region: c.region || '' }; });
      }
      facilities = (res[1].facilities || []).map(normalizeFacility);
      state.serverAlerts = (res[2] && res[2].alerts) || [];
      if (!state.cityId) {
        var withFac = facilities[0];
        state.cityId = withFac ? withFac.city : (CITIES[0] ? CITIES[0].id : '');
      }
      state.loading = false;
      state.loadedOnce = true;
      state.loadError = null;
      renderCases(); renderCityOptions(); renderTypeFilter();
      /* لوحة المنشأة: حدّث قوائم المدن/الحالات فقط إن لم يسجل الدخول ولم يكتب شيئًا */
      if (!state.auth.user && state.auth.checked &&
          !$('realFacilityPanel').contains(document.activeElement)) renderRealFacilityPanel();
      refreshAll();
      return refreshRealBookingStatuses();
    }).catch(function (err) {
      state.loading = false;
      if (!state.loadedOnce) {
        state.loadError = apiErrorText(err);
        refreshAll();
      } else if (!opts.silent) {
        toast('تعذّر تحديث البيانات من الخادم — نعرض آخر بيانات محملة. ' + apiErrorText(err), 'warn');
      }
      renderModeBar();
    });
  }

  function refreshAll() {
    renderModeBar();
    renderResults(); renderMap(); renderAlerts(); renderPanel(); renderStats(); renderBadges();
    renderBookingsPage(); renderSavedPage(); tickCountdowns();
  }
  window.TIRYAQ_APP = {
    mode: DEMO ? 'demo' : 'real',
    setContext: function (caseId, cityId) {
      var changed = false;
      if (caseId && CASES.some(function (c) { return c.id === caseId; }) && state.caseId !== caseId) {
        state.caseId = caseId; changed = true;
      }
      if (cityId && state.cityId !== cityId) {
        state.cityId = cityId; renderCityOptions(); changed = true;
      }
      if (changed) { renderCases(); refreshAll(); }
    },
    getContext: function () { return { caseId: state.caseId, cityId: state.cityId }; },
    refreshAll: refreshAll,
    reload: loadReal
  };

  /* ---------- تحديث دوري ---------- */
  if (DEMO) {
    /* تقدم عمر التأكيدات كل دقيقة + محاكاة تحديثات حية — للعرض التجريبي فقط */
    setInterval(function () {
      facilities.forEach(function (f) {
        Object.keys(f.stock).forEach(function (k) { f.stock[k].confirmedMins += 1; });
      });
      renderResults(); renderMap(); renderAlerts();
    }, 60000);
    setInterval(function () {
      if (store.lowNet || document.hidden) return;
      var f = facilities[Math.floor(Math.random() * facilities.length)];
      var keys = Object.keys(f.stock);
      var caseId = keys[Math.floor(Math.random() * keys.length)];
      f.stock[caseId].confirmedMins = 0;
      saveOverride(f.id, caseId);
      if (f.city === state.cityId && caseId === state.caseId) {
        toast('تحديث حي (محاكاة عرض تجريبي): أكّدت ' + f.name + ' مخزون ' + caseById(caseId).item + ' الآن');
      }
      renderResults(); renderMap(); renderStats();
    }, 50000);
  } else {
    /* الوضع الحقيقي: لا محاكاة ولا زيادة عمر محلية — إعادة جلب كل 60 ثانية */
    setInterval(function () {
      if (document.hidden) return;
      loadReal({ silent: true });
      /* لا نمسح تعديلات مخزون لم تُحفظ بعد أثناء الكتابة في اللوحة */
      if (state.auth.user && !$('realFacilityPanel').contains(document.activeElement)) loadFacilityData();
    }, 60000);
  }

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

  /* ---------- بدء التشغيل ---------- */
  applyTheme(); applyLowNet(); updateOnline(); applyModeChrome();
  renderCases(); renderCityOptions(); renderTypeFilter(); renderUrgency();
  renderMyNotifications();
  if (DEMO) {
    renderDemoPanelOptions();
    refreshAll();
    store.reservations.slice().forEach(function (r) {
      if (r.status === 'active' && r.expiresAt <= Date.now()) cancelReservation(r.id, true);
    });
    window.TIRYAQ_APP.ready = Promise.resolve();
  } else {
    renderRealFacilityPanel();
    refreshAll(); /* حالة تحميل صريحة، بلا أي بيانات تجريبية */
    window.TIRYAQ_APP.ready = Promise.all([loadReal(), checkAuth()]);
  }
  initReveal();
  tickCountdowns();
})();
