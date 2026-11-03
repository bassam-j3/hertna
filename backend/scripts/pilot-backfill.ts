import {
  collectPilotInventory,
  runOwnedPilotReport,
  type PilotInventory,
  type PilotInventoryClient,
} from './pilot-data-inventory';

export interface PilotBackfillPlan {
  mode: 'dry-run';
  requiresOperatorMapping: true;
  plannedWrites: 0;
  inventory: PilotInventory;
}

/** Expanded-schema review only; no transformations or executable write plan.
 * Each call starts and ends its own repeatable-read, read-only transaction via
 * the collector. Supply an idle, connected, ownership-checked single client.
 * Digit/default matches cannot establish phone, role, geography or completion.
 */
export async function planPilotBackfill(
  client: PilotInventoryClient,
): Promise<PilotBackfillPlan> {
  const inventory = await collectPilotInventory(client);
  return {
    mode: 'dry-run',
    requiresOperatorMapping: true,
    plannedWrites: 0,
    inventory,
  };
}

if (require.main === module) {
  void runOwnedPilotReport(planPilotBackfill);
}
