import type { Prisma } from '@prisma/client';
import { MODERATOR_USER_SELECT } from './user.projections';

export const MODERATOR_TICKET_SELECT = {
  id: true,
  type: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  user: { select: MODERATOR_USER_SELECT },
} as const satisfies Prisma.SupportTicketSelect;

// Legacy status is not approval/publication proof. Venue, text, images and
// attendee records are not automatically disclosed even to a global moderator.
export const MODERATOR_INITIATIVE_SELECT = {
  id: true,
  category: true,
  date: true,
  time: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  organizer: { select: MODERATOR_USER_SELECT },
} as const satisfies Prisma.CommunityInitiativeSelect;
