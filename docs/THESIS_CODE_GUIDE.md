# دليل شيفرة مشروع حارتنا (Thesis Codebase Guide)

هذا الدليل خريطة مرجعية سريعة لهيكلية الشيفرة في مشروع "حارتنا" كما هي فعلاً على الفرع `main` (مرحلة W14). الهدف منه مساعدتك على استعراض الكود بسرعة وثقة أمام لجنة التحكيم. المصطلحات (طلب، صاحب الطلب، المساعد، المبادلة) معرّفة في [`CONTEXT.md`](../CONTEXT.md)، والسلوك المعتمد في [`PILOT_SPEC.md`](PILOT_SPEC.md).

---

## 1. نظرة عامة على المعمارية (Architecture Overview)

يتكوّن المشروع من خادم واحد وعميلين:

- **الخادم (Backend):** إطار NestJS بمعمارية الوحدات (Modules)، وPrisma كأداة ORM فوق PostgreSQL. الخادم هو المرجع الوحيد للصلاحيات والحالة، ولا تُعتبر الواجهة ضماناً أمنياً.
- **واجهة الويب (Frontend):** React مع Vite وTailwind. تخدم السكان ولجنة الحي ومدير النظام (لوحة الإدارة والمبادرات على الويب فقط).
- **تطبيق الموبايل (Mobile):** Flutter مع Riverpod وGoRouter. مخصّص للمستخدم العادي فقط، ولا يحتوي على إدارة أو مبادرات (قرار تصميمي).

**النشر في W14 (نسخة الاختبار والمناقشة):** خدمة ويب واحدة على Render تقدّم ملفات الواجهة المبنية (`frontend/dist`) ومسارات `/api/*` من نفس الأصل (Origin) عبر HTTPS ([ADR-0002](adr/0002-single-origin-render-service.md)). قاعدة البيانات على Neon PostgreSQL، والملفات في حاويتين خاصتين على Cloudflare R2 لا تُقرأ إلا عبر الـ API ([ADR-0003](adr/0003-private-r2-through-api-fail-closed.md)).

---

## 2. هيكلية الخادم (Backend Directory Map - NestJS)

كل وحدة داخل `backend/src/` تتكوّن عادةً من `*.module.ts` و`*.controller.ts` و`*.service.ts`.

```text
backend/src/
├── main.ts                 # نقطة الإقلاع: البادئة /api، Helmet، حدود حجم الطلب، فحوص بيئة الإنتاج
├── app.module.ts           # تجميع الوحدات + محدِّد المعدّل (Throttler) العام
├── http-exception.filter.ts# تحويل الأخطاء إلى رموز آمنة دون تسريب تفاصيل داخلية
├── auth/                   # الدخول، الجلسات، تدوير رموز التحديث، الكوكيز وحماية CSRF، الدعوات والاسترداد
├── users/                  # الملف الشخصي للمستخدم نفسه والصورة الرمزية
├── neighborhoods/          # الأحياء المفعّلة ومراكزها، وحساب نطاق المسافة (distance-band.ts)، وقائمة أحياء المدن الأربع (reference-neighborhoods.ts)
├── posts/                  # الطلبات: إنشاء، تصفح، تعديل، أرشفة، إعادة فتح
├── swaps/                  # المبادلات: التقدّم، الشروط، القبول، التسليم وإرجاع الإعارة، الموافقات على الإفصاح (consents.service.ts)
├── disputes/               # النزاعات والقرارات والاستئناف وأدلة القضايا (disputes-admin.controller.ts للمراجعين)
├── ratings/                # التقييم بعد مبادلة مكتملة فقط
├── notifications/          # الإشعارات داخل التطبيق
├── outbox/                 # صندوق الصادر (Outbox) لتسليم الإشعارات بشكل موثوق وقابل لإعادة المحاولة
├── retention/              # سياسة الاحتفاظ: حذف الأدلة بعد 30 يوماً والسجل بعد 180 يوماً من الإغلاق النهائي
├── initiatives/            # المبادرات المجتمعية (دورة حياة منفصلة عن الموافقة)
├── tickets/                # تذاكر الدعم
├── admin/                  # أوامر الإدارة (المستخدمون، الأدوار، الحظر) ضمن نطاق صلاحية الحي
├── audit/                  # سجل التدقيق للعمليات الإدارية
├── upload/                 # رفع الملفات والتحقق من نوعها الحقيقي، ومحوّلات التخزين (storage/)
├── security/               # http-hardening.ts (ترويسات الأمان) و rate-limit.ts (تحديد المعدّل)
├── common/projections/     # "الإسقاطات": دوال تحدد بدقة ما يراه كل جمهور من الحقول
├── prisma/                 # خدمة الاتصال بقاعدة البيانات
└── alerts/                 # تنبيهات الكلمات المفتاحية (محجوزة، خارج نطاق التجربة)
```

ملفات أخرى مهمة:

- `backend/prisma/schema.prisma` وهو المرجع الوحيد لبنية قاعدة البيانات. أما `backend/prisma/migrations/` ففيها تسع ترحيلات من W02، ويضيف W14 ترحيلاً عاشراً إضافياً (`w14_s3_provider`).
- `backend/scripts/sync-neighborhoods.ts`: إضافة أحياء دمشق وحمص وحلب وحماة إلى قاعدة بيانات مستخدمة دون المساس ببقية البيانات.
- `backend/scripts/pilot-bootstrap-super-admin.ts`: إنشاء أول مدير نظام بشكل مضبوط، وكلمة المرور تُقرأ من ملف لا من سطر الأوامر.
- `backend/test/`: مجموعة اختبارات E2E تعمل على قاعدة PostgreSQL حقيقية داخل حاوية Docker خاصة بكل تشغيل (`run-owned.cjs`)، وتشمل `security-redteam.e2e-spec.ts` (اختبارات OWASP API في W13).

### الفرق بين Controller و Service

1. **المتحكم (Controller):** يستقبل طلب HTTP، ويطبّق الحراسة (المصادقة، CSRF، تحديد المعدّل)، ثم يمرّر الطلب. هو بمثابة موظف الاستقبال.
2. **الخدمة (Service):** تحتوي منطق العمل: التحقق من الحالة والصلاحية، والقفل داخل معاملة قاعدة البيانات، والكتابة عبر Prisma، ثم إرجاع "إسقاط" آمن من `common/projections/`. هي بمثابة الموظف المختص.

### نقاط تصميم يُسأل عنها عادةً

- **الصلاحيات:** القرار يُبنى فقط على الحقول `role` و`accountStatus` و`admission` ([ADR-0001](adr/0001-role-admission-single-source-of-truth.md)). الحقلان القديمان `userType` و`status` ما زالا في الجدول، لكن الكود لا يقرؤهما ولا يكتبهما، وسيُحذفان في ترحيل تنظيف لاحق بعد التجربة.
- **حالة المبادلة:** `PENDING → ACCEPTED → ACTIVE → COMPLETED`، و`CANCELLED` حالة نهائية. الانتقال إلى `ACTIVE` يتطلب تأكيد التسليم من الطرفين، ويكتمل التبرع أو الخدمة (`COMPLETED`) به مباشرةً، أما الإعارة فتبقى `ACTIVE` حتى يؤكد الطرفان الإرجاع (A45). كل انتقال يتم داخل معاملة مع قفل الطلب الأب، والتعارض يُعيد 409.
- **الخصوصية:** يظهر الطرف الآخر بالاسم المستعار (alias) فقط. الإفصاح عن الهوية أو الهاتف أو نقطة اللقاء موافقة مستقلة باتجاه واحد، يمنحها المالك ويمكنه سحبها.

---

## 3. هيكلية واجهة الويب (Frontend Directory Map - React)

```text
frontend/src/
├── main.tsx / App.tsx       # نقطة الانطلاق والتنقل بين الواجهات حسب الدور
├── views/                   # الشاشات الرئيسية
│   ├── HomeFeed.tsx         # تصفح الطلبات مع نطاق المسافة
│   ├── SearchView.tsx       # البحث والخريطة (مراكز الأحياء فقط، لا مواقع أشخاص)
│   ├── MySwapsView.tsx      # مبادلاتي: الشروط، التسليم، إرجاع الإعارة، الإفصاح، التقييم
│   ├── DisputeView.tsx      # النزاع والاستئناف
│   ├── InitiativesView.tsx  # المبادرات المجتمعية (ويب فقط)
│   ├── ProfileView.tsx      # الملف الشخصي والجلسات
│   └── AdminDashboardView.tsx # لوحة اللجنة ومدير النظام
├── components/
│   ├── layout/              # AppLayout و TopAppBar و BottomNav
│   ├── modals/              # النوافذ المنبثقة (إضافة طلب، تفاصيل، تسجيل الدخول، التقييم، ...)
│   ├── admin/               # جداول الإدارة: المستخدمون، الدعوات، تحقق الهاتف، الاسترداد، التذاكر، مراجعة المبادرات
│   ├── profile/             # تعديل الملف الشخصي وتذكرة الدعم
│   └── FeedCard.tsx, CategoryFilter.tsx, CommunityInitiativesSection.tsx
├── contexts/                # AuthContext (حالة الجلسة) و ToastContext (الرسائل)
├── services/                # دوال الاتصال بالخادم
│   ├── apiClient.ts         # Axios على /api مع الكوكيز ورمز CSRF
│   ├── authService.ts       # الدخول والخروج والجلسات
│   ├── itemService.ts       # الطلبات والتصفح
│   ├── exchangeService.ts   # المبادلات والإفصاح
│   ├── initiativeService.ts, communityService.ts, adminService.ts
├── utils/                   # labels.ts (التسميات العربية) و roles.ts
└── types.ts                 # أنواع TypeScript المشتركة
```

لا يوجد مجلد `hooks/`؛ المنطق المشترك موزّع بين `contexts/` و`services/`. الويب لا يخزّن أي رمز دخول في `localStorage`، فالجلسة كلها في كوكيز `HttpOnly`.

---

## 4. هيكلية تطبيق الموبايل (Mobile - Flutter)

```text
haretna_mobile/lib/
├── main.dart
├── core/
│   ├── network/             # api_client.dart (Dio) و auth_interceptor.dart (تحديث الرمز مرة واحدة في كل وقت)
│   ├── session/             # إدارة الجلسة ومسح البيانات الخاصة عند الخروج أو تبديل الحساب
│   ├── storage/             # التخزين الآمن للرموز (secure storage)
│   ├── router/app_router.dart # المسارات: /home و /map و /swaps و /profile و /exchanges/:id و /disputes/:id ...
│   └── constants/, theme/, errors/, utils/
├── features/
│   ├── auth/                # الدخول، تفعيل الدعوة، الاسترداد، الجلسات
│   ├── posts/               # الطلبات وإنشاء طلب
│   ├── map/                 # خريطة مراكز الأحياء
│   ├── swaps/               # المبادلات، الشروط، التقييم، النزاع
│   ├── notifications/       # الإشعارات
│   ├── profile/, home/
└── shared/widgets/
```

عنوان الخادم يُمرَّر عند البناء بـ `--dart-define=API_URL=...`، ونسخة الإصدار تتطلب عنوان `https://`.

---

## 5. تدفق البيانات (Data Flow Example): تصفح الطلبات القريبة

لنفترض أن مستخدماً مسجلاً فتح الصفحة الرئيسية:

1. **الواجهة:** `frontend/src/views/HomeFeed.tsx` يطلب قائمة الطلبات. **لا يُستخدم GPS الجهاز.** يختار المستخدم يدوياً حيّ منشأ مفعّلاً (`originNeighborhoodId`)، وإن لم يختر فإن نطاق المسافة يظهر "غير معروف" بدل تخمين موقعه.
2. **الخدمة الأمامية:** `frontend/src/services/itemService.ts` يرسل الطلب عبر `apiClient.ts` إلى `GET /api/posts` مع الكوكيز.
3. **المتحكم:** `backend/src/posts/posts.controller.ts` يتحقق من الجلسة ثم يمرّر الطلب إلى الخدمة.
4. **الخدمة:** `backend/src/posts/posts.service.ts` يجلب الطلبات المفتوحة (`OPEN`) في الأحياء المفعّلة، ثم يستدعي `computeDistanceBand` من `backend/src/neighborhoods/distance-band.ts` لحساب **المسافة بين مركزَي الحيّين** (centroid إلى centroid، بمعادلة Haversine)، وليس بين موقعَي شخصين.
5. **نطاق المسافة:** لا تُرجَع مسافة رقمية أبداً، بل نطاق تقريبي:
   - `SAME_NEIGHBORHOOD`: الحيّ نفسه.
   - `NEARBY`: أقل من 10 كم بين المركزين.
   - `FAR`: 10 كم أو أكثر.
   - `UNKNOWN`: لم يُختر حيّ منشأ، أو مركز أحد الحيين غير معروف.

   ملاحظة: المواصفة (A32) تذكر خمسة نطاقات (`<1`، `1-3`، `3-5`، `5-10`، `10+` كم)، والكود يجمع الأربعة الأولى في `NEARBY` ويحافظ على حدّ 10 كم بدقة.
6. **الإسقاط:** `backend/src/common/projections/post.projections.ts` يحذف الهاتف والإحداثيات الدقيقة وأي حقل غير مسموح، والطلب المجهول يُعرض بعنوانه ووصفه دون أي رابط بصاحبه.
7. **العرض:** تعود البيانات إلى `HomeFeed.tsx`، ويعرض `FeedCard.tsx` بطاقة الطلب مع تسمية النطاق العربية (`DISTANCE_BAND_LABELS` في `types.ts`: نفس الحي، قريب، بعيد، غير محدد).

---

## 6. خريطة سريعة: من الميزة إلى الملف

| الميزة | الخادم | الويب | الموبايل |
| --- | --- | --- | --- |
| الدخول والجلسات | `auth/` | `services/authService.ts`, `contexts/AuthContext.tsx` | `features/auth/`, `core/network/auth_interceptor.dart` |
| نشر طلب وتصفحه | `posts/`, `neighborhoods/` | `views/HomeFeed.tsx`, `components/modals/AddItemModal.tsx` | `features/posts/` |
| المبادلة والشروط | `swaps/swaps.service.ts` | `views/MySwapsView.tsx`, `services/exchangeService.ts` | `features/swaps/` |
| الإفصاح بالموافقة | `swaps/consents.service.ts` | `views/MySwapsView.tsx` | `features/swaps/` |
| النزاع والاستئناف | `disputes/` | `views/DisputeView.tsx` | `features/swaps/presentation/screens/dispute_screen.dart` |
| المبادرات | `initiatives/` | `views/InitiativesView.tsx`, `components/admin/InitiativesModerationTable.tsx` | غير موجودة (قرار تصميمي) |
| الإدارة | `admin/`, `audit/` | `views/AdminDashboardView.tsx`, `components/admin/` | غير موجودة (قرار تصميمي) |
| الأمان | `security/`, `main.ts` | `services/apiClient.ts` (CSRF) | `core/storage/` |
| الاحتفاظ والحذف | `retention/`, `upload/storage/` | — | — |
