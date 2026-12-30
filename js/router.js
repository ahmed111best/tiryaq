/* ترياق — راوتر صفحات: روابط عميقة #/results?case=snake&city=cairo
   وروابط ملفات منفصلة (results.html إلخ) تفتح صفحتها مباشرة. */
(function () {
  'use strict';
  var TITLES = {
    home: 'ترياق — رادار مخزون الطوارئ الحي',
    emergency: 'وضع الطوارئ — ترياق',
    results: 'النتائج والبدائل — ترياق',
    map: 'الخريطة الحية — ترياق',
    bookings: 'حجز جرعة / حجوزاتي — ترياق',
    rabies: 'خط جرعات السعار — ترياق',
    facility: 'لوحة المنشأة — ترياق',
    alerts: 'التنبيهات — ترياق',
    coverage: 'إحصاءات التغطية — ترياق',
    saved: 'المحفوظة — ترياق',
    how: 'كيف يعمل ترياق؟',
    faq: 'الأسئلة الشائعة — ترياق'
  };
  var LEGACY = {
    top: 'home', emergency: 'emergency', mapSection: 'map', alertsSection: 'alerts',
    facilityPanel: 'facility', statsSection: 'coverage', howSection: 'how', faqSection: 'faq'
  };

  function parse() {
    var hash = location.hash.replace(/^#/, '');
    if (!hash || hash === '/') {
      return { page: document.body.getAttribute('data-initial-page') || 'home', params: {} };
    }
    if (hash[0] !== '/') return { page: LEGACY[hash] || 'home', params: {} };
    var parts = hash.slice(1).split('?');
    var page = parts[0] || 'home';
    var params = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
    });
    return { page: TITLES[page] ? page : 'home', params: params };
  }

  function apply() {
    var route = parse();
    if (window.TIRYAQ_APP) window.TIRYAQ_APP.setContext(route.params.case, route.params.city);
    var found = false;
    document.querySelectorAll('.page[data-page]').forEach(function (el) {
      var active = el.getAttribute('data-page') === route.page;
      el.hidden = !active;
      if (active) found = true;
    });
    if (!found) {
      document.querySelector('.page[data-page="home"]').hidden = false;
      route.page = 'home';
    }
    document.title = TITLES[route.page];
    document.body.setAttribute('data-current-page', route.page);
    document.querySelectorAll('[data-route]').forEach(function (a) {
      var active = a.getAttribute('data-route') === route.page;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var mobile = document.getElementById('mobileNav');
    if (mobile) mobile.hidden = true;
    var burger = document.getElementById('burgerBtn');
    if (burger) burger.setAttribute('aria-expanded', 'false');
    document.querySelectorAll('.page[data-page="' + route.page + '"] .reveal').forEach(function (el) { el.classList.add('revealed'); });
    window.scrollTo(0, 0);
    var heading = document.querySelector('.page[data-page="' + route.page + '"] h1, .page[data-page="' + route.page + '"] h2');
    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
  }

  window.addEventListener('hashchange', apply);
  apply();
  window.TIRYAQ_ROUTER = { apply: apply, parse: parse, pages: Object.keys(TITLES) };
})();
