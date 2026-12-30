/* ترياق — طبقة غامرة خفيفة: كانفس جسيمات/شبكة رادار يتفاعل مع الماوس واللمس والسكرول،
   إمالة 3D للبطاقات، توهج مؤشر، شريط تقدم سكرول، وانتقالات صفحات.
   خفيفة: جسيمات قليلة، إيقاف عند إخفاء التبويب، واحترام كامل لـ
   prefers-reduced-motion ووضع ضعف الشبكة والأجهزة الضعيفة. لا تعطل المحتوى أبدًا. */
(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var weak = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
             (navigator.deviceMemory && navigator.deviceMemory <= 2);
  function lowNet() { return document.body.classList.contains('low-net'); }
  function fxOff() { return reduced || lowNet(); }

  /* ---------- شريط تقدم السكرول + توهج المؤشر ---------- */
  var progress = document.createElement('div');
  progress.className = 'fx-progress'; progress.setAttribute('aria-hidden', 'true');
  document.body.appendChild(progress);
  var glow = document.createElement('div');
  glow.className = 'fx-glow'; glow.setAttribute('aria-hidden', 'true');
  document.body.appendChild(glow);

  var mx = innerWidth / 2, my = innerHeight / 2, gx = mx, gy = my, scrollYv = 0;
  addEventListener('pointermove', function (e) { mx = e.clientX; my = e.clientY; }, { passive: true });
  addEventListener('touchmove', function (e) {
    if (e.touches[0]) { mx = e.touches[0].clientX; my = e.touches[0].clientY; }
  }, { passive: true });
  addEventListener('scroll', function () {
    scrollYv = scrollY;
    var h = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')';
  }, { passive: true });

  /* ---------- كانفس الخلفية: شبكة رادار + جسيمات تنجذب للمؤشر ---------- */
  var canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas'; canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  var ctx = canvas.getContext('2d');
  var W = 0, H = 0, dots = [], raf = null, t = 0;

  function resize() {
    var dpr = Math.min(devicePixelRatio || 1, weak ? 1 : 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = weak ? 26 : Math.min(70, Math.round(W * H / 26000));
    dots = [];
    for (var i = 0; i < n; i++) dots.push({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      r: Math.random() * 1.8 + .7, hue: Math.random() < .18 ? '255,90,90' : '18,214,181'
    });
  }
  resize();
  var resizeTimer;
  addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 180); });

  function frame() {
    raf = requestAnimationFrame(frame);
    if (fxOff() || document.hidden) return;
    t += .008;
    ctx.clearRect(0, 0, W, H);
    /* هالة ضوئية تتبع المؤشر ببطء */
    gx += (mx - gx) * .06; gy += (my - gy) * .06;
    var halo = ctx.createRadialGradient(gx, gy, 0, gx, gy, 340);
    halo.addColorStop(0, 'rgba(18,214,181,.10)');
    halo.addColorStop(1, 'rgba(18,214,181,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
    /* موجة رادار تنبض من مركز الشاشة مع السكرول */
    var cx = W * .5, cy = H * .42 - (scrollYv % 300) * .15;
    for (var k = 0; k < 3; k++) {
      var rad = ((t * 90 + k * 160) % 480);
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 6.283);
      ctx.strokeStyle = 'rgba(18,214,181,' + Math.max(0, .07 - rad / 7000) + ')';
      ctx.lineWidth = 1; ctx.stroke();
    }
    /* جسيمات + وصلات قريبة + انجذاب خفيف للمؤشر */
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      var dx = mx - d.x, dy = my - d.y, dist = Math.hypot(dx, dy);
      if (dist < 180 && dist > 1) { d.vx += dx / dist * .012; d.vy += dy / dist * .012; }
      d.vx *= .985; d.vy *= .985;
      d.x += d.vx + Math.sin(t * 2 + i) * .08;
      d.y += d.vy + Math.cos(t * 1.7 + i) * .08 - (scrollYv % 2) * .002;
      if (d.x < -10) d.x = W + 10; if (d.x > W + 10) d.x = -10;
      if (d.y < -10) d.y = H + 10; if (d.y > H + 10) d.y = -10;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283);
      ctx.fillStyle = 'rgba(' + d.hue + ',.55)'; ctx.fill();
      for (var j = i + 1; j < dots.length; j++) {
        var o = dots[j], dd = Math.hypot(d.x - o.x, d.y - o.y);
        if (dd < 110) {
          ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(o.x, o.y);
          ctx.strokeStyle = 'rgba(18,214,181,' + (.10 * (1 - dd / 110)) + ')';
          ctx.stroke();
        }
      }
    }
    glow.style.transform = 'translate(' + (gx - 160) + 'px,' + (gy - 160) + 'px)';
  }
  if (!fxOff()) raf = requestAnimationFrame(frame);
  else { canvas.style.display = 'none'; glow.style.display = 'none'; }
  /* تفعيل/إيقاف مع وضع ضعف الشبكة */
  new MutationObserver(function () {
    var off = fxOff();
    canvas.style.display = off ? 'none' : '';
    glow.style.display = off ? 'none' : '';
    if (!off && !raf) raf = requestAnimationFrame(frame);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  /* ---------- إمالة 3D + لمعان يتبع المؤشر على البطاقات ---------- */
  var TILT = '.portal-card,.how-card,.case-card,.fac-card,.best-card,.stat-card';
  if (!reduced && matchMedia('(hover:hover)').matches) {
    document.addEventListener('pointermove', function (e) {
      var card = e.target.closest && e.target.closest(TILT);
      document.querySelectorAll('.fx-tilt').forEach(function (c) {
        if (c !== card) { c.classList.remove('fx-tilt'); c.style.transform = ''; }
      });
      if (!card || lowNet()) return;
      var r = card.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.classList.add('fx-tilt');
      card.style.transform = 'perspective(900px) rotateX(' + ((.5 - py) * 7).toFixed(2) +
        'deg) rotateY(' + ((px - .5) * 9).toFixed(2) + 'deg) translateY(-3px)';
      card.style.setProperty('--shine-x', (px * 100) + '%');
      card.style.setProperty('--shine-y', (py * 100) + '%');
    }, { passive: true });
  }

  /* ---------- انتقال صفحات ناعم + بارالاكس خفيف للهيرو ---------- */
  var lastPage = document.body.getAttribute('data-current-page');
  new MutationObserver(function () {
    var page = document.body.getAttribute('data-current-page');
    if (page && page !== lastPage) {
      lastPage = page;
      if (!fxOff()) {
        var el = document.querySelector('.page[data-page="' + page + '"]');
        if (el) { el.classList.remove('fx-page-in'); void el.offsetWidth; el.classList.add('fx-page-in'); }
      }
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['data-current-page'] });

  var radar = document.querySelector('.radar');
  if (radar && !reduced) {
    addEventListener('scroll', function () {
      if (lowNet()) return;
      radar.style.transform = 'translateY(' + Math.min(60, scrollY * .08) + 'px)';
    }, { passive: true });
  }
  window.TIRYAQ_FX = { off: fxOff, dots: function () { return dots.length; } };
})();
