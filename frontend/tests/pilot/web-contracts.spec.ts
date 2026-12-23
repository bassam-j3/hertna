import {
  expect,
  test,
  type Browser,
  type Page,
  type Response,
} from '@playwright/test';

interface BrowserActor {
  id: string;
  name: string;
  phone: string;
  password: string;
  role: string;
  status: string;
}

interface PilotActor {
  id: string;
  name: string;
  phone: string;
  password: string;
}

interface BrowserFixtures {
  actors?: Record<string, BrowserActor>;
  privateValues?: Array<string | number>;
  pilot?: {
    neighborhoodId: string;
    neighborhoodName: string;
    requester: PilotActor;
    helper: PilotActor;
    admin: PilotActor;
  };
}

const fixtures: BrowserFixtures = JSON.parse(
  process.env.HARETNA_FIXTURES_JSON ?? '{}',
);
const requester = fixtures.actors?.requester;
const privateFixtureValues = (fixtures.privateValues ?? []).map(String);
const pilot = fixtures.pilot;

/**
 * The owned browser harness (node backend/test/run-owned.cjs browser) always
 * provides fixtures. A run without them is a broken harness, not a reason to
 * skip: fail loudly so coverage can never silently disappear.
 */
function requireFixture<T>(value: T | undefined, name: string): asserts value is T {
  if (value === undefined || value === null) {
    throw new Error(
      `HARETNA_FIXTURES_JSON is missing ${name}; run the owned browser harness.`,
    );
  }
}

function pathOf(url: string): string {
  return new URL(url).pathname;
}

function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // The unauthenticated boot deliberately probes /auth/me and the fixture
    // login deliberately reaches the real admission wall. The browser reports
    // those expected 401 responses as resource errors; they are not uncaught
    // application errors and are asserted separately.
    if (/status of 401/i.test(text)) return;
    consoleErrors.push(text);
  });
  return {
    assertClean() {
      expect(pageErrors, 'uncaught page errors').toEqual([]);
      expect(consoleErrors, 'unexpected console errors').toEqual([]);
    },
  };
}

async function openLogin(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('login-screen')).toBeVisible();
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
}

async function storageSnapshot(page: Page) {
  return page.evaluate(() => ({
    local: Object.fromEntries(
      Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]),
    ),
    session: Object.fromEntries(
      Object.keys(sessionStorage).map((key) => [
        key,
        sessionStorage.getItem(key),
      ]),
    ),
  }));
}

test.describe('W10 web contracts against the real owned backend', () => {
  test('Arabic RTL shell, preserved logo, responsive width, and stable rendering', async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    await openLogin(page);

    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page).toHaveTitle(/حارتنا/);
    await expect(page.locator('img[src="/haretna_logo.png"]')).toHaveCount(1);

    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 375, height: 812 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);

    for (const tab of ['تفعيل دعوة', 'استرداد حساب', 'إكمال إعداد', 'دخول']) {
      await page.getByRole('tab', { name: tab }).click();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
    }

    errors.assertClean();
  });

  test('CSRF cookie is acquired before auth and no tokens are stored in web storage', async ({
    page,
  }) => {
    const csrf = page.waitForResponse(
      (response) => pathOf(response.url()) === '/api/auth/csrf',
    );
    await openLogin(page);
    const response = await csrf;
    expect(response.status()).toBe(200);

    await expect
      .poll(async () => {
        const cookies = await page.context().cookies();
        return cookies.some((cookie) => cookie.name === 'csrf_token');
      })
      .toBe(true);

    const cookies = await page.context().cookies();
    const csrfCookie = cookies.find((cookie) => cookie.name === 'csrf_token');
    expect(csrfCookie?.httpOnly).toBe(false);
    expect(cookies.some((cookie) => cookie.name === 'access_token')).toBe(false);
    expect(cookies.some((cookie) => cookie.name === 'refresh_token')).toBe(
      false,
    );

    const storage = await storageSnapshot(page);
    expect(storage.local).toEqual({});
    expect(storage.session).toEqual({});
  });

  test('real fixture login reaches the web admission wall with CSRF and safe Arabic copy', async ({
    page,
  }) => {
    requireFixture(requester, 'actors.requester');
    const errors = attachErrorCollectors(page);
    await openLogin(page);

    const loginRequest = page.waitForRequest(
      (request) =>
        pathOf(request.url()) === '/api/auth/login' &&
        request.method() === 'POST',
    );
    const loginResponse = page.waitForResponse(
      (response) => pathOf(response.url()) === '/api/auth/login',
    );

    const actor = requester!;
    await page.getByTestId('login-phone').fill(actor.phone);
    await page.getByTestId('login-password').fill(actor.password);
    await page.getByRole('button', { name: 'تسجيل الدخول' }).click();

    const request = await loginRequest;
    const response = await loginResponse;
    expect([401, 403]).toContain(response.status());
    expect(request.headers()['x-client-class']).toBe('web');
    expect(request.headers()['x-csrf-token']).toBeTruthy();

    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    const alertText = (await alert.textContent()) ?? '';
    expect(alertText).toMatch(/[\u0600-\u06FF]/);
    expect(alertText).not.toMatch(/AUTH_|isAxiosError|stack|TypeError/);

    await expect(page.getByTestId('login-phone')).toHaveValue(actor.phone);
    await expect(page.getByTestId('login-password')).toHaveValue(
      actor.password,
    );
    await expect(page.getByTestId('login-screen')).toBeVisible();

    const storage = await storageSnapshot(page);
    expect(storage.local).toEqual({});
    expect(storage.session).toEqual({});

    errors.assertClean();
  });

  test('recovery request is non-enumerating and activation/setup ask only for a setup token', async ({
    page,
  }) => {
    requireFixture(requester, 'actors.requester');
    const errors = attachErrorCollectors(page);
    await openLogin(page);

    await page.getByRole('tab', { name: 'استرداد حساب' }).click();
    const recoveryResponse = page.waitForResponse(
      (response) => pathOf(response.url()) === '/api/auth/recovery/request',
    );
    await page.getByTestId('recovery-phone').fill(requester!.phone);
    await page.getByRole('button', { name: 'بدء طلب موثّق' }).click();
    expect((await recoveryResponse).status()).toBe(201);
    await expect(page.getByRole('status')).toContainText('لن نكشف');

    await page.getByRole('tab', { name: 'تفعيل دعوة' }).click();
    await expect(page.getByTestId('activation-setup-token')).toBeVisible();
    await expect(page.getByText('رمز الإعداد', { exact: false }).first()).toBeVisible();

    const activationText = (await page.locator('body').innerText()).toLowerCase();
    for (const forbidden of [
      'super_admin',
      'committee',
      'إدارة النظام',
      'لجنة الحي',
    ]) {
      expect(activationText).not.toContain(forbidden.toLowerCase());
    }

    await page.getByRole('tab', { name: 'إكمال إعداد' }).click();
    await expect(page.getByTestId('setup-token')).toBeVisible();
    const setupOptions = await page
      .locator('select option')
      .evaluateAll((options) => options.map((option) => option.textContent?.trim()));
    expect(setupOptions).toEqual(['استرداد حساب', 'إكمال تغيير الهاتف']);

    const storage = await storageSnapshot(page);
    const surface = JSON.stringify(storage) + (await page.locator('body').innerText());
    for (const value of privateFixtureValues) {
      if (value === requester!.phone) continue;
      expect(surface).not.toContain(value);
    }

    errors.assertClean();
  });

  test('protected routes stay behind the login gate without leaking fixture data', async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    for (const route of ['/swaps', '/profile', '/admin', '/initiatives']) {
      await page.goto(route);
      await expect(page.getByTestId('login-screen')).toBeVisible();
      const text = await page.locator('body').innerText();
      expect(text).not.toContain('لوحة إدارة النظام');
      expect(text).not.toContain('تذاكر الدعم');
      expect(text).not.toContain('مراجعة المبادرات');
    }

    const storage = await storageSnapshot(page);
    const surface = JSON.stringify(storage) + (await page.locator('body').innerText());
    const privateValues = [
      ...privateFixtureValues,
      ...Object.values(fixtures.actors ?? {}).flatMap((actor) => [
        actor.id,
        actor.password,
      ]),
    ];
    for (const value of privateValues) {
      expect(surface).not.toContain(value);
    }

    errors.assertClean();
  });
});

// ---------------------------------------------------------------------------
// Authenticated exchange between two real admitted PILOT actors.
// ---------------------------------------------------------------------------

function isApi(response: Response, method: string, pattern: RegExp): boolean {
  return (
    response.request().method() === method && pattern.test(pathOf(response.url()))
  );
}

async function loginAs(browser: Browser, actor: PilotActor) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = attachErrorCollectors(page);
  await openLogin(page);
  const loginResponse = page.waitForResponse((response) =>
    isApi(response, 'POST', /^\/api\/auth\/login$/),
  );
  await page.getByTestId('login-phone').fill(actor.phone);
  await page.getByTestId('login-password').fill(actor.password);
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  expect((await loginResponse).status()).toBeLessThan(300);
  await expect(page.getByTestId('login-screen')).toBeHidden();
  await expect(page.getByRole('button', { name: 'اطلب مساعدة' })).toBeVisible();

  // Web sessions stay in HttpOnly cookies only.
  const cookies = await context.cookies();
  expect(cookies.find((cookie) => cookie.name === 'access_token')?.httpOnly).toBe(true);
  const storage = await storageSnapshot(page);
  expect(storage.local).toEqual({});
  expect(storage.session).toEqual({});
  return { context, page, errors };
}

async function openSwap(page: Page, swapId: string, tab: 'طلباتي' | 'أساعد فيها') {
  await page.goto(`/swaps?swap=${encodeURIComponent(swapId)}`);
  await page.getByRole('button', { name: new RegExp(`^${tab}`) }).click();
  const card = page.locator(`[data-swap-id="${swapId}"]`);
  await expect(card).toBeVisible();
  // The focused swap opens expanded from the deep link.
  await expect(card.getByText('تأكيد التسليم:')).toBeVisible();
  return card;
}

async function swapAction(
  page: Page,
  card: ReturnType<Page['locator']>,
  buttonName: string,
  pattern: RegExp,
) {
  const response = page.waitForResponse((row) => isApi(row, 'POST', pattern));
  await card.getByRole('button', { name: buttonName, exact: true }).click();
  expect((await response).status()).toBe(201);
  await expect(card.getByRole('status')).toBeVisible();
}

test.describe('W14 authenticated exchange in a real browser', () => {
  test('requester and helper complete an exchange end to end', async ({ browser }) => {
    test.setTimeout(240_000);
    requireFixture(pilot, 'pilot (admitted PILOT browser actors)');
    const nonce = Math.random().toString(36).slice(2, 10);
    const title = `طلب متصفح تجريبي ${nonce}`;

    const requester = await loginAs(browser, pilot.requester);
    const helper = await loginAs(browser, pilot.helper);
    try {
      // 1. Requester publishes an ordinary request through the UI.
      const rPage = requester.page;
      await rPage.getByRole('button', { name: 'اطلب مساعدة' }).click();
      const dialog = rPage.getByRole('dialog');
      await dialog.getByLabel('عنوان الطلب').fill(title);
      await dialog.getByLabel('تفاصيل مفيدة').fill('طلب تجريبي اصطناعي للاختبار.');
      await expect(dialog.getByRole('button', { name: /^الحي: / })).toHaveAttribute(
        'data-value',
        pilot.neighborhoodId,
      );
      // The type of help is the requester's to state; nothing is assumed.
      await dialog.getByRole('button', { name: 'نشر الطلب' }).click();
      await expect(dialog.getByRole('alert')).toContainText('اختر نوع المساعدة المطلوبة.');
      await dialog.locator('label', { hasText: 'تبرع' }).click();
      const created = rPage.waitForResponse((row) => isApi(row, 'POST', /^\/api\/posts$/));
      await dialog.getByRole('button', { name: 'نشر الطلب' }).click();
      const createdResponse = await created;
      expect(createdResponse.status()).toBe(201);
      const postId = ((await createdResponse.json()) as { id: string }).id;
      expect(postId).toBeTruthy();

      const namedPayload = createdResponse.request().postDataJSON() as Record<string, unknown>;

      // ...and an anonymous one through the same form (A42).
      const anonymousTitle = `طلب مجهول تجريبي ${nonce}`;
      const anonymousDescription = 'وصف اصطناعي لا يدل على صاحبه.';
      await rPage.getByRole('button', { name: 'اطلب مساعدة' }).click();
      const anonDialog = rPage.getByRole('dialog');
      await anonDialog.getByRole('switch', { name: 'طلب مجهول الهوية' }).check();
      await expect(anonDialog.getByText('يُخفي اسمك ورقم هاتفك وصورتك الشخصية')).toBeVisible();
      await expect(anonDialog.getByText('لا يمكن إرفاق صورة بطلب مجهول')).toBeVisible();
      await anonDialog.locator('label', { hasText: 'إعارة' }).click();
      await anonDialog.getByLabel('عنوان الطلب').fill(anonymousTitle);
      await anonDialog.getByLabel('تفاصيل مفيدة').fill(anonymousDescription);
      const anonCreated = rPage.waitForResponse((row) => isApi(row, 'POST', /^\/api\/posts$/));
      await anonDialog.getByRole('button', { name: 'نشر الطلب' }).click();
      const anonResponse = await anonCreated;
      expect(anonResponse.status()).toBe(201);
      const anonPayload = anonResponse.request().postDataJSON() as Record<string, unknown>;
      expect(anonPayload).toEqual({
        ...namedPayload,
        isAnonymous: true,
        assistanceType: 'LOAN',
        title: anonymousTitle,
        description: anonymousDescription,
      });
      expect(namedPayload.assistanceType).toBe('DONATION');
      expect(Object.keys(anonPayload).sort()).toEqual([
        'assistanceType',
        'category',
        'description',
        'isAnonymous',
        'neighborhoodId',
        'title',
        'type',
        'urgent',
      ]);
      const anonymousPost = (await anonResponse.json()) as {
        id: string;
        title: string;
        isAnonymous: boolean;
      };
      expect(anonymousPost.isAnonymous).toBe(true);
      expect(anonymousPost.title).toBe(anonymousTitle);
      const anonymousJson = JSON.stringify(anonymousPost);
      expect(anonymousJson).not.toContain(pilot.requester.id);
      expect(anonymousJson).not.toContain(pilot.requester.name);

      // 2. Helper sees the request and applies.
      const hPage = helper.page;
      await hPage.reload();
      const card = hPage.getByRole('button', { name: `فتح الطلب: ${title}` });
      await expect(card).toBeVisible();
      await expect(card).toContainText('تبرع');
      await card.click();
      const applied = hPage.waitForResponse((row) => isApi(row, 'POST', /^\/api\/swaps$/));
      await hPage.getByRole('button', { name: 'تقدّم للمساعدة' }).click();
      const appliedResponse = await applied;
      expect(appliedResponse.status()).toBe(201);
      const swapId = ((await appliedResponse.json()) as { id: string }).id;
      await expect(
        hPage.getByRole('status').filter({ hasText: 'أُرسل عرض المساعدة' }),
      ).toBeVisible();
      await hPage.getByRole('button', { name: 'حسناً' }).click();

      // Anonymous requests never offer a dead-end apply button.
      await hPage.reload();
      const anonCard = hPage.getByRole('button', {
        name: `فتح الطلب: ${anonymousPost.title}`,
      });
      await expect(anonCard.first()).toBeVisible();
      await expect(anonCard.first()).toContainText('هوية صاحب الطلب مخفية');
      await expect(anonCard.first()).not.toContainText(pilot.requester.name);
      await anonCard.first().click();
      await expect(hPage.getByRole('dialog')).toContainText(anonymousDescription);
      await expect(hPage.getByRole('dialog')).not.toContainText(pilot.requester.name);
      await expect(hPage.getByTestId('anonymous-apply-unavailable')).toContainText(
        'لا يمكن التقدّم للمساعدة عليه حفاظاً على خصوصية صاحبه',
      );
      await expect(hPage.getByRole('button', { name: 'تقدّم للمساعدة' })).toHaveCount(0);
      await hPage.getByRole('button', { name: 'إغلاق', exact: true }).click();

      // 3. Helper proposes terms; the helper snapshot never carries postId.
      const helperSnapshot = hPage.waitForResponse((row) =>
        isApi(row, 'GET', /^\/api\/swaps\/my-swaps$/),
      );
      let hCard = await openSwap(hPage, swapId, 'أساعد فيها');
      const helperRows = (await (await helperSnapshot).json()) as {
        asLender: Array<Record<string, unknown>>;
      };
      const helperRow = helperRows.asLender.find((row) => row.id === swapId);
      expect(helperRow).toBeTruthy();
      expect(helperRow).not.toHaveProperty('postId');
      expect(JSON.stringify(helperRows)).not.toContain(postId);

      await hCard.getByRole('button', { name: 'اقتراح شروط', exact: true }).click();
      // The requester's type is shown locked, with no return date to fill in.
      await expect(hCard.getByTestId('locked-assistance-type')).toContainText('تبرع');
      await expect(hCard.getByRole('combobox')).toHaveCount(0);
      await expect(hCard.getByLabel(/^موعد الإعادة/)).toHaveCount(0);
      await hCard.getByLabel('الشروط', { exact: true }).fill('تبرع تجريبي اصطناعي.');
      await swapAction(hPage, hCard, 'إرسال المقترح', /^\/api\/swaps\/[^/]+\/terms$/);

      // 4. Requester accepts; the requester snapshot carries the request id.
      const requesterSnapshot = rPage.waitForResponse((row) =>
        isApi(row, 'GET', /^\/api\/swaps\/my-swaps$/),
      );
      let rCard = await openSwap(rPage, swapId, 'طلباتي');
      const requesterRows = (await (await requesterSnapshot).json()) as {
        asBorrower: Array<Record<string, unknown>>;
      };
      expect(requesterRows.asBorrower.find((row) => row.id === swapId)?.postId).toBe(postId);
      await swapAction(rPage, rCard, 'قبول الشروط', /^\/api\/swaps\/[^/]+\/accept$/);
      await expect(rCard).toHaveAttribute('data-swap-status', 'ACCEPTED');

      // 5. Both confirm handover.
      await swapAction(rPage, rCard, 'تأكيد التسليم', /^\/api\/swaps\/[^/]+\/handover$/);
      await expect(rCard).toHaveAttribute('data-swap-status', 'ACCEPTED');
      hCard = await openSwap(hPage, swapId, 'أساعد فيها');
      await swapAction(hPage, hCard, 'تأكيد التسليم', /^\/api\/swaps\/[^/]+\/handover$/);

      // 6. The second confirmation completes the exchange: no further step.
      await expect(hCard).toHaveAttribute('data-swap-status', 'COMPLETED');
      await expect(hCard.getByText('اكتمل التبادل. يمكنك الآن تقييم الطرف الآخر.')).toBeVisible();
      await expect(hCard.getByRole('button', { name: 'تقييم الطرف الآخر' })).toBeVisible();
      for (const gone of ['الإنجاز', 'التنفيذ', 'تأكيد الإتمام', 'الإرجاع']) {
        await expect(hCard.getByText(gone)).toHaveCount(0);
      }

      // 7. Both sides show the exchange as completed.
      rCard = await openSwap(rPage, swapId, 'طلباتي');
      await expect(rCard).toHaveAttribute('data-swap-status', 'COMPLETED');
      await expect(rCard.getByText('مكتمل موثّق')).toBeVisible();
      hCard = await openSwap(hPage, swapId, 'أساعد فيها');
      await expect(hCard).toHaveAttribute('data-swap-status', 'COMPLETED');
      await expect(hCard.getByText('مكتمل موثّق')).toBeVisible();

      for (const page of [rPage, hPage]) {
        const storage = await storageSnapshot(page);
        expect(storage.local).toEqual({});
        expect(storage.session).toEqual({});
      }
      requester.errors.assertClean();
      helper.errors.assertClean();
    } finally {
      await requester.context.close();
      await helper.context.close();
    }
  });
});

test.describe('Logout', () => {
  for (const from of ['header', 'profile'] as const) {
    test(`the ${from} button ends the session and returns to the login screen`, async ({
      browser,
    }) => {
      requireFixture(pilot, 'pilot (admitted PILOT browser actors)');
      const { context, page, errors } = await loginAs(browser, pilot.helper);
      try {
        await page.goto('/profile');
        const scope = page.getByRole(from === 'header' ? 'banner' : 'main');
        const loggedOut = page.waitForResponse((row) =>
          isApi(row, 'POST', /^\/api\/auth\/logout$/),
        );
        await scope.getByRole('button', { name: 'تسجيل الخروج', exact: true }).click();
        expect((await loggedOut).status()).toBeLessThan(300);
        await expect(page.getByTestId('login-screen')).toBeVisible();
        expect(pathOf(page.url())).toBe('/');
        expect((await context.cookies()).some((row) => row.name === 'access_token')).toBe(false);

        // The session is gone on the server too, not only on this screen.
        await page.goto('/profile');
        await expect(page.getByTestId('login-screen')).toBeVisible();
        errors.assertClean();
      } finally {
        await context.close();
      }
    });
  }
});

test.describe('W14 recovery request from the mobile app', () => {
  test('a resident request appears on the open admin dashboard and in its table', async ({
    browser,
    request,
  }) => {
    requireFixture(pilot, 'pilot');
    const { requester: resident, admin } = pilot;
    const { context, page, errors } = await loginAs(browser, admin);
    try {
      await page.goto('/admin');
      // The dashboard opens on another tab, as it does for a real admin.
      await expect(page.getByRole('tab', { name: 'مراجعة المبادرات' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      const banner = page.getByRole('status').filter({
        hasText: 'طلبات استرداد وتغيير هاتف بانتظار المراجعة',
      });
      await expect(banner).toHaveCount(0);

      // The resident files it exactly as the app does: bearer token, no cookies.
      const mobile = { 'X-Client-Class': 'mobile' };
      const login = await request.post('/api/auth/login', {
        headers: mobile,
        data: { phone: resident.phone, password: resident.password },
      });
      expect(login.ok()).toBe(true);
      const { token } = (await login.json()) as { token: string };
      expect(token).toBeTruthy();
      const file = async (newPhone: string) => {
        const response = await request.post('/api/auth/recovery/request/mine', {
          headers: { ...mobile, Authorization: `Bearer ${token}` },
          data: { mode: 'PHONE_CHANGE', newPhone },
        });
        expect(response.status()).toBe(201);
        return ((await response.json()) as { reference: string }).reference;
      };
      const first = await file('+963940000001');

      // No reload: the dashboard notices on its own.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(banner).toContainText('1');
      await banner.getByRole('button', { name: 'عرض الطلبات' }).click();
      const rows = page.getByTestId('recovery-case');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText(first);
      await expect(rows.first()).toContainText(resident.name);
      await expect(rows.first()).toContainText('+963940000001');

      // Asking again for another number is a new row, not a dropped request.
      const second = await file('+963940000002');
      expect(second).not.toBe(first);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText(second);

      // Every section stays reachable on a phone-sized screen.
      await page.setViewportSize({ width: 375, height: 812 });
      for (const tab of await page.getByRole('tab').all()) {
        await expect(tab).toBeInViewport({ ratio: 1 });
      }
      errors.assertClean();
    } finally {
      await context.close();
    }
  });
});
