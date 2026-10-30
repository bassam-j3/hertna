export interface OwnedProof {
  version: 1;
  nonce: string;
  containerId: string;
  containerName: string;
  database: string;
  username: string;
  password: string;
  port: number;
  image: string;
  dockerEndpoint: string;
}

export class SafetyError extends Error {
  code: string;
  constructor(code: string);
}

export function assertOwnedDatabase(
  env?: NodeJS.ProcessEnv,
  inspect?: (proof: OwnedProof) => unknown,
): OwnedProof;
export function readProofFromEnv(env?: NodeJS.ProcessEnv): OwnedProof;
export function databaseUrl(proof: OwnedProof): string;
export function cleanEnvironment(source?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
