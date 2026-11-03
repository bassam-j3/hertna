import type { OwnedProof } from './guard.cjs';
export function assertOwnedMigrationTargets(env?: NodeJS.ProcessEnv): { target: OwnedProof; shadow: OwnedProof };
export function assertOwnedMigrationTarget(env?: NodeJS.ProcessEnv): OwnedProof;
export function createMigrationEnv(target: OwnedProof, shadow?: OwnedProof, source?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
