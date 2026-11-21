import type { PrismaClient } from '@prisma/client';
import type { Server } from 'node:http';
import request from 'supertest';
import type { MutableUtcClock } from './test-adapters';
import { makeW07Fixture, type W07Actor, type W07Fixture } from './w07-fixtures';

export type W08Actor = W07Actor;

export interface W08Fixture {
  neighborhoodId: string;
  foreignNeighborhoodId: string;
  clock: MutableUtcClock;
  homeCommittee: W08Actor;
  foreignCommittee: W08Actor;
  requester: W08Actor;
  helper: W08Actor;
  outsider: W08Actor;
  superAdmin: W08Actor;
  supervisor: W08Actor;
  bearer(actor: W08Actor): Promise<string>;
  http(): ReturnType<typeof request>;
}

export async function makeW08Fixture(
  prisma: PrismaClient,
  server: Server,
  clock: MutableUtcClock,
): Promise<W08Fixture> {
  const base: W07Fixture = await makeW07Fixture(prisma, server, clock);
  return {
    neighborhoodId: base.neighborhoodId,
    foreignNeighborhoodId: base.foreignNeighborhoodId,
    clock: base.clock,
    homeCommittee: base.homeCommittee,
    foreignCommittee: base.foreignCommittee,
    requester: base.requester,
    helper: base.helper,
    outsider: base.outsider,
    superAdmin: base.superAdmin,
    supervisor: base.supervisor,
    bearer: (actor: W08Actor) => base.bearer(actor),
    http: () => base.http(),
  };
}
