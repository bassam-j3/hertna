import { expect, test, type Page, type Route } from '@playwright/test';

/** Dispute freeze, received ratings and self-review, with the API mocked. */

const HOOD = '11111111-1111-4111-8111-111111111111';

function profile(role: 'user' | 'committee', patch: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'مستخدم اصطناعي',
    avatar: null,
    city: 'دمشق',
    neighborhood: 'حي تجريبي',
    phone: null,
    bio: null,
    isVerified: true,
    joinedDate: '2026-01-01T00:00:00.000Z',
    phoneVerified: true,
    status: 'ACTIVE',
    warnings: 0,
    userType: role,
    ratingAverage: null,
    ratingCount: 0,
    completedHelpCount: 0,
    role,
    accountStatus: 'ACTIVE',
    admission: 'ADMITTED',
    neighborhoodId: HOOD,
    capabilities: {
      role,
      isSuperAdmin: false,
      isCommittee: role === 'committee',
      committeeNeighborhoodIds: role === 'committee' ? [HOOD] : [],
    },
    committeeAssignments: [],
    _count: { posts: 0, givenRatings: 0, receivedRatings: 0 },
    ...patch,
  };
}

function swap(patch: Record<string, unknown>) {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    title: 'سلّم معدني',
    status: 'ACCEPTED',
    version: 3,
    myRole: 'requester',
    counterpart: { alias: 'helper' },
    terms: {
      version: 1,
      assistanceKind: 'DONATION',
      returnRequired: false,
      plannedStartAt: null,
      dueAt: null,
      conditions: 'شروط اصطناعية',
    },
    proposedTerms: null,
    confirmationState: { handover: [], fulfillment: [] },
    caseHold: false,
    openCaseId: null,
    ratings: { received: null, given: null },
    allowedActions: [],
    termsHistory: [],
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    ...patch,
  };
}

async function mockApi(page: Page, routes: Record<string, (route: Route) => unknown>) {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^\/api/, '');
      const handler = routes[`${route.request().method()} ${path}`];
      if (handler) await handler(route);
      else if (path === '/auth/csrf') await route.fulfill({ json: { csrfToken: 'synthetic' } });
      else if (path === '/auth/me') await route.fulfill({ json: profile('user') });
      else await route.fulfill({ json: [] });
    },
  );
}

async function openSwap(page: Page) {
  await page.goto('/swaps');
  const card = page.getByTestId('swap-card');
  await card.getByRole('button').first().click();
  return card;
}

for (const [kind, status, action] of [
  ['DONATION', 'ACCEPTED', 'handover'],
  ['LOAN', 'ACTIVE', 'fulfillment'],
]) {
  test(`an open dispute freezes the ${action} step of a ${kind}`, async ({ page }) => {
    const base = swap({ status });
    const terms = { ...base.terms, assistanceKind: kind, returnRequired: kind === 'LOAN' };
    let held = true;
    await mockApi(page, {
      'GET /swaps/my-swaps': (route) =>
        route.fulfill({
          json: {
            asLender: [],
            asBorrower: [
              {
                ...base,
                terms,
                caseHold: held,
                openCaseId: held ? '88888888-8888-4888-8888-888888888888' : null,
                // An older server may still list the frozen action.
                allowedActions: [action, 'cancel'],
              },
            ],
          },
        }),
    });
    const step = action === 'handover' ? 'تأكيد التسليم' : 'تأكيد الإرجاع';
    let card = await openSwap(page);
    await expect(card.getByTestId('swap-frozen')).toHaveText(
      'التبادل مجمّد مؤقتاً لوجود نزاع مفتوح بانتظار قرار اللجنة',
    );
    for (const name of [step, 'إلغاء التبادل', 'فتح قضية']) {
      await expect(card.getByRole('button', { name })).toHaveCount(0);
    }
    await expect(card.getByRole('button', { name: 'عرض النزاع المفتوح' })).toBeVisible();
    await expect(page.getByText('تأكيد الإنجاز')).toHaveCount(0);

    held = false;
    card = await openSwap(page);
    await expect(card.getByRole('button', { name: step })).toBeVisible();
    await expect(card.getByTestId('swap-frozen')).toHaveCount(0);
  });
}

test('ratings show on the exchange and the own numbers refresh', async ({ page }) => {
  let given: object | null = null;
  await mockApi(page, {
    'GET /auth/me': (route) =>
      route.fulfill({
        json: profile('user', given ? { ratingAverage: 4, ratingCount: 1 } : {}),
      }),
    'GET /swaps/my-swaps': (route) =>
      route.fulfill({
        json: {
          asLender: [],
          asBorrower: [
            swap({
              status: 'COMPLETED',
              ratings: {
                received: {
                  rating: 4,
                  comment: 'جار متعاون',
                  createdAt: '2026-12-21T09:00:00.000Z',
                },
                given,
              },
            }),
          ],
        },
      }),
    'POST /ratings': (route) => {
      given = { rating: 5, comment: null, createdAt: '2026-12-21T10:00:00.000Z' };
      return route.fulfill({ status: 201, json: { id: 'r1' } });
    },
  });
  const card = await openSwap(page);
  await expect(card.getByTestId('rating-received')).toContainText('4 من 5');
  await expect(card.getByTestId('rating-received')).toContainText('جار متعاون');
  await expect(page.getByText('4.0 من 5')).toHaveCount(0);

  await card.getByRole('button', { name: 'تقييم الطرف الآخر' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ التقييم' }).click();
  await expect(card.getByTestId('rating-given')).toContainText('5 من 5');
  await expect(card.getByRole('button', { name: 'تقييم الطرف الآخر' })).toHaveCount(0);
  await expect(page.getByText('4.0 من 5')).toBeVisible();
});

test('the creator of an initiative is told who must review it', async ({ page }) => {
  const row = (id: string, title: string, organizedByMe: boolean) => ({
    id,
    title,
    description: 'وصف اصطناعي.',
    category: 'GENERAL',
    categoryLabel: 'عام',
    date: '2026-12-30',
    time: '10:00',
    status: 'UPCOMING',
    moderationStatus: 'PENDING',
    version: 1,
    materialRevision: 1,
    maxParticipants: null,
    neighborhoodId: HOOD,
    participantCount: 0,
    organizedByMe,
  });
  await mockApi(page, {
    'GET /auth/me': (route) => route.fulfill({ json: profile('committee') }),
    'GET /initiatives': (route) =>
      route.fulfill({
        json: [row('i1', 'معرض تبادل الكتب', true), row('i2', 'ورشة خياطة', false)],
      }),
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'مراجعة المبادرات' }).click();
  const mine = page.getByRole('article').filter({ hasText: 'معرض تبادل الكتب' });
  await expect(mine).toContainText(
    'لا يمكنك الموافقة على مبادرة قمت بإنشائها بنفسك؛ يجب أن يوافق عليها عضو لجنة آخر أو مدير النظام',
  );
  await expect(mine.getByRole('button')).toHaveCount(0);
  const other = page.getByRole('article').filter({ hasText: 'ورشة خياطة' });
  await expect(other.getByRole('button', { name: 'اعتماد' })).toBeVisible();
});
