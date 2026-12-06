import { expect, test, type Page } from '@playwright/test';

interface BrowserActor {
  id: string;
  name: string;
  phone: string;
  password: string;
  role: string;
  status: string;
}

interface BrowserFixtures {
  actors?: Record<string, BrowserActor>;
  privateValues?: Array<string | number>;
}

const fixtures: BrowserFixtures = JSON.parse(
  process.env.HARETNA_FIXTURES_JSON ?? '{}',
);
const requester = fixtures.actors?.requester;
const privateFixtureValues = (fixtures.privateValues ?? []).map(String);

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
    test.skip(!requester, 'HARETNA_FIXTURES_JSON is required');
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
    test.skip(!requester, 'HARETNA_FIXTURES_JSON is required');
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
