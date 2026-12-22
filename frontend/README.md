# حارتنا — تطبيق الويب (haretna-web)

واجهة الويب لتطبيق **حارتنا**، منصة تعاون بين الجيران: ينشر الجار **طلباً** (Request)،
ويتقدّم جار آخر **للمساعدة**، ثم يتفقان على **الشروط** داخل **مبادلة** (Exchange)
حتى التسليم والإتمام. الواجهة عربية أولاً (`lang="ar" dir="rtl"`) ومتجاوبة مع الجوال.

المصطلحات المعتمدة في `../CONTEXT.md`، والسلوك المرجعي في `../docs/PILOT_SPEC.md`.

## التقنيات

- React 19 + Vite 6 + TypeScript، وTailwind CSS 4.
- خط **Cairo** لكل النصوص وأيقونات **Material Symbols** مضمّنان محلياً عبر npm
  (`@fontsource-variable/cairo` و`material-symbols`)؛ لا يوجد أي طلب لخطوط خارجية.
- المصادقة بجلسة كوكيز `HttpOnly` مع حماية CSRF (double-submit عبر `X-CSRF-Token`).
  لا تُحفظ أي رموز في `localStorage` أو `sessionStorage`.
- مظهر فاتح وداكن (`src/index.css`) يتبع إعداد الجهاز، ويُحفظ الاختيار الصريح فقط في
  `localStorage` بالمفتاح `haretna-theme`. يطبّقه `public/theme-init.js` قبل الرسم لأن
  سياسة CSP تمنع السكربت المضمّن.
- خريطة الأحياء مرسومة داخل التطبيق من مراكز الأحياء، دون بلاطات خرائط خارجية.

## التشغيل محلياً

المتطلبات: Node.js 22+ وخادم الـ API (`../backend`) يعمل محلياً.

```bash
npm install
npm run dev          # http://localhost:5173
```

يتصل التطبيق بالمسار النسبي `/api` افتراضياً. لتوجيهه إلى خادم آخر أثناء التطوير:

- `HARETNA_API_URL=http://127.0.0.1:3000/api npm run dev` — يمرّر Vite طلبات `/api`
  إلى هذا الخادم (same-origin، فتعمل الكوكيز وCSRF كما في الإنتاج)؛ أو
- `VITE_API_URL=<عنوان كامل>` لتجاوز العنوان الأساسي عند البناء.

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run dev` | خادم التطوير |
| `npm run lint` | فحص الأنواع (`tsc --noEmit`) |
| `npm run build` | بناء الإنتاج إلى `dist/` |
| `npm run preview` | معاينة البناء |
| `npm run test:e2e` | اختبارات Playwright (تحتاج الحزمة الخلفية؛ انظر أدناه) |

## اختبارات المتصفح

تعمل اختبارات Playwright (`tests/pilot/`) ضد خادم حقيقي وقاعدة بيانات مؤقتة يملكها
المشغّل. شغّلها من جذر المستودع:

```bash
node backend/test/run-owned.cjs browser --web-worktree "<المسار المطلق لجذر المستودع>"
```

ينشئ المشغّل حاوية PostgreSQL مؤقتة (`haretna-w00-*`)، ويطبّق الترحيلات، ويشغّل الـ API
مع مستخدمين تجريبيين مقبولين في التجربة (PILOT/ADMITTED)، ثم يمرّر بياناتهم إلى
الاختبارات عبر `HARETNA_FIXTURES_JSON` ويزيل الحاوية في النهاية. غياب هذه البيانات
يُفشل الاختبارات بدلاً من تخطيها. تُحفظ النتائج تحت `backend/test/.artifacts/`.

يعمل `staff-and-initiatives.spec.ts` ضمن الحزمة نفسها لكن بردود API محاكاة، لأنه يفحص
قواعد واجهة لا تنتجها البيانات التجريبية (طابور الاسترداد ومكان المبادرة).

## النشر

في نشر الاختبار/المناقشة يخدم خادم NestJS ملفات `dist/` و`/api` من أصل واحد
(انظر `../docs/adr/0002-single-origin-render-service.md`). يتوفر أيضاً `Dockerfile`
مع `nginx.conf` يمرّر `/api` إلى خدمة الـ API.
