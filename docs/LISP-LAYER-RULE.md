# LISP layer-selection rule (recorded before the LISP work starts)

Owner's requirement, delivered verbatim via main on 2026-12-12 11:41:

> قبل تشغيل أي روتين LISP، التطبيق يعرض خطوة اختيار الطبقات. يقدر يعلّم أو يشيل
> علامة طبقة طبقة، وفيه زر "تحديد الكل". الروتين يشتغل على الطبقات المختارة بس،
> والطبقة اللي شال علامتها متتلمسش. ولو الروتين ينشئ عناصر، تنزل على طبقة يشوفها
> ويقدر يختارها في نفس الخطوة.

## Rules for the implementation (binding)

1. Every LISP run opens a layer-selection step BEFORE the routine executes.
2. The step lists every layer in the drawing; each one can be ticked or unticked.
3. There is a "select all" control, and a matching "clear all" so the state is reversible.
4. The routine touches only the ticked layers. An unticked layer must be byte-identical
   after the run: no new entities, no deleted entities, no changed properties.
5. No silent all-layers default. The selection is always visible before execution; the
   run button states how many layers it will act on.
6. Entities the routine creates land on a layer that is visible in that same step and
   can be chosen there (a target-layer field, defaulting to the current layer).
7. The layer list in the step shows real state from the drawing: name, colour, on/off,
   frozen, locked, entity count. Locked layers are listed and unticked by default.
8. A test must prove rule 4 with a fixture that has at least two layers: one ticked,
   one unticked, and assert the unticked layer's entity list and properties are unchanged.

Not implemented yet. This file is the rule the LISP build will be held to.
