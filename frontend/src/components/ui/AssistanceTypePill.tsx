import type { AssistanceKind } from '../../types';
import { ASSISTANCE_ICONS, assistanceLabel } from '../../utils/labels';
import { Pill } from './Pill';

/** The kind of help the requester asked for; nothing when they never said. */
export function AssistanceTypePill({ type }: { type?: AssistanceKind | null }) {
  if (!type) return null;
  return (
    <Pill tone="gold" icon={ASSISTANCE_ICONS[type]}>
      {assistanceLabel(type)}
    </Pill>
  );
}
