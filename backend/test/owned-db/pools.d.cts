export function installOwnedPools(): {
  close(): Promise<void>;
  count(): number;
};
export function closeOwnedPools(): Promise<void>;
