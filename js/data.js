/* ترياق — بيانات عرض تجريبية فقط، ليست بيانات مخزون حقيقية */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TIRYAQ_DATA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CASES = [
    {
      id: 'snake', name: 'لدغة ثعبان', item: 'مصل الثعبان متعدد التكافؤ',
      hint: 'ثبّت الطرف المصاب وقلّل الحركة، وتوجّه فورًا لأقرب منشأة مؤكدة المخزون.',
      color: '#12d6b5',
      icon: '<path d="M3 17c3.5-7 7-7 10.5-3.5S20 17 21 12"/><circle cx="20.4" cy="8.6" r="2.4"/><path d="M20.4 6.2V3.6M18.6 4.4l1.8 1.8 1.8-1.8"/>'
    },
    {
      id: 'scorpion', name: 'لدغة عقرب', item: 'مصل العقرب',
      hint: 'الأطفال وكبار السن أولوية قصوى. لا تنتظر ظهور الأعراض الشديدة.',
      color: '#ffb648',
      icon: '<ellipse cx="10" cy="14" rx="4.4" ry="3.2"/><path d="M13.5 11.5c2.8-1 4.5-3.2 4.8-6.4"/><path d="M18.3 5.1l-1.9.4M18.3 5.1l-.5 2"/><path d="M6 11 3.4 8.6M6.2 16.8 3.6 19M14 16.8l2.6 2.2"/>'
    },
    {
      id: 'rabies', name: 'عضة حيوان — سعار', item: 'لقاح السعار',
      hint: 'اغسل الجرح بالماء والصابون 15 دقيقة فورًا، ثم ابدأ جرعات اللقاح في أقرب وقت.',
      color: '#ff7a90',
      icon: '<circle cx="7" cy="8" r="2"/><circle cx="12" cy="5.6" r="2"/><circle cx="17" cy="8" r="2"/><path d="M12 11c3.4 0 6 2.6 6 5.4 0 2-1.6 3.4-3.6 3.4-1 0-1.5-.4-2.4-.4s-1.4.4-2.4.4C7.6 19.8 6 18.4 6 16.4 6 13.6 8.6 11 12 11z"/>'
    },
    {
      id: 'tetanus', name: 'تيتانوس', item: 'مصل التيتانوس (TIG)',
      hint: 'للجروح الملوثة أو العميقة خصوصًا لو آخر تطعيم من أكثر من 5 سنوات.',
      color: '#7cc7ff',
      icon: '<path d="M14.5 3.5l6 6M12.8 5.2l6 6M15.8 8.2L7 17l-3.4 3.4M6.4 13.6l4 4M9.5 10.5l4 4"/>'
    },
    {
      id: 'antid', name: 'حقنة Anti-D', item: 'Anti-D Immunoglobulin',
      hint: 'تُعطى للأم سالبة العامل الريزيسي خلال 72 ساعة بعد الولادة أو الإجهاض غالبًا.',
      color: '#c792ff',
      icon: '<path d="M12 3.2c3.6 4.6 6.4 8.3 6.4 11.6a6.4 6.4 0 1 1-12.8 0C5.6 11.5 8.4 7.8 12 3.2z"/><path d="M9.4 14.6h5.2"/>'
    },
    {
      id: 'insulin', name: 'أنسولين طوارئ', item: 'أنسولين سريع المفعول',
      hint: 'لو الأنسولين خلص فجأة أو فسد بسبب الحرارة، لا تؤجّل الجرعة وابحث عن أقرب مخزون مؤكد.',
      color: '#4fe3c1',
      icon: '<path d="M9 3.4h6M10 3.4v3l-1.6 2.2v9.6A2.8 2.8 0 0 0 11.2 21h1.6a2.8 2.8 0 0 0 2.8-2.8V8.6L14 5.6v-2.2"/><path d="M8.4 13.4c1.6-1.4 3.2 1.4 4.8 0s2.4-.6 2.4-.6"/>'
    }
  ];

  var CITIES = [
    { id: 'cairo', name: 'القاهرة', region: 'القاهرة الكبرى' },
    { id: 'giza', name: 'الجيزة', region: 'القاهرة الكبرى' },
    { id: 'alex', name: 'الإسكندرية', region: 'الساحل الشمالي' },
    { id: 'mansoura', name: 'المنصورة', region: 'الدلتا' },
    { id: 'tanta', name: 'طنطا', region: 'الدلتا' },
    { id: 'ismailia', name: 'الإسماعيلية', region: 'القناة' },
    { id: 'asyut', name: 'أسيوط', region: 'الصعيد' },
    { id: 'luxor', name: 'الأقصر', region: 'الصعيد' }
  ];

  /* stock: doses = جرعات، confirmedMins = دقائق منذ آخر تأكيد، expiryDays = أيام حتى انتهاء الصلاحية */
  var FACILITIES = [
    { id: 'f01', name: 'مركز السموم الجامعي — العباسية', type: 'مركز سموم', city: 'cairo', district: 'العباسية', phone: '01000000001', distanceKm: 3.2, etaMin: 11, mapX: 56, mapY: 38, open24: true, verified: true, rating: 4.8,
      stock: { snake: { doses: 14, confirmedMins: 9, expiryDays: 210, batch: 'SN-2411' }, scorpion: { doses: 22, confirmedMins: 9, expiryDays: 180, batch: 'SC-0930' }, tetanus: { doses: 9, confirmedMins: 34, expiryDays: 95, batch: 'TT-118' } } },
    { id: 'f02', name: 'مستشفى الشفا العام — مدينة نصر', type: 'مستشفى عام', city: 'cairo', district: 'مدينة نصر', phone: '01000000002', distanceKm: 6.8, etaMin: 19, mapX: 74, mapY: 30, open24: true, verified: true, rating: 4.5,
      stock: { snake: { doses: 5, confirmedMins: 47, expiryDays: 64, batch: 'SN-2380' }, rabies: { doses: 31, confirmedMins: 22, expiryDays: 300, batch: 'RB-771' }, insulin: { doses: 48, confirmedMins: 15, expiryDays: 140, batch: 'IN-552' }, antid: { doses: 7, confirmedMins: 88, expiryDays: 41, batch: 'AD-204' } } },
    { id: 'f03', name: 'مستشفى النيل التخصصي — المعادي', type: 'مستشفى تخصصي', city: 'cairo', district: 'المعادي', phone: '01000000003', distanceKm: 9.4, etaMin: 24, mapX: 48, mapY: 72, open24: true, verified: false, rating: 4.2,
      stock: { snake: { doses: 0, confirmedMins: 26, expiryDays: 0, batch: '—' }, scorpion: { doses: 6, confirmedMins: 190, expiryDays: 23, batch: 'SC-0812' }, insulin: { doses: 12, confirmedMins: 240, expiryDays: 58, batch: 'IN-540' } } },
    { id: 'f04', name: 'صيدلية النور المركزية — وسط البلد', type: 'صيدلية', city: 'cairo', district: 'وسط البلد', phone: '01000000004', distanceKm: 1.6, etaMin: 7, mapX: 42, mapY: 46, open24: true, verified: true, rating: 4.6,
      stock: { insulin: { doses: 26, confirmedMins: 6, expiryDays: 175, batch: 'IN-560' }, tetanus: { doses: 4, confirmedMins: 130, expiryDays: 19, batch: 'TT-102' }, antid: { doses: 3, confirmedMins: 55, expiryDays: 120, batch: 'AD-219' } } },
    { id: 'f05', name: 'مستشفى الجيزة العام — إمبابة', type: 'مستشفى عام', city: 'giza', district: 'إمبابة', phone: '01000000005', distanceKm: 4.1, etaMin: 14, mapX: 38, mapY: 30, open24: true, verified: true, rating: 4.3,
      stock: { snake: { doses: 8, confirmedMins: 18, expiryDays: 150, batch: 'SN-2402' }, rabies: { doses: 18, confirmedMins: 40, expiryDays: 260, batch: 'RB-760' }, scorpion: { doses: 11, confirmedMins: 18, expiryDays: 132, batch: 'SC-0918' } } },
    { id: 'f06', name: 'مركز لقاح السعار — الهرم', type: 'مركز لقاحات', city: 'giza', district: 'الهرم', phone: '01000000006', distanceKm: 7.9, etaMin: 22, mapX: 26, mapY: 62, open24: false, verified: true, rating: 4.7,
      stock: { rabies: { doses: 64, confirmedMins: 12, expiryDays: 340, batch: 'RB-785' }, tetanus: { doses: 15, confirmedMins: 70, expiryDays: 88, batch: 'TT-121' } } },
    { id: 'f07', name: 'بنك الدم الإقليمي — الدقي', type: 'بنك دم', city: 'giza', district: 'الدقي', phone: '01000000007', distanceKm: 2.4, etaMin: 9, mapX: 52, mapY: 44, open24: true, verified: true, rating: 4.9,
      stock: { antid: { doses: 19, confirmedMins: 8, expiryDays: 96, batch: 'AD-230' }, insulin: { doses: 9, confirmedMins: 310, expiryDays: 44, batch: 'IN-531' } } },
    { id: 'f08', name: 'مركز السموم — سموحة', type: 'مركز سموم', city: 'alex', district: 'سموحة', phone: '01000000008', distanceKm: 5.0, etaMin: 15, mapX: 60, mapY: 42, open24: true, verified: true, rating: 4.8,
      stock: { snake: { doses: 11, confirmedMins: 14, expiryDays: 190, batch: 'SN-2420' }, scorpion: { doses: 16, confirmedMins: 14, expiryDays: 167, batch: 'SC-0944' }, rabies: { doses: 24, confirmedMins: 52, expiryDays: 275, batch: 'RB-772' } } },
    { id: 'f09', name: 'مستشفى البحر العام — محرم بك', type: 'مستشفى عام', city: 'alex', district: 'محرم بك', phone: '01000000009', distanceKm: 3.7, etaMin: 12, mapX: 40, mapY: 55, open24: true, verified: false, rating: 4.0,
      stock: { snake: { doses: 3, confirmedMins: 265, expiryDays: 27, batch: 'SN-2315' }, insulin: { doses: 33, confirmedMins: 95, expiryDays: 110, batch: 'IN-548' }, antid: { doses: 0, confirmedMins: 60, expiryDays: 0, batch: '—' } } },
    { id: 'f10', name: 'صيدلية الشاطبي المركزية', type: 'صيدلية', city: 'alex', district: 'الشاطبي', phone: '01000000010', distanceKm: 2.1, etaMin: 8, mapX: 34, mapY: 34, open24: true, verified: true, rating: 4.4,
      stock: { insulin: { doses: 41, confirmedMins: 11, expiryDays: 162, batch: 'IN-558' }, tetanus: { doses: 7, confirmedMins: 44, expiryDays: 76, batch: 'TT-116' } } },
    { id: 'f11', name: 'مستشفى المنصورة الجامعي', type: 'مستشفى جامعي', city: 'mansoura', district: 'حي الجامعة', phone: '01000000011', distanceKm: 2.8, etaMin: 10, mapX: 50, mapY: 48, open24: true, verified: true, rating: 4.6,
      stock: { snake: { doses: 9, confirmedMins: 21, expiryDays: 175, batch: 'SN-2415' }, rabies: { doses: 28, confirmedMins: 21, expiryDays: 290, batch: 'RB-779' }, antid: { doses: 11, confirmedMins: 63, expiryDays: 82, batch: 'AD-222' }, insulin: { doses: 37, confirmedMins: 30, expiryDays: 128, batch: 'IN-554' } } },
    { id: 'f12', name: 'مستشفى طلخا المركزي', type: 'مستشفى عام', city: 'mansoura', district: 'طلخا', phone: '01000000012', distanceKm: 5.6, etaMin: 17, mapX: 30, mapY: 60, open24: true, verified: false, rating: 3.9,
      stock: { scorpion: { doses: 5, confirmedMins: 420, expiryDays: 16, batch: 'SC-0790' }, tetanus: { doses: 2, confirmedMins: 420, expiryDays: 12, batch: 'TT-098' } } },
    { id: 'f13', name: 'مستشفى طنطا الجامعي', type: 'مستشفى جامعي', city: 'tanta', district: 'الجلاء', phone: '01000000013', distanceKm: 3.0, etaMin: 11, mapX: 48, mapY: 44, open24: true, verified: true, rating: 4.5,
      stock: { snake: { doses: 7, confirmedMins: 38, expiryDays: 141, batch: 'SN-2396' }, rabies: { doses: 21, confirmedMins: 38, expiryDays: 248, batch: 'RB-765' }, insulin: { doses: 29, confirmedMins: 74, expiryDays: 103, batch: 'IN-545' } } },
    { id: 'f14', name: 'صيدلية المحطة — طنطا', type: 'صيدلية', city: 'tanta', district: 'المحطة', phone: '01000000014', distanceKm: 1.2, etaMin: 6, mapX: 55, mapY: 58, open24: false, verified: true, rating: 4.1,
      stock: { insulin: { doses: 8, confirmedMins: 500, expiryDays: 35, batch: 'IN-529' }, antid: { doses: 4, confirmedMins: 500, expiryDays: 67, batch: 'AD-210' } } },
    { id: 'f15', name: 'مستشفى الإسماعيلية العام', type: 'مستشفى عام', city: 'ismailia', district: 'الشيخ زايد', phone: '01000000015', distanceKm: 3.4, etaMin: 12, mapX: 46, mapY: 50, open24: true, verified: true, rating: 4.4,
      stock: { snake: { doses: 6, confirmedMins: 27, expiryDays: 158, batch: 'SN-2408' }, scorpion: { doses: 13, confirmedMins: 27, expiryDays: 149, batch: 'SC-0933' }, rabies: { doses: 16, confirmedMins: 81, expiryDays: 233, batch: 'RB-758' } } },
    { id: 'f16', name: 'مركز سموم القناة — فايد', type: 'مركز سموم', city: 'ismailia', district: 'فايد', phone: '01000000016', distanceKm: 18.5, etaMin: 34, mapX: 68, mapY: 76, open24: true, verified: true, rating: 4.7,
      stock: { snake: { doses: 17, confirmedMins: 16, expiryDays: 225, batch: 'SN-2431' }, scorpion: { doses: 25, confirmedMins: 16, expiryDays: 201, batch: 'SC-0951' } } },
    { id: 'f17', name: 'مستشفى أسيوط الجامعي', type: 'مستشفى جامعي', city: 'asyut', district: 'الوليدية', phone: '01000000017', distanceKm: 3.9, etaMin: 13, mapX: 52, mapY: 46, open24: true, verified: true, rating: 4.6,
      stock: { snake: { doses: 12, confirmedMins: 19, expiryDays: 196, batch: 'SN-2424' }, scorpion: { doses: 28, confirmedMins: 19, expiryDays: 188, batch: 'SC-0948' }, rabies: { doses: 26, confirmedMins: 58, expiryDays: 284, batch: 'RB-776' }, antid: { doses: 9, confirmedMins: 92, expiryDays: 74, batch: 'AD-225' } } },
    { id: 'f18', name: 'مستشفى ديروط المركزي', type: 'مستشفى عام', city: 'asyut', district: 'ديروط', phone: '01000000018', distanceKm: 22.0, etaMin: 41, mapX: 24, mapY: 22, open24: true, verified: false, rating: 3.8,
      stock: { snake: { doses: 2, confirmedMins: 640, expiryDays: 21, batch: 'SN-2290' }, scorpion: { doses: 4, confirmedMins: 640, expiryDays: 18, batch: 'SC-0775' } } },
    { id: 'f19', name: 'مستشفى الأقصر الدولي', type: 'مستشفى عام', city: 'luxor', district: 'الكرنك', phone: '01000000019', distanceKm: 4.6, etaMin: 14, mapX: 54, mapY: 40, open24: true, verified: true, rating: 4.5,
      stock: { snake: { doses: 6, confirmedMins: 33, expiryDays: 166, batch: 'SN-2410' }, scorpion: { doses: 18, confirmedMins: 33, expiryDays: 174, batch: 'SC-0939' }, insulin: { doses: 22, confirmedMins: 66, expiryDays: 119, batch: 'IN-551' }, rabies: { doses: 13, confirmedMins: 120, expiryDays: 219, batch: 'RB-749' } } }
  ];

  return { CASES: CASES, CITIES: CITIES, FACILITIES: FACILITIES, DEMO: true };
});
