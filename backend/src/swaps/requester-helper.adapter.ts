import type { Prisma } from '@prisma/client';

// W02 preserves the legacy column names; domain callers use requester/helper.
export function swapParticipantData(participants: {
  requesterId: string;
  helperId: string;
}): Pick<Prisma.SwapItemUncheckedCreateInput, 'borrowerId' | 'lenderId'> {
  return {
    borrowerId: participants.requesterId,
    lenderId: participants.helperId,
  };
}

export function swapRequesterWhere(
  requesterId: string,
): Pick<Prisma.SwapItemWhereInput, 'borrowerId'> {
  return { borrowerId: requesterId };
}

export function swapHelperWhere(
  helperId: string,
): Pick<Prisma.SwapItemWhereInput, 'lenderId'> {
  return { lenderId: helperId };
}
