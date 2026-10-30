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

// Do not expose exchange/counterpart associations through the rating graph.
export const RATING_BROWSE_SELECT = {
  id: true,
  rating: true,
  comment: true,
  category: true,
  createdAt: true,
  author: { select: BROWSE_USER_SELECT },
} as const satisfies Prisma.RatingSelect;

export const OWNER_NOTIFICATION_SELECT = {
  id: true,
  title: true,
  message: true,
  read: true,
  type: true,
  createdAt: true,
} as const satisfies Prisma.NotificationSelect;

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
