import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import { requireStatus, requireCondition } from './helpers/privacy.cjs';

/**
 * The free-text terms description is optional: omitted, null, empty or
 * whitespace-only conditions are stored as ''. Structured terms keep their
 * validation, the 4000-character ceiling holds, and non-strings are refused.
 */
describe('Optional exchange terms conditions', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let clock: MutableUtcClock;

  beforeAll(async () => {
    clock = new MutableUtcClock();
    clock.set(Date.now());
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
  });

  afterAll(async () => {
    await owned?.close();
  });

  const service = (extra: Record<string, unknown>) => ({
    assistanceKind: 'SERVICE',
    returnRequired: false,
    plannedStartAt: new Date(Date.now() + 3_600_000).toISOString(),
    dueAt: null,
    ...extra,
  });

  async function propose(swapId: string, payload: Record<string, unknown>) {
    return fx
      .http()
      .post(`/api/swaps/${swapId}/terms`)
      .set('Authorization', await fx.bearer(fx.helper))
      .send(payload);
  }

  async function snapshot(swapId: string, actor = fx.helper) {
    const response = await fx
      .http()
      .get(`/api/swaps/${swapId}`)
      .set('Authorization', await fx.bearer(actor));
    requireStatus(response, 200);
    return response.body as {
      proposedTerms: { version: number; conditions: string } | null;
      terms: { version: number; conditions: string } | null;
      termsHistory: { version: number; conditions: string }[];
    };
  }

  it('accepts empty, whitespace-only, null and omitted conditions as an empty string', async () => {
    const swapId = await fx.createSwap(await fx.createPost(fx.requester.id));
    const blanks: Record<string, unknown>[] = [
      service({ conditions: '' }),
      service({ conditions: '   \n\t ' }),
      service({ conditions: null }),
      service({}),
    ];
    for (const [index, payload] of blanks.entries()) {
      const response = await propose(swapId, payload);
      requireStatus(response, 201);
      const view = await snapshot(swapId);
      requireCondition(
        view.proposedTerms?.version === index + 1 &&
          view.proposedTerms.conditions === '',
        'TERMS_BLANK_SNAPSHOT',
      );
    }
    const stored = await owned.prisma.exchangeTerms.findMany({
      where: { swapId },
      select: { conditions: true },
    });
    requireCondition(
      stored.length === blanks.length &&
        stored.every((row) => row.conditions === ''),
      'TERMS_BLANK_STORED',
    );

    // Acceptance works on a version without free text.
    const accepted = await fx
      .http()
      .post(`/api/swaps/${swapId}/accept`)
      .set('Authorization', await fx.bearer(fx.requester))
      .send({ termsVersion: blanks.length });
    requireStatus(accepted, 201);
    const requesterView = await snapshot(swapId, fx.requester);
    requireCondition(
      requesterView.terms?.version === blanks.length &&
        requesterView.terms.conditions === '' &&
        requesterView.termsHistory.every((row) => row.conditions === ''),
      'TERMS_BLANK_ACCEPTED',
    );
  });

  it('keeps provided conditions and still refuses oversized or non-string input', async () => {
    const swapId = await fx.createSwap(await fx.createPost(fx.requester.id));

    const kept = await propose(swapId, service({ conditions: 'Bring tools.' }));
    requireStatus(kept, 201);
    requireCondition(
      (await snapshot(swapId)).proposedTerms?.conditions === 'Bring tools.',
      'TERMS_TEXT_KEPT',
    );

    for (const conditions of ['x'.repeat(4001), 42, true, ['a'], { a: 1 }]) {
      const refused = await propose(swapId, service({ conditions }));
      requireStatus(refused, 400);
      requireCondition(
        (refused.body as { code?: string }).code ===
          'SWAP_RESOURCE_UNAVAILABLE',
        'TERMS_REFUSED_CODE',
      );
    }
    // Exactly 4000 characters (after trimming) is still allowed.
    requireStatus(
      await propose(swapId, service({ conditions: ` ${'y'.repeat(4000)} ` })),
      201,
    );
    // Structured validation is unchanged: a loan without a due date fails.
    requireStatus(
      await propose(swapId, {
        assistanceKind: 'LOAN',
        returnRequired: true,
        conditions: '',
      }),
      400,
    );
    const count = await owned.prisma.exchangeTerms.count({ where: { swapId } });
    requireCondition(count === 2, 'TERMS_REFUSED_NOT_STORED');
  });

  it('enforces the relaxed database check: empty allowed, over 4000 refused', async () => {
    const swapId = await fx.createSwap(await fx.createPost(fx.requester.id));
    requireStatus(await propose(swapId, service({ conditions: '' })), 201);

    let refusal = '';
    try {
      await owned.prisma.exchangeTerms.create({
        data: {
          swapId,
          version: 2,
          proposerId: fx.helper.id,
          assistanceKind: 'SERVICE',
          returnRequired: false,
          conditions: 'z'.repeat(4001),
        },
      });
    } catch (error) {
      refusal = error instanceof Error ? error.message : String(error);
    }
    requireCondition(
      refusal.includes('w02_valid_assistance_terms'),
      'TERMS_DB_CHECK_CEILING',
    );
  });
});
