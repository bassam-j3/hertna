import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * The searchable four-city neighborhood picker and the loan terms form. The API
 * is mocked: the owned fixtures hold one city, and the server's own rules are
 * covered by the backend suite.
 */

const hood = (n: number, city: string, name: string, lat: number, lng: number) => ({
  id: `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`,
  city,
  name,
  slug: `hood-${n}`,
  centroidLat: lat,
  centroidLng: lng,
});
const MIDAN = hood(1, 'دمشق', 'الميدان', 33.493, 36.297);
const ABU_RUMMANEH = hood(2, 'دمشق', 'أبو رمانة', 33.519, 36.283);
const WAER = hood(3, 'حمص', 'الوعر', 34.738, 36.667);
const ALEPPO_MIDAN = hood(4, 'حلب', 'الميدان', 36.219, 37.165);
const HADER = hood(5, 'حماة', 'الحاضر', 35.137, 36.758);
const HOODS = [HADER, ALEPPO_MIDAN, WAER, ABU_RUMMANEH, MIDAN];

const ME = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'مستخدم اصطناعي',
  avatar: null,
  city: MIDAN.city,
  neighborhood: MIDAN.name,
  phone: null,
  bio: null,
  isVerified: true,
  joinedDate: '2026-01-01T00:00:00.000Z',
  phoneVerified: true,
  status: 'ACTIVE',
  warnings: 0,
  userType: 'user',
  ratingAverage: null,
  ratingCount: 0,
  completedHelpCount: 0,
  role: 'user',
  accountStatus: 'ACTIVE',
  admission: 'ADMITTED',
  neighborhoodId: MIDAN.id,
  capabilities: {
    role: 'user',
    isSuperAdmin: false,
    isCommittee: false,
    committeeNeighborhoodIds: [],
  },
  committeeAssignments: [],
  _count: { posts: 0, givenRatings: 0, receivedRatings: 0 },
};

type Handler = (route: Route) => unknown;

async function mockApi(page: Page, routes: Record<string, Handler> = {}) {
  const all: Record<string, Handler> = {
    'GET /auth/csrf': (route) => route.fulfill({ json: { csrfToken: 'synthetic' } }),
    'GET /auth/me': (route) => route.fulfill({ json: ME }),
    'GET /neighborhoods': (route) => route.fulfill({ json: HOODS }),
    ...routes,
  };
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace(/^\/api/, '');
      const handler = all[`${request.method()} ${path}`];
      if (handler) await handler(route);
      else await route.fulfill({ json: [] });
    },
  );
}

test('the neighborhood picker filters by city and by typed name', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'اطلب مساعدة' }).click();
  const field = page.getByRole('dialog').getByRole('button', { name: /^الحي: / });
  await expect(field).toHaveAttribute('data-value', MIDAN.id);
  await field.click();

  const list = page.getByRole('dialog', { name: 'الحي', exact: true });
  const option = (city: string, name: string) =>
    list.getByRole('region', { name: city }).getByRole('button', { name, exact: true });
  // Opens on the city of the current choice.
  await expect(option('دمشق', 'أبو رمانة')).toBeVisible();
  await expect(option('حلب', 'الميدان')).toHaveCount(0);

  await list.getByRole('button', { name: 'حمص', exact: true }).click();
  await expect(option('حمص', 'الوعر')).toBeVisible();
  await expect(option('دمشق', 'الميدان')).toHaveCount(0);

  await list.getByRole('button', { name: 'كل المدن' }).click();
  await expect(list.getByRole('heading', { level: 3 })).toHaveText([
    'دمشق',
    'حمص',
    'حلب',
    'حماة',
  ]);

  // Typing searches every city and forgives أ/ا and ة/ه.
  const search = list.getByLabel('ابحث عن حي');
  await search.fill('الميدان');
  await expect(option('دمشق', 'الميدان')).toBeVisible();
  await expect(option('حلب', 'الميدان')).toBeVisible();
  await expect(option('حمص', 'الوعر')).toHaveCount(0);
  await search.fill('غير موجود');
  await expect(list.getByRole('status')).toHaveText('لا يوجد حي بهذا الاسم.');
  await search.fill('ابو رمانه');
  await option('دمشق', 'أبو رمانة').click();
  await expect(list).toHaveCount(0);
  await expect(field).toHaveAttribute('data-value', ABU_RUMMANEH.id);

  // Escape closes only the list, not the form being filled in.
  await field.click();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(field).toBeVisible();
});

for (const type of ['LOAN', 'SERVICE', null] as const) {
  test(`terms form for a request of type ${type ?? 'not stated'}`, async ({ page }) => {
    const swap = {
      id: '55555555-5555-4555-8555-555555555555',
      title: 'سلم خشبي',
      assistanceType: type,
      status: 'PENDING',
      version: 1,
      myRole: 'helper',
      counterpart: { alias: 'requester' },
      terms: null,
      proposedTerms: null,
      caseHold: false,
      confirmationState: { handover: [], fulfillment: [] },
      allowedActions: ['proposeTerms'],
      termsHistory: [],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
    };
    let sent: Record<string, unknown> | undefined;
    await mockApi(page, {
      'GET /swaps/my-swaps': (route) =>
        route.fulfill({ json: { asLender: [swap], asBorrower: [] } }),
      [`POST /swaps/${swap.id}/terms`]: (route) => {
        sent = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({ status: 201, json: swap });
      },
    });
    await page.goto(`/swaps?swap=${swap.id}`);
    await page.getByRole('button', { name: /^أساعد فيها/ }).click();
    const card = page.locator(`[data-swap-id="${swap.id}"]`);
    await card.getByRole('button', { name: 'اقتراح شروط', exact: true }).click();

    const locked = card.getByTestId('locked-assistance-type');
    const due = card.getByLabel(/^موعد الإعادة/);
    if (type === null) {
      await expect(locked).toHaveCount(0);
      await expect(card.getByRole('combobox')).toBeVisible();
      return;
    }
    await expect(locked).toContainText(type === 'LOAN' ? 'إعارة' : 'خدمة');
    await expect(card.getByRole('combobox')).toHaveCount(0);
    await expect(due).toHaveCount(type === 'LOAN' ? 1 : 0);
    if (type === 'LOAN') await due.fill('2099-01-01T10:00');
    await card.getByLabel('الشروط', { exact: true }).fill('شروط اصطناعية');
    await card.getByRole('button', { name: 'إرسال المقترح' }).click();
    await expect.poll(() => sent).toMatchObject({
      assistanceKind: type,
      returnRequired: type === 'LOAN',
    });
    expect(Boolean(sent?.dueAt)).toBe(type === 'LOAN');
  });
}
