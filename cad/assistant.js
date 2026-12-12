/* OSACAD offline assistant — Egyptian-Arabic in-app help. No network, no keys, no computation.
   Scope: app use only. Engineering topics get a fixed PRELIMINARY banner and point to the
   labelled editable inputs; nothing here invents or calculates engineering values. */
(function () {
  "use strict";
  var BANNER = "تنبيه: دي معلومة أولية بس. أي رقم هندسي في التطبيق افتراض قابل للتعديل ولازم مهندس مختص يراجعه قبل أي تنفيذ.";
  var TOPICS = [
    { q: "إزاي أرسم خط؟", k: "رسم خط خطوط line l امر", a: "من شريط الأدوات اختار «رسم» وبعدين أداة الخط، أو اكتب في سطر الأوامر: L وبعدين اضغط تنفيذ. المس نقطة البداية وبعدين نقطة النهاية. تقدر كمان تكتب الإحداثيات زي: LINE 0,0 10,0." },
    { q: "إزاي أرسم بولي لاين أو دايرة؟", k: "بولي لاين دايرة دواير pl c circle polyline", a: "للبولي لاين اكتب PL وامسح النقط ورا بعض. للدايرة اكتب C وبعدين المس المركز وحدد نصف القطر، أو اكتب القيمة في سطر الأوامر." },
    { q: "إزاي أقيس مسافة أو مساحة؟", k: "قياس مسافة مساحة ابعاد measure dist area", a: "من الشريط السفلي اختار «قياس». للمسافة: المس نقطتين والتطبيق يطلعلك الطول. للمساحة: اختار قياس المساحة وامسح على شكل مغلق. النتيجة بتظهر فوق وبنفس وحدات الرسمة." },
    { q: "إزاي أرجع خطوة لورا أو لقدام؟", k: "تراجع ارجع undo redo زرار", a: "في أعلى الشاشة زرار التراجع (سهم رايح لورا) وزرار الإعادة. دوس تراجع عشان تمسح آخر عملية، وإعادة عشان ترجعها." },
    { q: "إزاي أفتح ملف DXF أو DWG؟", k: "فتح ملف dxf dwg استيراد open import", a: "من «ملفات» في الشريط السفلي اختار فتح وحدد الملف من الموبايل. التطبيق بيفتح DXF وDWG للقراءة. ملفات DWG القديمة جدا أو المعقدة ممكن متتدعمش بالكامل — لو حصل، افتح الملف في برنامج تاني واحفظه DXF وجرب تاني." },
    { q: "إزاي أحفظ الشغل؟", k: "حفظ save اصدارات تصدير", a: "التطبيق بيحفظ لوحده وأنت شغال. من «ملفات» تقدر تحفظ نسخة DXF على الجهاز. الحفظ للقراءة فقط في النسخة التجريبية زي ما مكتوب في شريط الحالة." },
    { q: "إزاي أطبع أو أطلع PDF؟", k: "طباعة pdf plot print لوحة", a: "من «عرض» أو قائمة الطبقات/الطباعة اختار الطباعة، حدد المقياس (زي 1/50) ومقاس الورق، والتطبيق يطلعلك PDF جاهز للطباعة أو المشاركة." },
    { q: "إزاي أغير اللغة؟", k: "لغة عربي انجليزي فرنسي language ar en fr", a: "من القائمة (☰) فوق على اليمين تلاقي اختيار اللغة: عربي، English، Français. الواجهة كلها بتتقلب على اللغة اللي اخترتها." },
    { q: "إزاي أستخدم أوامر LISP؟", k: "lisp ليسب اوامر برمجة", a: "دوس زرار LISP جنب سطر الأوامر وهتظهرلك شرائح أوامر جاهزة، أو اكتب الأمر بنفسك. التطبيق بيدعم مجموعة من أوامر LISP الشائعة — مش كل أوامر أوتوكاد مدعومة." },
    { q: "إزاي أولّد مبنى أو فيلا تلقائي؟", k: "توليد فيلا مبنى مخطط generator villa بلاطة", a: "من «طبقات» أو أدوات التوليد اختار نوع المبنى ودخل الأبعاد والمدخلات. كل المدخلات اللي ليها قيمة جاهزة مكتوب جنبها «افتراضي» وهي قابلة للتعديل — غيّرها على مقاسات مشروعك الحقيقية.", eng: true },
    { q: "إيه فكرة الطبقات؟", k: "طبقات layers اخفاء اظهار", a: "من «طبقات» في الشريط السفلي تقدر تظهر وتخفي أي طبقة وتغير لونها. كل عنصر بيترسم على طبقة، وده بيسهل التعامل مع الرسمات الكبيرة." },
    { q: "إزاي أقفل على النقط بدقة (السناب)؟", k: "سناب التقاط نقاط نهاية منتصف تقاطع snap", a: "الشرائح اللي فوق سطر الأوامر (نهاية، منتصف، مركز، تقاطع...) هي مفاتيح السناب. دوس على أي شريحة عشان تشغلها أو تطفيها. «النقاط» دايما شغالة." },
    { q: "إزاي أحط أبعاد على الرسم؟", k: "ابعاد رفع مقاسات dimension dim", a: "من أدوات «قياس» أو «رسم» اختار البعد، المس نقطتين، وبعدين المس مكان خط البعد. النص بياخد القيمة الحقيقية تلقائي." },
    { q: "إزاي أسجل ملاحظة صوتية؟", k: "صوت تسجيل ملاحظة ميكروفون voice", a: "من قائمة الأدوات اختار الملاحظات الصوتية ودوس «سجّل». التسجيل بيتحفظ على جهازك بس جوه مساحة التطبيق، ومش بيتبعت لأي مكان. الحد الأقصى دقيقتين للملاحظة." },
    { q: "إزاي أحط صورة موقع فوق الرسمة؟", k: "صورة موقع خلفية photo", a: "من أدوات الصورة اختار صورة من الموبايل، حدد عرضها بوحدات الرسم وشفافيتها، وبعدين المس الركن السفلي الشمال لمكانها على الرسمة." },
    { q: "التطبيق شغال من غير نت؟", k: "اوفلاين بدون نت انترنت offline", a: "أيوه، التطبيق كله شغال على الموبايل من غير إنترنت: الرسم والفتح والحفظ والتوليد والمساعد ده كمان. مفيش أي حاجة بتتبعت بره جهازك." },
    { q: "إيه الفرق بين النسخة التجريبية والكاملة؟", k: "نسخة تجريبية كاملة trial full حدود", a: "النسخة التجريبية ليها حدود في عدد الكائنات وحجم الملف وهي للتجربة بس. النسخة الكاملة من غير الحدود دي. التفاصيل مكتوبة في «حول التطبيق والتراخيص» من القائمة." },
    { q: "إزاي أنقل الرسمة لموبايل تاني أو لحد؟", k: "مشاركة نقل ارسال share ارسال", a: "احفظ الملف DXF من «ملفات» وبعدين ابعته بأي طريقة (واتساب، بلوتوث، درايف). على الموبايل التاني افتحه من «ملفات»." },
    { q: "الحديد والخرسانة والأساسات بيتحسبوا إزاي؟", k: "حديد خرسانة اساسات اعمدة كمر بلاطة سقف حمل كميات steel concrete", a: "التطبيق بيطلع كميات أولية من الرسمة ومن مدخلات مكتوب جنبها «افتراضي» — زي نسبة الحديد اللي أنت بتدخلها بنفسك. لو خانة فاضية يبقى التطبيق مش بيحسبها. الأرقام دي للتقدير المبدئي بس ومش تصميم إنشائي.", eng: true },
    { q: "هل الأرقام الهندسية في التطبيق نهائية؟", k: "ارقام هندسية تصميم انشائي نهائي كود معيار", a: "لا. أي قيمة جاهزة في التطبيق هي افتراض علشان تبدأ بيه، وكلها قابلة للتعديل ومكتوب جنبها «افتراضي». مفيش رقم يتاخد كتصميم نهائي — لازم مهندس مختص يراجع ويأكد على حسب الكود المعمول بيه في بلدك.", eng: true }
  ];
  var ENG_WORDS = ["حديد", "خرسان", "اساس", "أساس", "عمود", "اعمد", "كمر", "بلاط", "سقف", "حمل", "احمال", "أحمال", "تسليح", "كود", "معيار", "تصميم"];
  function norm(s) { return (s || "").toLowerCase().replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه"); }
  window.openAssistant = function () {
    var old = document.getElementById("assistp"); if (old) old.remove();
    var w = document.createElement("div");
    w.id = "assistp";
    w.style.cssText = "position:fixed;inset:0;z-index:41;background:#111;color:#ddd;overflow:auto;padding:16px;direction:rtl;text-align:right";
    var hd = document.createElement("div");
    hd.style.cssText = "font-size:18px;font-weight:bold;margin-bottom:4px";
    hd.textContent = "المساعد (مصري، اوفلاين)";
    var sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:#9aa;margin-bottom:10px";
    sub.textContent = "بيساعدك تستخدم التطبيق. مش بيحسب ولا بيخترع أرقام هندسية.";
    var q = document.createElement("input");
    q.id = "assistq"; q.type = "search"; q.placeholder = "اكتب سؤالك هنا...";
    q.style.cssText = "width:100%;box-sizing:border-box;min-height:44px;padding:8px 10px;font-size:15px;background:#000;color:#eee;border:1px solid #555;border-radius:8px;margin-bottom:10px";
    var banner = document.createElement("div");
    banner.id = "assistbanner";
    banner.style.cssText = "display:none;font-size:13px;line-height:1.6;color:#ffd479;background:#2a2410;border:1px solid #6b5d1f;border-radius:8px;padding:8px 10px;margin-bottom:10px";
    banner.textContent = BANNER;
    var ans = document.createElement("div");
    ans.id = "assistans";
    ans.style.cssText = "white-space:pre-wrap;font-size:14px;line-height:1.7;background:#181818;border-radius:8px;padding:10px;margin-bottom:10px;display:none";
    var list = document.createElement("div");
    list.id = "assistlist";
    function showTopic(tp) {
      ans.style.display = "block"; ans.textContent = tp.a;
      banner.style.display = tp.eng ? "block" : "none";
    }
    function render(filter) {
      list.textContent = "";
      var nf = norm(filter), hits = [];
      TOPICS.forEach(function (tp) {
        if (!nf || norm(tp.q + " " + tp.k).indexOf(nf) >= 0) hits.push(tp);
      });
      if (nf && ENG_WORDS.some(function (w) { return nf.indexOf(norm(w)) >= 0; })) banner.style.display = "block";
      else if (!nf) banner.style.display = "none";
      if (nf && !hits.length) {
        var none = document.createElement("div");
        none.id = "assistnone";
        none.style.cssText = "font-size:14px;color:#bbb;padding:8px 2px";
        none.textContent = "مش لاقي إجابة للسؤال ده. جرّب كلمة تانية، أو بص على الأسئلة الجاهزة تحت.";
        list.appendChild(none);
        return;
      }
      hits.forEach(function (tp) {
        var b = document.createElement("button");
        b.className = "assisttopic";
        b.style.cssText = "display:block;width:100%;text-align:right;min-height:44px;margin:4px 0;padding:8px 10px;font-size:15px;background:#2b2e33;color:#eee;border:1px solid #444;border-radius:8px";
        b.textContent = tp.q;
        b.onclick = function () { showTopic(tp); };
        list.appendChild(b);
      });
    }
    q.addEventListener("input", function () { ans.style.display = "none"; render(q.value); });
    var cb = document.createElement("button");
    cb.id = "assistclose"; cb.textContent = "قفل";
    cb.style.cssText = "margin-top:14px;padding:10px 24px";
    cb.onclick = function () { w.remove(); };
    w.append(hd, sub, q, banner, ans, list, cb);
    document.body.appendChild(w);
    render("");
    q.focus();
  };
})();
