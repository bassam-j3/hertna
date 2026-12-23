import { expect, test, type Page } from '@playwright/test';

/** Switching the neighborhood from the header, and the login layout. */

const hood = (n: number, city: string, name: string, lat: number) => ({
  id: `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`,
  city,
  name,
  slug: `hood-${n}`,
  centroidLat: lat,
  centroidLng: 36.3,
});
const CITIES = ['دمشق', 'حمص', 'حلب', 'حماة'];
const HOODS = CITIES.flatMap((city, c) =>
  Array.from({ length: 29 }, (_, i) => hood(c * 29 + i + 1, city, `${city} حي ${i + 1}`, 33 + c)),
);
const OWN = HOODS[0];
const FAR = HOODS[115];

const ME = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'مستخدم اصطناعي',
  avatar: null,
  city: OWN.city,
  neighborhood: OWN.name,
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
  neighborhoodId: OWN.id,
  capabilities: { role: 'user', isSuperAdmin: false, isCommittee: false, committeeNeighborhoodIds: [] },
  committeeAssignments: [],
  _count: { posts: 0, givenRatings: 0, receivedRatings: 0 },
};

const post = (n: number, place: typeof OWN, title: string) => ({
  id: `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`,
  type: 'REQUEST',
  title,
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
  distanceBand: 'FAR',
  neighborhood: { id: place.id, city: place.city, name: place.name, slug: place.slug },
  user: { id: '66666666-6666-4666-8666-666666666666', name: 'جار', avatar: null },
});
const POSTS = [post(1, OWN, 'طلب من حيي'), post(2, FAR, 'طلب من حي بعيد')];

async function mockApi(page: Page, state: { signedIn: boolean; hoodsDown: boolean; origins: string[] }) {
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url());
      switch (url.pathname.replace(/^\/api/, '')) {
        case '/auth/csrf':
          return route.fulfill({ json: { csrfToken: 'synthetic' } });
        case '/auth/me':
        case '/auth/refresh':
          return state.signedIn
            ? route.fulfill({ json: ME })
            : route.fulfill({ status: 401, json: { code: 'AUTHENTICATION_REQUIRED' } });
        case '/neighborhoods':
          return state.hoodsDown
            ? route.fulfill({ status: 503, json: {} })
            : route.fulfill({ json: HOODS });
        case '/posts':
          state.origins.push(url.searchParams.get('originNeighborhoodId') ?? '');
          return route.fulfill({ json: POSTS });
        default:
          return route.fulfill({ json: [] });
      }
    },
  );
}

test('the header switches the feed and its distances to any neighborhood', async ({ page }) => {
  const state = { signedIn: true, hoodsDown: false, origins: [] as string[] };
  await mockApi(page, state);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  const header = page.getByTestId('neighborhood-select');
  await expect(header).toHaveAttribute('data-value', OWN.id);
  await expect(page.getByText(POSTS[0].title)).toBeVisible();

  await header.click();
  const list = page.getByRole('dialog', { name: 'تغيير الحي' });
  await list.getByRole('button', { name: 'كل المدن' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(116);
  await list.getByLabel('ابحث عن حي').fill(FAR.name);
  await list.getByRole('button', { name: FAR.name, exact: true }).click();
  await expect(header).toHaveAttribute('data-value', FAR.id);
  await expect(page.getByText(POSTS[1].title)).toBeVisible();
  await expect(page.getByText(POSTS[0].title)).toHaveCount(0);
  expect(state.origins.at(-1)).toBe(FAR.id);

  // The choice holds on the map, and a new request still starts from home.
  await page.getByRole('link', { name: /الخريطة|استكشاف/ }).first().click();
  await expect(page.getByRole('button', { name: `تصفية حسب الحي: ${FAR.name}` })).toBeVisible();
  await page.goBack();

  await header.click();
  await list.getByRole('button', { name: 'كل الأحياء المفعّلة' }).click();
  await expect(header).toHaveAttribute('data-value', OWN.id);
  await expect(page.getByText(POSTS[0].title)).toBeVisible();
  await expect(page.getByText(POSTS[1].title)).toBeVisible();
  await expect.poll(() => state.origins.at(-1)).toBe(OWN.id);
});

test('a neighborhood list that failed once can be loaded from the picker', async ({ page }) => {
  const state = { signedIn: true, hoodsDown: true, origins: [] as string[] };
  await mockApi(page, state);
  await page.goto('/');
  const header = page.getByTestId('neighborhood-select');
  await header.click();
  const list = page.getByRole('dialog', { name: 'تغيير الحي' });
  await expect(list.getByRole('status')).toContainText('لم تصل قائمة الأحياء بعد.');
  state.hoodsDown = false;
  await list.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await list.getByLabel('ابحث عن حي').fill(FAR.name);
  await list.getByRole('button', { name: FAR.name, exact: true }).click();
  await expect(header).toHaveAttribute('data-value', FAR.id);
});

for (const width of [320, 360, 768, 1280])
  for (const colorScheme of ['light', 'dark'] as const)
    test(`the login form is centred at ${width}px, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 640 });
      await mockApi(page, { signedIn: false, hoodsDown: false, origins: [] });
      await page.goto('/');
      const screen = page.getByTestId('login-screen');
      for (const tab of ['دخول', 'إنشاء حساب جديد', 'تفعيل دعوة']) {
        await screen.getByRole('tab', { name: tab }).click();
        const layout = await screen.evaluate((root) => {
          const middle = document.documentElement.clientWidth / 2;
          const parts = root.querySelectorAll('img, .panel, [role=tablist], h1, input, .btn-primary');
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            heading: getComputedStyle(root.querySelector('h1')!).textAlign,
            count: parts.length,
            offsets: [...parts].map((part) => {
              const box = part.getBoundingClientRect();
              return Math.abs((box.left + box.right) / 2 - middle);
            }),
          };
        });
        expect(layout.overflow).toBeLessThanOrEqual(0);
        expect(layout.heading).toBe('center');
        expect(layout.count).toBeGreaterThanOrEqual(6);
        expect(Math.max(...layout.offsets)).toBeLessThanOrEqual(1);
      }
    });
