import type { Prisma } from '@prisma/client';
import { BROWSE_USER_SELECT } from './user.projections';

export const POST_BROWSE_SELECT = {
  id: true,
  title: true,
  description: true,
  category: true,
  type: true,
  urgent: true,
  location: true,
  image: true,
  isAnonymous: true,
  tags: true,
  createdAt: true,
  updatedAt: true,
  user: { select: BROWSE_USER_SELECT },
} as const satisfies Prisma.PostSelect;

// No counterpart IDs, profile relations or contact data. State is never consent.
export const PARTICIPANT_SWAP_SELECT = {
  id: true,
  // Legacy swap titles may contain unconsented helper contact data. Only the
  // already browse-visible linked request supplies participant-facing text.
  post: { select: { title: true } },
  startDate: true,
  dueDate: true,
  actionType: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.SwapItemSelect;

type ParticipantSwap = Prisma.SwapItemGetPayload<{
  select: typeof PARTICIPANT_SWAP_SELECT;
}>;

export function participantSwap(
  swap: ParticipantSwap,
  ownRole: 'requester' | 'helper',
) {
  return {
    id: swap.id,
    title: swap.post?.title ?? null,
    startDate: swap.startDate,
    dueDate: swap.dueDate,
    actionType: swap.actionType,
    status: swap.status,
    createdAt: swap.createdAt,
    updatedAt: swap.updatedAt,
    ownRole,
    counterpart: { alias: ownRole === 'requester' ? 'helper' : 'requester' },
    allowedActions: [],
  };
}

// No exchange/counterpart association and no author identifier: a rating list
// cannot be walked back to an anonymous author or to a hidden exchange.
export const RATING_BROWSE_SELECT = {
  id: true,
  rating: true,
  comment: true,
  category: true,
  createdAt: true,
  author: { select: { name: true, avatar: true } },
} as const satisfies Prisma.RatingSelect;

export const OWNER_NOTIFICATION_SELECT = {
  id: true,
  title: true,
  message: true,
  read: true,
  type: true,
  createdAt: true,
  // Only the committed delivery that produced this notification is consulted,
  // and only for its audience type. The aggregate ID itself is never returned.
  deliveries: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: {
      event: { select: { aggregateType: true, aggregateId: true } },
    },
  },
} as const satisfies Prisma.NotificationSelect;

type OwnerNotification = Prisma.NotificationGetPayload<{
  select: typeof OWNER_NOTIFICATION_SELECT;
}>;

/**
 * Authorized deep link only. Each aggregate type is one where the delivery
 * trigger already proved the recipient belongs to the resource, so the path
 * cannot point at somebody else's record.
 */
export function ownerNotification(row: OwnerNotification) {
  const event = row.deliveries[0]?.event;
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    read: row.read,
    type: row.type,
    createdAt: row.createdAt,
    deepLink: authorizedDeepLink(event),
  };
}

function authorizedDeepLink(
  event: { aggregateType: string; aggregateId: string } | undefined,
): string | null {
  if (!event) return null;
  switch (event.aggregateType) {
    case 'EXCHANGE':
      return `/exchanges/${event.aggregateId}`;
    case 'CASE':
      return `/disputes/${event.aggregateId}`;
    case 'DECISION':
      return '/disputes';
    case 'INITIATIVE':
      return `/initiatives/${event.aggregateId}`;
    case 'USER':
      return '/account';
    default:
      return null;
  }
}

export const OWNER_ALERT_SELECT = {
  id: true,
  query: true,
  category: true,
  active: true,
  notes: true,
  createdAt: true,
} as const satisfies Prisma.ItemAlertSelect;

export const OWNER_TICKET_SELECT = {
  id: true,
  type: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.SupportTicketSelect;
