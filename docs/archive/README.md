# Archive — pre-pilot documents (أرشيف وثائق ما قبل التجربة)

**العربية:** هذه الوثائق كُتبت قبل اعتماد مواصفات التجربة التشغيلية (A1-A40). هي محفوظة كمرجع تاريخي للأطروحة فقط، ولا تصف سلوك النظام الحالي. المرجع المعتمد هو [`docs/PILOT_SPEC.md`](../PILOT_SPEC.md).

**English:** These documents predate the approved pilot specification (A1-A40, consolidated 2026-10-29). They are kept for thesis history only and are **not** authoritative. Where they disagree with the current documents, the current documents win.

| Archived file | What it was | Superseded by |
| --- | --- | --- |
| [SPEC.md](SPEC.md) | Feature-parity and hardening spec (Q1-Q10 grill). Mock Super Admin credentials were removed and replaced with `[removed]`. | [PILOT_SPEC.md](../PILOT_SPEC.md), [PILOT_DECISIONS.md](../PILOT_DECISIONS.md) |
| [FUNCTIONAL_SPECIFICATION.md](FUNCTIONAL_SPECIFICATION.md) | Functional module specification | [PILOT_SPEC.md](../PILOT_SPEC.md) |
| [TECHNICAL_SPECIFICATION.md](TECHNICAL_SPECIFICATION.md) | System/technical requirements | [PILOT_SPEC.md](../PILOT_SPEC.md), [ADRs](../adr/) |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Functional/non-functional requirements list | [PILOT_SPEC.md](../PILOT_SPEC.md) |
| [ERD.md](ERD.md) | Early entity-relationship diagram | `backend/prisma/schema.prisma` (source of truth) |
| [MINDMAP.md](MINDMAP.md) | Early architecture mind map | [THESIS_CODE_GUIDE.md](../THESIS_CODE_GUIDE.md) |

Known ways these documents are out of date: they describe Supabase storage (replaced by private Cloudflare R2 through the API, ADR-0003), offers and open sign-up (the pilot is request-only with invitation-based admission), device GPS distances (the pilot uses neighborhood-centroid distance bands), and mock/preset logins (removed).

Do not edit these files except to remove sensitive data. Terminology lives in [`CONTEXT.md`](../../CONTEXT.md).
