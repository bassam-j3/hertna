import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Browser-only rules of the staff recovery queue and the initiative venue. The
 * API is mocked here: the server's own scoping is covered by the backend E2E
 * suite, and these states cannot all be produced by the owned fixtures.
 */

const HOOD = {
  id: '11111111-1111-4111-8111-111111111111',
  city: 'دمشق',
  name: 'حي تجريبي',
  slug: 'test-hood',
  centroidLat: 33.5,
  centroidLng: 36.29,
};

function profile(role: 'user' | 'committee' | 'super_admin') {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'مستخدم اصطناعي',
    avatar: null,
    city: HOOD.city,
    neighborhood: HOOD.name,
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
    neighborhoodId: HOOD.id,
    capabilities: {
      role,
      isSuperAdmin: role === 'super_admin',
      isCommittee: role !== 'user',
      committeeNeighborhoodIds: role === 'committee' ? [HOOD.id] : [],
    },
    committeeAssignments: [],
    _count: { posts: 0, givenRatings: 0, receivedRatings: 0 },
  };
}

function recoveryCase(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    purpose: 'RECOVERY',
    mode: 'REGISTERED_PHONE',
    status: 'OPEN',
    subjectUserId: '33333333-3333-4333-8333-333333333333',
    subjectAuthVersion: 1,
    normalizedPhone: '+963900000001',
    newNormalizedPhone: null,
    neighborhoodId: HOOD.id,
    createdAt: '2026-12-20T09:00:00.000Z',
    expiresAt: '2099-01-01T00:00:00.000Z',
    authorizedAt: null,
    verifiedAt: null,
    consumedAt: null,
    revokedAt: null,
    revocationReason: null,
    ...patch,
  };
}

const CLOSED_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const OPEN_ID = '1a2b3c4d-0000-4000-8000-000000000002';
const CHANGE_ID = '9f8e7d6c-0000-4000-8000-000000000003';
const LATER_ID = 'bbbbbbbb-0000-4000-8000-000000000004';

const WITNESSES = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'أم سامر',
    phone: '+963900000011',
    relationshipFrom: '2026-10-01T09:00:30.000Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444445',
    name: 'أبو ياسين',
    phone: '+963900000012',
    relationshipFrom: '2026-10-02T09:00:30.000Z',
  },
];

type Handler = (route: Route) => unknown;

/** Serves `routes` (keyed "METHOD /path") and empty lists for other reads. */
async function mockApi(
  page: Page,
  role: 'user' | 'committee' | 'super_admin',
  routes: Record<string, Handler>,
) {
  const all: Record<string, Handler> = {
    'GET /auth/csrf': (route) => route.fulfill({ json: { csrfToken: 'synthetic' } }),
    'GET /auth/me': (route) => route.fulfill({ json: profile(role) }),
    'GET /neighborhoods': (route) => route.fulfill({ json: [HOOD] }),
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

async function openRecoveries(page: Page) {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'الاسترداد وتغيير الهاتف' }).click();
}

const cases = (page: Page) => page.getByTestId('recovery-case');
const caseCard = (page: Page, id: string) => page.locator(`[data-case-id="${id}"]`);

test.describe('Staff recovery queue', () => {
  test('committee members see their cases read-only, pending first', async ({ page }) => {
    await mockApi(page, 'committee', {
      'GET /admin/recoveries': (route) =>
        route.fulfill({
          json: [
            recoveryCase(CLOSED_ID, {
              status: 'CONSUMED',
              consumedAt: '2026-12-21T09:00:00.000Z',
            }),
            recoveryCase(OPEN_ID),
            recoveryCase(CHANGE_ID, {
              mode: 'PHONE_CHANGE',
              status: 'VERIFIED',
              newNormalizedPhone: '+963900000002',
            }),
          ],
        }),
    });
    await openRecoveries(page);

    await expect(cases(page)).toHaveCount(3);
    const order = await cases(page).evaluateAll((rows) =>
      rows.map((row) => row.getAttribute('data-case-id')),
    );
    expect(order).toEqual([OPEN_ID, CHANGE_ID, CLOSED_ID]);

    const open = caseCard(page, OPEN_ID);
    await expect(open).toContainText('المرجع: 1A2B3C4D');
    await expect(open).toContainText(HOOD.name);
    await expect(open).toContainText('أُنشئت:');

    await expect(page.getByText('تتولى إدارة النظام التحقق والاعتماد')).toBeVisible();
    await expect(cases(page).getByRole('button')).toHaveCount(0);
    await expect(cases(page).getByRole('textbox')).toHaveCount(0);
    await expect(cases(page).getByRole('checkbox')).toHaveCount(0);

    // Users and tickets stay with system administration.
    await expect(page.getByRole('tab', { name: 'المستخدمون' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'تذاكر الدعم' })).toHaveCount(0);
  });

  test('a super admin is warned that the new number is taken and keeps the approval flow', async ({
    page,
  }) => {
    const change = {
      mode: 'PHONE_CHANGE',
      newNormalizedPhone: '+963900000002',
    };
    await mockApi(page, 'super_admin', {
      'GET /admin/recoveries': (route) =>
        route.fulfill({
          json: [
            recoveryCase(CHANGE_ID, { ...change, newPhoneInUse: true }),
            recoveryCase(OPEN_ID, { ...change, newPhoneInUse: false }),
          ],
        }),
    });
    await openRecoveries(page);

    const warning = 'الرقم الجديد المطلوب مرتبط بحساب آخر';
    await expect(caseCard(page, CHANGE_ID)).toContainText(warning);
    await expect(caseCard(page, OPEN_ID)).toBeVisible();
    await expect(caseCard(page, OPEN_ID)).not.toContainText(warning);
    await expect(
      caseCard(page, OPEN_ID).getByRole('button', {
        name: 'اعتماد الاسترداد وإصدار رمز الإعداد',
      }),
    ).toBeEnabled();
  });

  test('an approval refused for a taken number names the reason', async ({ page }) => {
    await mockApi(page, 'super_admin', {
      'GET /admin/recoveries': (route) =>
        route.fulfill({ json: [recoveryCase(OPEN_ID, { mode: 'LOST_PHONE' })] }),
      [`GET /admin/recoveries/${OPEN_ID}/witnesses`]: (route) =>
        route.fulfill({ json: WITNESSES }),
      [`POST /admin/recoveries/${OPEN_ID}/authorize`]: (route) =>
        route.fulfill({
          status: 409,
          json: { statusCode: 409, message: 'RECOVERY_CONFLICT', detail: 'NEW_PHONE_IN_USE' },
        }),
    });
    await openRecoveries(page);
    const card = caseCard(page, OPEN_ID);
    await card.getByLabel('الشاهد من سكان الحي').selectOption(WITNESSES[0].id);
    await card.getByLabel('مرجع التوكيل').fill('مرجع اصطناعي');
    await card.getByLabel('تاريخ العلاقة السابقة').fill('2026-01-01T10:00');
    await card.getByRole('button', { name: 'اعتماد الاسترداد وإصدار رمز الإعداد' }).click();
    await expect(card.getByRole('alert')).toContainText('رقم الهاتف الجديد مرتبط بحساب آخر');
  });

  test('the card leads with the account holder and offers witnesses by name', async ({
    page,
  }) => {
    let sent: Record<string, unknown> | null = null;
    await mockApi(page, 'super_admin', {
      'GET /admin/recoveries': (route) =>
        route.fulfill({
          json: [
            recoveryCase(OPEN_ID, {
              mode: 'LOST_PHONE',
              subjectName: 'أبو خالد',
              normalizedPhone: '+963925711909',
            }),
          ],
        }),
      [`GET /admin/recoveries/${OPEN_ID}/witnesses`]: (route) =>
        route.fulfill({ json: WITNESSES }),
      [`POST /admin/recoveries/${OPEN_ID}/authorize`]: (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ status: 201, json: { setupToken: 'synthetic-setup' } });
      },
    });
    await openRecoveries(page);
    const card = caseCard(page, OPEN_ID);
    await expect(card.getByTestId('recovery-subject')).toHaveText('أبو خالد • +963925711909');

    // Plain Arabic fields; nobody types an identifier.
    await expect(card.getByText('UUID')).toHaveCount(0);
    await expect(card.getByText('وقت توثيق هاتف الشاهد')).toHaveCount(0);
    await expect(card).toContainText('رقم المحضر أو التوثيق الصادر عن لجنة الحي');
    await expect(card).toContainText('تاريخ معرفة الشاهد بصاحب الحساب أو أول تعامل موثّق');

    const witness = card.getByLabel('الشاهد من سكان الحي');
    await expect(witness.locator('option')).toHaveText([
      'اختر الشاهد',
      'أم سامر — +963900000011',
      'أبو ياسين — +963900000012',
    ]);
    const search = card.getByLabel('ابحث عن شاهد بالاسم أو الهاتف');
    await search.fill('ياسين');
    await expect(witness.locator('option')).toHaveCount(2);
    await witness.selectOption({ label: 'أبو ياسين — +963900000012' });
    await search.fill('لا أحد');
    await expect(witness).toHaveValue(WITNESSES[1].id);
    await expect(card).toContainText('المقبول: من');

    await card.getByLabel('مرجع التوكيل').fill('محضر 12');
    await card.getByLabel('تاريخ العلاقة السابقة').fill('2026-11-01T10:00');
    await card.getByRole('button', { name: 'اعتماد الاسترداد وإصدار رمز الإعداد' }).click();
    await expect(card).toContainText('synthetic-setup');
    expect(sent).toMatchObject({
      attestorId: WITNESSES[1].id,
      attestationReference: 'محضر 12',
    });
    expect(sent).not.toHaveProperty('attestorPhoneVerifiedAt');
  });

  test('a case with no eligible witness says so', async ({ page }) => {
    await mockApi(page, 'super_admin', {
      'GET /admin/recoveries': (route) =>
        route.fulfill({ json: [recoveryCase(OPEN_ID, { mode: 'LOST_PHONE' })] }),
    });
    await openRecoveries(page);
    await expect(caseCard(page, OPEN_ID).getByTestId('no-witnesses')).toContainText(
      'لا يوجد ساكن مؤهل للشهادة',
    );
  });

  test('the queue refreshes silently, keeps typed evidence, and survives a failed read', async ({
    page,
  }) => {
    let reads = 0;
    let mode: 'first' | 'grown' | 'down' = 'first';
    await mockApi(page, 'super_admin', {
      'GET /admin/recoveries': (route) => {
        reads += 1;
        if (mode === 'down') return route.fulfill({ status: 500, json: {} });
        const rows = [recoveryCase(OPEN_ID, { mode: 'LOST_PHONE' })];
        if (mode === 'grown') rows.unshift(recoveryCase(LATER_ID));
        return route.fulfill({ json: rows });
      },
    });
    await page.clock.install();
    await openRecoveries(page);
    await expect(cases(page)).toHaveCount(1);
    const evidence = caseCard(page, OPEN_ID).getByLabel('مرجع التوكيل');
    await evidence.fill('مرجع قيد الكتابة');

    // 1. The visible-tab timer brings the new case in.
    mode = 'grown';
    await page.clock.runFor(31_000);
    await expect(cases(page)).toHaveCount(2);
    await expect(evidence).toHaveValue('مرجع قيد الكتابة');
    await expect(evidence).toBeFocused();

    // 2. A failed silent read changes nothing on screen.
    mode = 'down';
    const beforeFailure = reads;
    const failed = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/admin/recoveries' &&
        response.status() === 500,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await failed;
    expect(reads).toBe(beforeFailure + 1);
    await expect(cases(page)).toHaveCount(2);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(evidence).toHaveValue('مرجع قيد الكتابة');

    // 3. Leaving the tab stops the reads.
    await page.getByRole('tab', { name: 'مراجعة المبادرات' }).click();
    await expect(cases(page)).toHaveCount(0);
    const afterLeaving = reads;
    await page.clock.runFor(65_000);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.clock.runFor(1_000);
    expect(reads).toBe(afterLeaving);
  });
});

test.describe('Initiative venue', () => {
  const initiative = {
    id: '55555555-5555-4555-8555-555555555555',
    title: 'مبادرة اصطناعية',
    description: 'وصف اصطناعي.',
    category: 'CLEANUP',
    categoryLabel: 'نظافة',
    date: '2026-12-30',
    time: '10:00',
    status: 'UPCOMING',
    moderationStatus: 'APPROVED',
    version: 1,
    materialRevision: 1,
    maxParticipants: null,
    capacity: null,
    neighborhoodId: HOOD.id,
    neighborhood: HOOD,
    participantCount: 1,
    myMembership: 'JOINED',
    scheduledStartAt: null,
    scheduledEndAt: null,
    timeZone: 'Asia/Damascus',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    materialLockedAt: null,
    cancelReason: null,
  };

  async function openInitiative(page: Page, venue: Handler) {
    await mockApi(page, 'user', {
      'GET /initiatives': (route) => route.fulfill({ json: [initiative] }),
      [`GET /initiatives/${initiative.id}`]: (route) => route.fulfill({ json: initiative }),
      [`GET /initiatives/${initiative.id}/venue`]: venue,
    });
    await page.goto('/initiatives');
    await page.getByText(initiative.title).first().click();
  }

  test('a joined participant sees the published place', async ({ page }) => {
    await openInitiative(page, (route) =>
      route.fulfill({ json: { location: 'ساحة اصطناعية', venueVersion: 2 } }),
    );
    await expect(page.getByTestId('initiative-venue')).toHaveText('ساحة اصطناعية');
  });

  test('a published but empty place is no error', async ({ page }) => {
    await openInitiative(page, (route) =>
      route.fulfill({ json: { location: null, venueVersion: 1 } }),
    );
    await expect(page.getByTestId('initiative-venue')).toHaveText('لم يُحدَّد مكان اللقاء بعد');
  });

  test('a refused venue reads as not set yet', async ({ page }) => {
    await openInitiative(page, (route) =>
      route.fulfill({ status: 403, json: { message: 'INITIATIVE_VENUE_UNAVAILABLE' } }),
    );
    await expect(page.getByTestId('initiative-venue')).toHaveText('لم يُحدَّد مكان اللقاء بعد');
  });
});

test('staff see the residents\u2019 initiative list, with unpublished ones apart', async ({
  page,
}) => {
  const row = (id: string, title: string, moderationStatus: string) => ({
    id: `66666666-6666-4666-8666-66666666666${id}`,
    title,
    description: 'وصف اصطناعي.',
    category: 'GENERAL',
    categoryLabel: 'عام',
    date: '2026-12-30',
    time: '10:00',
    status: 'UPCOMING',
    moderationStatus,
    version: 1,
    materialRevision: 1,
    maxParticipants: null,
    neighborhoodId: HOOD.id,
    participantCount: 0,
  });
  await mockApi(page, 'super_admin', {
    'GET /initiatives': (route) =>
      route.fulfill({
        json: [
          row('1', 'حملة تنظيف الحي', 'APPROVED'),
          row('2', 'ورشة إسعافات أولية', 'APPROVED'),
          row('3', 'معرض تبادل الكتب', 'PENDING'),
        ],
      }),
  });
  await page.goto('/initiatives');
  const apart = page.getByTestId('initiatives-under-review');
  await expect(apart).toContainText('معرض تبادل الكتب');
  await expect(apart).toContainText('لا يراها السكان');
  for (const title of ['حملة تنظيف الحي', 'ورشة إسعافات أولية']) {
    await expect(page.getByText(title)).toHaveCount(1);
    await expect(apart.getByText(title)).toHaveCount(0);
  }
  await page.goto('/');
  await expect(page.getByText('ورشة إسعافات أولية')).toBeVisible();
  await expect(page.getByText('معرض تبادل الكتب')).toHaveCount(0);
});

test('a loan keeps its return step, under its own name', async ({ page }) => {
  const terms = {
    version: 1,
    assistanceKind: 'LOAN',
    returnRequired: true,
    plannedStartAt: null,
    dueAt: '2027-01-05T10:00:00.000Z',
    conditions: 'إعارة اصطناعية',
  };
  await mockApi(page, 'user', {
    'GET /swaps/my-swaps': (route) =>
      route.fulfill({
        json: {
          asLender: [],
          asBorrower: [
            {
              id: '77777777-7777-4777-8777-777777777777',
              title: 'سلّم معدني',
              status: 'ACTIVE',
              version: 3,
              myRole: 'requester',
              counterpart: { alias: 'helper' },
              terms,
              proposedTerms: null,
              confirmationState: { handover: ['requester', 'helper'], fulfillment: [] },
              caseHold: false,
              allowedActions: ['fulfillment'],
              termsHistory: [],
              createdAt: '2026-12-20T09:00:00.000Z',
              updatedAt: '2026-12-20T09:00:00.000Z',
            },
          ],
        },
      }),
  });
  await page.goto('/swaps');
  await page.getByText('طلباتي').first().click();
  const card = page.getByTestId('swap-card');
  await card.getByRole('button').first().click();
  await expect(card.getByRole('button', { name: 'تأكيد الإرجاع' })).toBeVisible();
  await expect(card.getByText('الإرجاع', { exact: true })).toBeVisible();
  await expect(card.getByText('مكتمل', { exact: true })).toBeVisible();
});
