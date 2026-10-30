export interface PrivacyOptions {
  privateValues?: readonly (string | number)[];
  forbiddenKeys?: readonly string[];
  ownerPhone?: { path: readonly (string | number)[]; value: string };
  legacyLoginToken?: string;
}
export function collectPrivateLeaks(
  payload: unknown,
  options?: PrivacyOptions,
): { kind: 'key' | 'value'; path: (string | number)[] }[];
export function assertNoPrivateData(
  payload: unknown,
  options?: PrivacyOptions,
): void;
export function requireStatus(
  response: { status: number },
  expected: number | readonly number[],
): void;
export function requireCondition(
  condition: unknown,
  code?: string,
): asserts condition;
