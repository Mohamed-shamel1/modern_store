# Prisma Seed Foundation (`prisma/seed/`)

Per **ERP-19** and **FR-DAT-01**, database seeds (introduced in Phase 02 / Phase 04) may initialize:

- Default category taxonomy derived from Modern Store's product lines (ضواغط هواء جاهزة، ضواغط هواء مجمعة، رؤوس كمبروسر، مواتير كهربائية، خزانات هواء وفوم، قطع غيار ميكانيكية للضواغط، سيور وخراطيم ووصلات، طلمبات ومعدات غسيل، عدد وأدوات تفصيل السيارات، مواد ومستلزمات تنظيف، خدمات صيانة وتجميع).
- Logical storage locations (المعرض، المخزن الرئيسي، ورشة الصيانة والتجميع).
- Bootstrap Owner account (`PIN: 1234` with `mustChangePin = true`).

**STRICT PROHIBITION:** Never seed fabricated product quantities, purchase costs, selling prices, or customer/supplier balances.
