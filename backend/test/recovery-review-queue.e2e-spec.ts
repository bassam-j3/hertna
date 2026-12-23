import { randomInt } from 'node:crypto';
import { createOwnedApp, type OwnedApp } from './helpers/owned-app';
import { MutableUtcClock } from './helpers/test-adapters';
import { makeW07Fixture, type W07Fixture } from './helpers/w07-fixtures';
import { requireCondition, requireStatus } from './helpers/privacy.cjs';

type Row = Record<string, unknown>;
const body = (response: { body: unknown }) => response.body as Row;
const freshPhone = () =>
  `+96394${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;

describe('recovery and phone-change requests reach the review queue', () => {
  let owned: OwnedApp;
  let fx: W07Fixture;
  let superAuth: string;
  let committeeAuth: string;
  let otherCommitteeAuth: string;

  async function queue(auth: string): Promise<Row[]> {
    const response = await fx
      .http()
      .get('/api/admin/recoveries')
      .set('Authorization', auth);
    requireStatus(response, 200);
    return response.body as Row[];
  }

  const requestSignedOut = (payload: Row) =>
    fx.http().post('/api/auth/recovery/request').send(payload);

  const requestSignedIn = async (actor: W07Fixture['helper'], payload: Row) =>
    fx
      .http()
      .post('/api/auth/recovery/request/mine')
      .set('Authorization', await fx.bearer(actor))
      .send(payload);

  beforeAll(async () => {
    const clock = new MutableUtcClock();
    // Everyone below joined an hour before the first request.
    clock.set(Date.now() - 3_600_000);
    owned = await createOwnedApp({ clock });
    fx = await makeW07Fixture(owned.prisma, owned.app.getHttpServer(), clock);
    clock.set(Date.now());
    superAuth = await fx.bearer(fx.superAdmin);
    committeeAuth = await fx.bearer(fx.homeCommittee);
    otherCommitteeAuth = await fx.bearer(fx.foreignCommittee);
  });

  afterAll(async () => {
    await owned?.close();
  });

  it('shows a signed-out request to the admin with its real fields', async () => {
    const newPhone = freshPhone();
    const response = await requestSignedOut({
      phone: fx.requester.phone,
      mode: 'PHONE_CHANGE',
      newPhone,
    });
    requireStatus(response, 201);
    // Never more than this: the answer must not tell if a phone is registered.
    expect(response.body).toEqual({ requested: true });

    const row = (await queue(superAuth)).find(
      (r) => r.subjectUserId === fx.requester.id && r.mode === 'PHONE_CHANGE',
    );
    expect(row?.status).toBe('OPEN');
    expect(row?.neighborhoodId).toBe(fx.neighborhoodId);
    requireCondition(
      row?.normalizedPhone === fx.requester.phone &&
        row?.newNormalizedPhone === newPhone,
      'RECOVERY_QUEUE_PHONES',
    );
    expect(row).not.toHaveProperty('newPhoneInUse');
  });

  it('shows a signed-in request to the admin and gives its reference', async () => {
    const pending = async (auth: string) => {
      const response = await fx
        .http()
        .get('/api/admin/recoveries/summary')
        .set('Authorization', auth);
      requireStatus(response, 200);
      return Number(body(response).pending);
    };
    const adminBefore = await pending(superAuth);
    const committeeBefore = await pending(committeeAuth);
    const response = await requestSignedIn(fx.helper, { mode: 'LOST_PHONE' });
    // The count on the dashboard moves at once, in the right scope only.
    expect(await pending(superAuth)).toBe(adminBefore + 1);
    expect(await pending(committeeAuth)).toBe(committeeBefore + 1);
    expect(await pending(otherCommitteeAuth)).toBe(0);
    const resident = await fx
      .http()
      .get('/api/admin/recoveries/summary')
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(resident, 403);
    requireStatus(response, 201);
    expect(body(response).alreadyOpen).toBe(false);
    const row = (await queue(superAuth)).find(
      (r) => r.subjectUserId === fx.helper.id && r.mode === 'LOST_PHONE',
    );
    expect(String(row?.id).slice(0, 8).toUpperCase()).toBe(
      body(response).reference,
    );

    const again = await requestSignedIn(fx.helper, { mode: 'LOST_PHONE' });
    requireStatus(again, 201);
    expect(body(again).alreadyOpen).toBe(true);
    expect(body(again).reference).toBe(body(response).reference);
  });

  it('files a phone change to another number instead of dropping it', async () => {
    const numbers = [freshPhone(), freshPhone(), freshPhone(), freshPhone()];
    const actor = fx.outsider;
    const file = async (newPhone: string) => {
      const response = await requestSignedIn(actor, {
        mode: 'PHONE_CHANGE',
        newPhone,
      });
      requireStatus(response, 201);
      return body(response);
    };
    const first = await file(numbers[0]);
    const second = await file(numbers[1]);
    expect(second.alreadyOpen).toBe(false);
    expect(second.reference).not.toBe(first.reference);
    // The same number again is the same request.
    expect(await file(numbers[0])).toMatchObject({
      alreadyOpen: true,
      reference: first.reference,
    });
    // Signed out the answer stays fixed, but the request is filed too.
    const signedOut = await requestSignedOut({
      phone: actor.phone,
      mode: 'PHONE_CHANGE',
      newPhone: numbers[2],
    });
    expect(signedOut.body).toEqual({ requested: true });
    // The cap: a fourth number points to the newest open case.
    expect((await file(numbers[3])).alreadyOpen).toBe(true);

    const rows = (await queue(superAuth)).filter(
      (r) => r.subjectUserId === actor.id && r.mode === 'PHONE_CHANGE',
    );
    requireCondition(
      rows
        .map((r) => String(r.newNormalizedPhone))
        .sort()
        .join() === numbers.slice(0, 3).sort().join(),
      'RECOVERY_QUEUE_NUMBERS',
    );
    expect(rows.every((r) => typeof r.subjectName === 'string')).toBe(true);
    expect((await queue(committeeAuth))[0]).not.toHaveProperty('subjectName');
  });

  it('ignores a phone in the body: only the own account can be named', async () => {
    const response = await requestSignedIn(fx.helper, {
      mode: 'REGISTERED_PHONE',
      phone: fx.requester.phone,
    });
    requireStatus(response, 201);
    const rows = (await queue(superAuth)).filter(
      (r) =>
        r.mode === 'REGISTERED_PHONE' &&
        // Other specs file requests in the same database.
        [fx.helper.id, fx.requester.id].includes(String(r.subjectUserId)),
    );
    expect(rows.map((r) => r.subjectUserId)).toEqual([fx.helper.id]);
  });

  it('records a taken number, warns only the admin and refuses approval', async () => {
    const response = await requestSignedIn(fx.helper, {
      mode: 'PHONE_CHANGE',
      newPhone: fx.requester.phone,
    });
    requireStatus(response, 201);
    expect(Object.keys(body(response)).sort()).toEqual([
      'alreadyOpen',
      'expiresAt',
      'reference',
      'requested',
    ]);
    const mine = (r: Row) =>
      r.subjectUserId === fx.helper.id && r.mode === 'PHONE_CHANGE';
    const row = (await queue(superAuth)).find(mine);
    expect(row?.newPhoneInUse).toBe(true);
    expect((await queue(committeeAuth)).find(mine)).not.toHaveProperty(
      'newPhoneInUse',
    );
    const approval = await fx
      .http()
      .post(`/api/admin/phone-changes/${String(row?.id)}/authorize`)
      .set('Authorization', superAuth)
      .send({ verificationReference: 'queue-test' });
    requireStatus(approval, 409);
    expect(body(approval).detail).toBe('NEW_PHONE_IN_USE');
  });

  it('names the account holder and lists eligible witnesses to Super Admin only', async () => {
    const { requester, helper, outsider } = fx;
    await owned.prisma.user.update({
      where: { id: outsider.id },
      data: { accountStatus: 'SUSPENDED' },
    });
    requireStatus(
      await requestSignedIn(requester, { mode: 'LOST_PHONE' }),
      201,
    );
    const mine = (r: Row) =>
      r.subjectUserId === requester.id && r.mode === 'LOST_PHONE';
    const names = await owned.prisma.user.findMany({
      where: { id: { in: [requester.id, helper.id] } },
      select: { id: true, name: true },
    });
    const nameOf = (id: string) => names.find((u) => u.id === id)?.name;
    const row = (await queue(superAuth)).find(mine);
    expect(row?.subjectName).toBe(nameOf(requester.id));
    expect((await queue(committeeAuth)).find(mine)).not.toHaveProperty(
      'subjectName',
    );

    const path = `/api/admin/recoveries/${String(row?.id)}`;
    const witnesses = (auth: string) =>
      fx.http().get(`${path}/witnesses`).set('Authorization', auth);
    requireStatus(await witnesses(committeeAuth), 403);
    const listed = await witnesses(superAuth);
    requireStatus(listed, 200);
    const rows = listed.body as Row[];
    const witness = rows.find((r) => r.id === helper.id);
    requireCondition(
      witness?.phone === helper.phone && witness?.name === nameOf(helper.id),
      'WITNESS_ROW',
    );
    // Never earlier than the witness joining, never after the request.
    const from = new Date(String(witness?.relationshipFrom));
    const account = await owned.prisma.user.findUniqueOrThrow({
      where: { id: helper.id },
      select: { createdAt: true },
    });
    expect(from.getTime()).toBeGreaterThanOrEqual(account.createdAt.getTime());
    expect(from.getTime()).toBeLessThan(
      new Date(String(row?.createdAt)).getTime(),
    );
    for (const id of [
      requester.id,
      outsider.id,
      fx.superAdmin.id,
      fx.foreignCommittee.id,
    ]) {
      expect(rows.some((r) => r.id === id)).toBe(false);
    }

    const authorize = (attestorId: string, relationshipEstablishedAt: Date) =>
      fx.http().post(`${path}/authorize`).set('Authorization', superAuth).send({
        verificationReference: 'queue-test',
        attestorId,
        attestationReference: 'محضر 12',
        relationshipEstablishedAt,
      });
    const ineligible = await authorize(outsider.id, from);
    requireStatus(ineligible, 400);
    expect(body(ineligible).detail).toBe('WITNESS_NOT_ELIGIBLE');
    const tooEarly = await authorize(
      helper.id,
      new Date(from.getTime() - 1000),
    );
    requireStatus(tooEarly, 400);
    expect(body(tooEarly).detail).toBe('RELATIONSHIP_DATE_INVALID');
    // Whoever the list offers, on a date it allows, is accepted.
    const approved = await authorize(helper.id, from);
    requireStatus(approved, 201);
    expect(typeof body(approved).setupToken).toBe('string');
  });

  it('limits a committee member to the assigned neighborhood', async () => {
    expect((await queue(committeeAuth)).length).toBeGreaterThan(0);
    expect(await queue(otherCommitteeAuth)).toEqual([]);
    const denied = await fx
      .http()
      .get('/api/admin/recoveries')
      .set('Authorization', await fx.bearer(fx.helper));
    requireStatus(denied, 403);
  });

  it('tells signed-in staff and wrong numbers why nothing was filed', async () => {
    const staff = await fx
      .http()
      .post('/api/auth/recovery/request/mine')
      .set('Authorization', committeeAuth)
      .send({ mode: 'REGISTERED_PHONE' });
    requireStatus(staff, 409);
    expect(body(staff).detail).toBe('STAFF_ACCOUNT_RECOVERY');
    const same = await requestSignedIn(fx.helper, {
      mode: 'PHONE_CHANGE',
      newPhone: fx.helper.phone,
    });
    requireStatus(same, 400);
    expect(body(same).detail).toBe('NEW_PHONE_INVALID');
    requireStatus(
      await fx
        .http()
        .post('/api/auth/recovery/request/mine')
        .send({ mode: 'LOST_PHONE' }),
      401,
    );
  });
});
