import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * A49 in the browser: the sign-up form, the read-only mode and the review
 * panel. The API is mocked; its own rules are covered by the backend suite.
 */

const HOOD = {
  id: '11111111-1111-4111-8111-111111111111',
  city: 'دمشق',
  name: 'حي تجريبي',
  slug: 'test-hood',
  centroidLat: 33.5,
  centroidLng: 36.29,
};
const BANNER = 'حسابك بانتظار توثيق لجنة الحي — يمكنك التصفح فقط حالياً.';
const BLOCKED =
  'حسابك بانتظار توثيق لجنة الحي. ستُفتح لك صلاحية النشر والمساعدة بعد الموافقة.';

type Role = 'user' | 'committee' | 'super_admin';
type Handler = (route: Route) => unknown;

function profile(role: Role, patch: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'مستخدم اصطناعي',
    avatar: null,
    city: HOOD.city,
    neighborhood: HOOD.name,
    phone: '+963944123456',
    bio: null,
    isVerified: null,
    joinedDate: '2026-01-01T00:00:00.000Z',
    phoneVerified: false,
    status: 'active',
    warnings: 0,
    userType: 'user',
    ratingAverage: null,
    ratingCount: 0,
    completedHelpCount: 0,
    role,
    accountStatus: 'ACTIVE',
    admission: 'ADMITTED',
    verificationStatus: 'VERIFIED',
    verificationReason: null,
    neighborhoodId: HOOD.id,
    capabilities: {
      role,
      isSuperAdmin: role === 'super_admin',
      isCommittee: role !== 'user',
      committeeNeighborhoodIds: role === 'committee' ? [HOOD.id] : [],
    },
    committeeAssignments: [],
    _count: { posts: 0, givenRatings: 0, receivedRatings: 0 },
    ...patch,
  };
}

const PENDING = profile('user', {
  admission: 'UNADMITTED',
  verificationStatus: 'PENDING_VERIFICATION',
});

const POST = {
  id: '55555555-5555-4555-8555-555555555555',
  type: 'REQUEST',
  title: 'طلب اصطناعي',
  description: 'وصف',
  category: 'أدوات',
  urgent: false,
  isAnonymous: false,
  assistanceType: 'SERVICE',
  availability: 'OPEN',
  viewerIsOwner: false,
  image: null,
  location: '',
  tags: [],
  createdAt: '2026-12-20T09:00:00.000Z',
  updatedAt: '2026-12-20T09:00:00.000Z',
  distanceBand: 'SAME_NEIGHBORHOOD',
  neighborhood: { id: HOOD.id, city: HOOD.city, name: HOOD.name, slug: HOOD.slug },
  user: { id: '66666666-6666-4666-8666-666666666666', name: 'جار', avatar: null },
};

async function mockApi(page: Page, routes: Record<string, Handler>) {
  const all: Record<string, Handler> = {
    'GET /auth/csrf': (route) => route.fulfill({ json: { csrfToken: 'synthetic' } }),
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

test('a neighbor signs up and lands on a read-only home', async ({ page }) => {
  let signedUp: Record<string, unknown> | null = null;
  let refuse = true;
  await mockApi(page, {
    'GET /auth/me': (route) =>
      signedUp && !refuse
        ? route.fulfill({ json: PENDING })
        : route.fulfill({ status: 401, json: { message: 'UNAUTHORIZED' } }),
    'GET /auth/signup/neighborhoods': (route) =>
      route.fulfill({
        json: [{ id: HOOD.id, city: HOOD.city, name: HOOD.name, slug: HOOD.slug }],
      }),
    'POST /auth/signup': (route) => {
      signedUp = route.request().postDataJSON() as Record<string, unknown>;
      return refuse
        ? route.fulfill({
            status: 409,
            json: {
              message: 'AUTH_REGISTRATION_UNAVAILABLE',
              detail: 'PHONE_ALREADY_REGISTERED',
            },
          })
        : route.fulfill({
            status: 201,
            json: { user: PENDING, sessionId: 's', verificationStatus: 'PENDING_VERIFICATION' },
          });
    },
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'إنشاء حساب جديد' }).click();
  await expect(page.getByText('ستتمكن من تصفح الطلبات فوراً')).toBeVisible();

  const submit = page.getByRole('button', { name: 'إنشاء الحساب', exact: true });
  await page.getByTestId('signup-name').fill('جار جديد');
  await page.getByTestId('signup-phone').fill('0944123456');
  await page.getByTestId('signup-password').fill('secret-1');
  await page.getByTestId('signup-confirm').fill('secret-2');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(/اختر المدينة والحي/);
  await page.getByTestId('signup-neighborhood').click();
  await page.getByRole('button', { name: HOOD.name, exact: true }).click();
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(/غير متطابقتين/);
  expect(signedUp).toBeNull();

  await page.getByTestId('signup-confirm').fill('secret-1');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(/مسجّل من قبل/);
  expect(signedUp).toEqual({
    name: 'جار جديد',
    phone: '0944123456',
    neighborhoodId: HOOD.id,
    password: 'secret-1',
  });

  refuse = false;
  await submit.click();
  await expect(page.getByTestId('verification-banner')).toContainText(BANNER);
});

test('a pending account browses, and every action is explained', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.url());
  });
  let current: unknown = PENDING;
  await mockApi(page, {
    'GET /auth/me': (route) => route.fulfill({ json: current }),
    'GET /posts': (route) => route.fulfill({ json: [POST] }),
    [`GET /ratings/users/${PENDING.id}/reputation`]: (route) =>
      route.fulfill({
        json: { ratingAverage: null, ratingCount: 0, completedHelpCount: 0 },
      }),
    [`GET /posts/${POST.id}`]: (route) => route.fulfill({ json: POST }),
  });
  await page.goto('/');
  await expect(page.getByTestId('verification-banner')).toContainText(BANNER);

  await page.getByRole('button', { name: 'اطلب مساعدة' }).first().click();
  await expect(page.getByText(BLOCKED)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByText(POST.title).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(BLOCKED)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'تقدّم للمساعدة' })).toBeDisabled();
  await page.keyboard.press('Escape');

  await page.goto('/profile');
  await expect(page.getByTestId('verification-banner')).toContainText(BANNER);
  await expect(page.getByRole('button', { name: 'تعديل الملف' })).toBeDisabled();
  expect(writes).toEqual([]);

  // The decision applies on the next focus, without a new sign-in.
  current = profile('user');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByTestId('verification-banner')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'تعديل الملف' })).toBeEnabled();
});

for (const role of ['committee', 'super_admin'] as const) {
  test(`${role} reviews sign-ups and the list follows at once`, async ({ page }) => {
    const row = (id: string, name: string) => ({
      id,
      name,
      phone: '+963944123456',
      neighborhoodId: HOOD.id,
      neighborhoodName: HOOD.name,
      city: HOOD.city,
      verificationStatus: 'PENDING_VERIFICATION',
      reason: null as string | null,
      decidedAt: null,
      createdAt: '2026-12-20T09:00:00.000Z',
    });
    const rows = [row('a1', 'سامر'), row('b2', 'ليلى')];
    await mockApi(page, {
      'GET /auth/me': (route) => route.fulfill({ json: profile(role) }),
      'GET /admin/registrations': (route) => route.fulfill({ json: rows }),
      'POST /admin/registrations/a1/approve': (route) => {
        rows[0].verificationStatus = 'VERIFIED';
        return route.fulfill({ status: 201, json: rows[0] });
      },
      'POST /admin/registrations/b2/reject': (route) => {
        const body = route.request().postDataJSON() as { reason?: string };
        rows[1].verificationStatus = 'REJECTED';
        rows[1].reason = body.reason ?? null;
        return route.fulfill({ status: 201, json: rows[1] });
      },
    });
    await page.goto('/admin');
    const tab = page.getByRole('tab', { name: 'طلبات تسجيل الجيران' });
    await expect(tab).toContainText('2');
    await tab.click();
    const requests = page.getByTestId('registration-request');
    await expect(requests).toHaveCount(2);
    const first = requests.filter({ hasText: 'سامر' });
    await expect(first).toContainText('+963944123456');
    await expect(first).toContainText(HOOD.name);

    await first.getByRole('button', { name: 'اعتماد وتوثيق' }).click();
    await expect(requests).toHaveCount(1);
    await expect(tab).toContainText('1');

    await requests.getByRole('button', { name: 'رفض' }).click();
    await requests.getByRole('textbox').fill('العنوان غير معروف');
    await requests.getByRole('button', { name: 'تأكيد الرفض' }).click();
    await expect(requests).toHaveCount(0);
    await expect(
      page.getByTestId('registration-decided').filter({ hasText: 'ليلى' }),
    ).toContainText('السبب: العنوان غير معروف');
  });
}
