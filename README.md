# كارت قبس

صفحة بتعرض كارت (آية أو حديث أو دعاء أو قول) بمصدره، وتقدر تحفظه صورة بمقاسات السوشيال ميديا.

## المميزات
- كروت معتمدة من شيت المراجعة، ومفيش تكرار لحد ما الكل يظهر (بالاعتماد على `id` ثابت لكل كارت).
- فلترة حسب التصنيف مع تتبّع عدم التكرار لكل تصنيف.
- روابط مباشرة لكل كارت (`?id=204`) وزرار **السابق** للرجوع للكروت اللي شفتها.
- 4 مقاسات و4 تصميمات، وتحكم في الخط وحجمه وسمكه، وتبديل بين الوضع الليلي والنهاري.
- حفظ الصورة باسم `qabas-<id>-<size>.png`، وزر مستقل لنسخ النص، ومشاركة سريعة.
- دعم اختصارات الكيبورد: `Space` أو `ArrowLeft` للتالي، `ArrowRight` للسابق، `s` للحفظ، `c` للنسخ.
- دعم PWA خفيف للقراءة أوفلاين بعد أول زيارة (على `https` أو `localhost`).
- من غير backend ولا framework ولا خطوة build للواجهة، ومن غير مكتبات خارجية للسكربت أو الاختبارات.

## هيكل المشروع
- `index.html`: هيكل الصفحة.
- `styles.css`: التنسيقات والألوان (مع دعم الوضع الليلي والنهاري).
- `app.js`: منطق العرض، الرسم، والحفظ والمشاركة واختصارات الكيبورد.
- `lib/card-logic.mjs`: دوال منطق نقية قابلة للاختبار (التفاف النص، التصنيفات، الروابط، الاختصارات، الثيم).
- `data/cards.json`: بيانات الكروت مرتبة تصاعديًا حسب `id` (`id`، `category`، `text`، `source`).
- `scripts/build-cards.mjs`: سكربت لتوليد `data/cards.json` من Google Sheets.
- `tests/build-cards.test.mjs`: اختبارات سكربت توليد الكروت باستخدام `node:test`.
- `tests/app.test.mjs`: اختبارات دوال المنطق وسلامة `data/cards.json`.
- `.github/workflows/ci.yml`: تشغيل الاختبارات وفحص البيانات على كل push أو PR.
- `.github/workflows/sync-cards.yml`: مزامنة فورية مع Google Sheets عند أي تعديل في الشيت (عن طريق `repository_dispatch`)، بالإضافة لمزامنة دورية يومية احتياطية وتشغيل يدوي، وبتحدّث `data/cards.json` على `main` تلقائيًا.
- `scripts/google-sheet-sync.gs`: كود Google Apps Script بيتحط جوه الشيت نفسه عشان يبعت إشعار لـ GitHub مع أي تعديل.
- `manifest.webmanifest` و`sw.js`: دعم PWA والعمل أوفلاين.

## تشغيل محلي
لأن الصفحة بتقرأ الكروت من `data/cards.json` وتستخدم ES Modules، افتح المشروع من خلال سيرفر محلي بدل فتح `index.html` مباشرة:

```bash
python3 -m http.server 8000
```

وبعدين افتح `http://localhost:8000` في المتصفح.

## تحديث الكروت من Google Sheets
المتطلبات: **Node.js 18+** (تم الاختبار على Node 20)، ومفيش حاجة لـ `npm install`.

لتحديث `data/cards.json` من الشيت مباشرة:

```bash
node scripts/build-cards.mjs
```

خيارات إضافية:
- `--input <path>`: قراءة ملف CSV محلي بدل التحميل من Google Sheets.
- `--url <url>`: استخدام رابط تصدير CSV مختلف (أو عن طريق متغير البيئة `SHEET_CSV_URL`).
- `--output <path>`: تحديد مسار ملف JSON الناتج (الافتراضي: `data/cards.json`).

الأعمدة المطلوبة في الشيت:
`رقم`، `حالة المراجعة`، `النص على الكارت`، `المصدر على الكارت`، `التصنيف`.

قواعد الفلترة والتحقق (الكتابة ذرية عبر ملف مؤقت، والسكربت بيفشل من غير ما يلمس `data/cards.json` القديم لو حصل أي خطأ):
- بيطلع فقط الصفوف اللي عمود `حالة المراجعة` فيها بيساوي `تمام`، مرتبة تصاعديًا حسب `id`.
- بيفشل لو فيه عمود مطلوب ناقص.
- بيفشل لو فيه `id` ناقص أو غير رقمي أو أقل من `1` أو مكرر بين الكروت المعتمدة (مع رقم الصف الحقيقي في الشيت).
- بيفشل لو `النص على الكارت` أو `المصدر على الكارت` فاضي.
- بيفشل لو مفيش أي كارت حالته `تمام`.
- بيطلع تحذيرات غير معطّلة لو فيه نص مكرر أو أقواس آيات `﴿ ﴾` غير متوازنة.

## تشغيل الاختبارات
```bash
node --test
```

## مزامنة فورية أوتوماتيكية مع Google Sheets
لما حد يعدّل أي حاجة في الشيت (خلية، صف، حالة مراجعة، إلخ)، الـ workflow بيشتغل فورًا ويجيب آخر نسخة من الشيت ويحدّث `data/cards.json` على `main` من غير أي خطوة يدوية.

عشان ده يشتغل لازم تعمل الإعداد مرة واحدة بس:

1. اعمل **Fine-grained personal access token** من GitHub (Settings → Developer settings → Personal access tokens → Fine-grained tokens):
   - Repository access: **Only select repositories** → `qabas-card`.
   - Permissions: **Contents → Read and write** (وده اللي بيسمح بـ `repository_dispatch`).
2. افتح الشيت → **Extensions → Apps Script**.
3. الصق محتوى `scripts/google-sheet-sync.gs` في ملف `Code.gs` (أو ملف جديد) واحفظ.
4. من **Project Settings → Script properties** ضيف الخصائص دي:
   - `GITHUB_TOKEN`: التوكن اللي عملته في الخطوة 1.
   - `GITHUB_OWNER`: `RamezKhaled77`
   - `GITHUB_REPO`: `qabas-card`
5. من محرر Apps Script اختار الدالة `setupSheetSync` واضغط **Run** ووافق على الصلاحيات. ده بيثبّت الـ `onChange` trigger مرة واحدة.

بعد كده أي تعديل في الشيت هيبعت `repository_dispatch` بنوع `sheet-updated` لـ GitHub، والـ workflow هيعمل fetch ويبني `data/cards.json` ويتأكد إن الاختبارات ناجحة وبعدين يعمل commit على `main` (ولو مفيش تغيير فعلي مش هيعمل commit). لو حصل أكتر من تعديل ورا بعض، الـ workflow بيلغي التشغيل القديم ويكمّل بأحدث نسخة.

> ملاحظة: لو `main` عليه branch protection بيمنع الـ Actions من الـ push المباشر، هتحتاج تسمح للـ GitHub Actions أو ترجّع خطوة الـ PR بدل الـ push المباشر. وكمان الـ Apps Script لازم يكون مربوط بالشيت نفسه (Bound script) عشان الـ `onChange` trigger يشتغل.

## تعديل المحتوى
عدّل الكروت من Google Sheets، والتحديث هيحصل تلقائيًا بعد الإعداد فوق (أو شغّل `node scripts/build-cards.mjs` محليًا، أو شغّل workflow `Sync Cards from Google Sheets` يدويًا).

## تنبيه
النصوص الدينية لسه تحت المراجعة. لو لقيت خطأ، ابعت Issue.
