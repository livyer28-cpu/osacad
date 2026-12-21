/* geomsg.js - the geometry engine (geomod.js) refuses in Arabic sentences. This module carries the same
   refusal in English and French for the other two languages, and cleans the Arabic sentence for the
   Arabic screen: the app's own terms instead of the engine's, and no Latin word left in an Arabic line. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Geomsg = factory();
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var T = {
    "نقطة الاختيار تقع على حد فاصل بين جزأين؛ اختر نقطة داخل الجزء المطلوب قصه.": ["the pick point sits on the boundary between two pieces; pick a point inside the piece you want to trim.", "le point de sélection est sur la limite entre deux morceaux ; choisissez un point à l'intérieur du morceau à découper."],
    "أحد الخطين يبدأ من نقطة التقاطع فلا يصلح للشامفر.": ["one of the two lines starts at the intersection point, so it cannot be chamfered.", "l'une des deux lignes part du point d'intersection, elle ne peut donc pas être chanfreinée."],
    "أحد الخطين يبدأ من نقطة التقاطع فلا يصلح للفيلت.": ["one of the two lines starts at the intersection point, so it cannot be filleted.", "l'une des deux lignes part du point d'intersection, elle ne peut donc pas être raccordée."],
    "الأوفست مستحيل: المسافة تجعل نصف القطر صفرًا أو سالبًا.": ["offset impossible: the distance makes the radius zero or negative.", "décalage impossible : la distance rend le rayon nul ou négatif."],
    "الأوفست مستحيل: نصف قطر أحد أقواس البولي لاين يصبح صفرًا أو يقلب اتجاهه.": ["offset impossible: the radius of one of the polyline arcs becomes zero or flips direction.", "décalage impossible : le rayon d'un des arcs de la polyligne devient nul ou change de sens."],
    "البولي لاين لا يحتوي أضلاعًا صالحة.": ["the polyline has no usable sides.", "la polyligne n'a aucun côté exploitable."],
    "البولي لاين يحتوي ضلعًا بطول صفر لا يمكن أوفسته.": ["the polyline has a zero-length side that cannot be offset.", "la polyligne a un côté de longueur nulle qui ne peut pas être décalé."],
    "التمديد مدعوم للخط LINE فقط وبمدخلات صحيحة.": ["extend works on a line only, with valid input.", "la prolongation ne s'applique qu'à une ligne, avec des données valides."],
    "التمديد مدعوم للخط LINE وللقوس ARC وللبولي لاين المفتوحة فقط.": ["extend works on a line, an arc and an open polyline only.", "la prolongation ne s'applique qu'à une ligne, un arc et une polyligne ouverte."],
    "التمديد يجعل القوس دائرة كاملة أو صفريًا، وهو غير ممثل كقوس.": ["extending would make the arc a full circle or zero-length, which an arc cannot represent.", "la prolongation rendrait l'arc un cercle complet ou de longueur nulle, ce qu'un arc ne peut pas représenter."],
    "التمديد يحوّل الضلع القوسي إلى دائرة كاملة، وهو غير ممثل.": ["extending turns the arc side into a full circle, which cannot be represented.", "la prolongation transforme le côté en arc en un cercle complet, non représentable."],
    "الخط بطول صفر لا يصلح للفيلت.": ["a zero-length line cannot be filleted.", "une ligne de longueur nulle ne peut pas être raccordée."],
    "الخطان متوازيان أو غير صالحين للشامفر.": ["the two lines are parallel or cannot be chamfered.", "les deux lignes sont parallèles ou ne peuvent pas être chanfreinées."],
    "الخطان متوازيان أو لا يصلحان للفيلت.": ["the two lines are parallel or cannot be filleted.", "les deux lignes sont parallèles ou ne peuvent pas être raccordées."],
    "الشامفر مدعوم بين خطين وبمسافتين غير سالبتين.": ["chamfer works between two lines, with two non-negative distances.", "le chanfrein s'applique entre deux lignes, avec deux distances non négatives."],
    "الضلع الطرفي القوسي غير صالح للتمديد.": ["the end side, which is an arc, is not valid for extending.", "le côté d'extrémité, qui est un arc, n'est pas valide pour la prolongation."],
    "الضلع الطرفي بطول صفر ولا يمكن تمديده.": ["the end side has zero length and cannot be extended.", "le côté d'extrémité a une longueur nulle et ne peut pas être prolongé."],
    "الفيلت مدعوم بين خطين أو بين خط وقوس أو بين قوسين فقط.": ["fillet works between two lines, a line and an arc, or two arcs only.", "le raccord ne s'applique qu'entre deux lignes, une ligne et un arc, ou deux arcs."],
    "الفيلت يجعل أحد القوسين صفري الطول.": ["the fillet would leave one of the two arcs with zero length.", "le raccord rendrait l'un des deux arcs de longueur nulle."],
    "الفيلت يجعل الخط صفري الطول.": ["the fillet would leave the line with zero length.", "le raccord rendrait la ligne de longueur nulle."],
    "الفيلت يجعل القوس صفري الطول.": ["the fillet would leave the arc with zero length.", "le raccord rendrait l'arc de longueur nulle."],
    "القص مدعوم للخط LINE وللقوس ARC فقط.": ["trim works on a line and an arc only.", "l'ajustement ne s'applique qu'à une ligne et un arc."],
    "القوس بطول صفر ولا يمكن قصه.": ["the arc has zero length and cannot be trimmed.", "l'arc a une longueur nulle et ne peut pas être ajusté."],
    "القوسان متحدا المركز ولا يمكن فيلتهما.": ["the two arcs are concentric and cannot be filleted.", "les deux arcs sont concentriques et ne peuvent pas être raccordés."],
    "المسافة أو الكيان غير صحيح.": ["the distance or the object is not valid.", "la distance ou l'objet n'est pas valide."],
    "تعذر إيجاد تقاطع بين ضلعي الأوفست المتتاليين عند الرأس ": ["no intersection could be found between the consecutive offset sides at vertex ", "aucune intersection trouvée entre les côtés décalés consécutifs au sommet "],
    "تعذر بناء قوس الفيلت.": ["the fillet arc could not be built.", "l'arc de raccord n'a pas pu être construit."],
    "تعذر تحديد منصف الزاوية للفيلت.": ["the angle bisector for the fillet could not be determined.", "la bissectrice de l'angle pour le raccord n'a pas pu être déterminée."],
    "تعذر حساب bulge الضلع ": ["the bulge of side ", "le bulge du côté "],
    "زاوية التقاطع لا تسمح بإنشاء فيلت.": ["the angle between them does not allow a fillet.", "l'angle entre eux ne permet pas un raccord."],
    "طول الخط يساوي صفرًا.": ["the line has zero length.", "la ligne a une longueur nulle."],
    "البولي لاين يحتوي ضلعًا بطول صفر ولا يمكن قصه.": ["the polyline has a zero-length side and cannot be trimmed.", "la polyligne a un côté de longueur nulle et ne peut pas être ajustée."],
    "لم يتم تحديد ضلع البولي لاين تحت نقطة الاختيار.": ["the side of the polyline under the pick point could not be determined.", "le côté de la polyligne sous le point de sélection n'a pas pu être déterminé."],
    "لم يتم العثور على تقاطع يقص البولي لاين.": ["no intersection was found to trim the polyline.", "aucune intersection n'a été trouvée pour ajuster la polyligne."],
    "القص سيزيل البولي لاين بالكامل؛ أضف تقاطعًا آخر لتحديد الجزء المطلوب قصه.": ["the trim would remove the whole polyline; add another intersection to mark the piece to remove.", "l'ajustement supprimerait toute la polyligne ; ajoutez une autre intersection pour délimiter le morceau à retirer."],
    "لا يمكن تمديد بولي لاين مقفولة؛ افتحها أولًا.": ["a closed polyline cannot be extended; open it first.", "une polyligne fermée ne peut pas être prolongée ; ouvrez-la d'abord."],
    "لا يوجد تقاطع أمام الطرف المختار لتمديد البولي لاين.": ["no intersection ahead of the chosen end to extend the polyline.", "aucune intersection devant l'extrémité choisie pour prolonger la polyligne."],
    "لا يوجد تقاطع أمام الطرف المختار لتمديد الضلع القوسي.": ["no intersection ahead of the chosen end to extend the arc side.", "aucune intersection devant l'extrémité choisie pour prolonger le côté en arc."],
    "لا يوجد تقاطع أمام الطرف المختار لتمديد القوس.": ["no intersection ahead of the chosen end to extend the arc.", "aucune intersection devant l'extrémité choisie pour prolonger l'arc."],
    "لا يوجد تقاطع أمام الطرف المطلوب تمديده.": ["no intersection ahead of the end you want to extend.", "aucune intersection devant l'extrémité à prolonger."],
    "لا يوجد تقاطع بين دائرة القوس والحدود المعطاة.": ["the circle of the arc does not meet the given boundaries.", "le cercle de l'arc ne rencontre pas les limites données."],
    "لا يوجد تقاطع بين قوس الضلع الطرفي والحدود المعطاة.": ["the arc of the end side does not meet the given boundaries.", "l'arc du côté d'extrémité ne rencontre pas les limites données."],
    "لا يوجد فيلت صالح: نقاط التماس تقع خارج امتداد الخط أو خارج مدى القوس.": ["no valid fillet: the tangent points fall beyond the line or outside the arc.", "pas de raccord valide : les points de tangence tombent au-delà de la ligne ou hors de l'arc."],
    "لا يوجد فيلت صالح: نقاط التماس تقع خارج مدى أحد القوسين.": ["no valid fillet: the tangent points fall outside one of the two arcs.", "pas de raccord valide : les points de tangence tombent hors de l'un des deux arcs."],
    "لا يوجد مركز فيلت يلامس الخط والقوس بهذا النصف قطر.": ["no fillet centre touches the line and the arc with this radius.", "aucun centre de raccord ne touche la ligne et l'arc avec ce rayon."],
    "لا يوجد مركز فيلت يلامس القوسين بهذا النصف قطر.": ["no fillet centre touches both arcs with this radius.", "aucun centre de raccord ne touche les deux arcs avec ce rayon."],
    "لم يتم العثور على تقاطع يقسم الخط إلى جزء قابل للقص.": ["no intersection was found that divides the line into a part that can be trimmed.", "aucune intersection ne divise la ligne en une partie ajustable."],
    "لم يتم العثور على تقاطع يقسم القوس إلى جزء قابل للقص.": ["no intersection was found that divides the arc into a part that can be trimmed.", "aucune intersection ne divise l'arc en une partie ajustable."],
    "مدخلات التمديد غير صحيحة.": ["the extend input is not valid.", "les données de prolongation ne sont pas valides."],
    "مدخلات القص غير صحيحة.": ["the trim input is not valid.", "les données d'ajustement ne sont pas valides."],
    "ناتج الأوفست يحتوي نقطة غير صالحة.": ["the offset result contains an invalid point.", "le résultat du décalage contient un point invalide."],
    "نصف قطر الفيلت يجب أن يكون موجبًا والكيانات صحيحة.": ["the fillet radius must be positive and the objects valid.", "le rayon du raccord doit être positif et les objets valides."],
    "نقطة الاختيار تحدد القوس بأكمله ولا يتبقى جزء قابل للقص.": ["the pick point covers the whole arc and no part is left to trim.", "le point de sélection couvre tout l'arc et il ne reste aucune partie à ajuster."],
    "نقطة الاختيار خارج الخط.": ["the pick point is outside the line.", "le point de sélection est hors de la ligne."],
    "نقطة الاختيار خارج مدى القوس.": ["the pick point is outside the arc.", "le point de sélection est hors de l'arc."],
    "نوع الكيان غير مدعوم في الأوفست.": ["this kind of object is not supported in offset.", "ce type d'objet n'est pas pris en charge dans le décalage."]
  };
  /* longest key first, so a key that is the start of another one never wins */
  var K = Object.keys(T).sort(function (a, b) { return b.length - a.length; });
  function why(ar) {
    var s = String(ar == null ? "" : ar);
    if (T[s]) return T[s].slice();
    for (var i = 0; i < K.length; i++) if (s.indexOf(K[i]) === 0) return [T[K[i]][0] + s.slice(K[i].length), T[K[i]][1] + s.slice(K[i].length)];
    return null;
  }
  /* the app's own Arabic terms, and no Latin word inside an Arabic sentence */
  var AR = [[" LINE", ""], [" ARC", ""], ["bulge", "انتفاخ"], ["أوفست", "إزاحة"], ["فيلت", "تقويس"], ["شامفر", "شطف"]];
  function ar(ar0) {
    var s = String(ar0 == null ? "" : ar0);
    for (var i = 0; i < AR.length; i++) s = s.split(AR[i][0]).join(AR[i][1]);
    return s;
  }
  return { why: why, ar: ar, table: T };
}));
