import { ForbiddenException, Injectable } from '@nestjs/common';

@Injectable()
export class InitiativesService {
  create(): never {
    throw new ForbiddenException('INITIATIVE_PUBLICATION_UNAVAILABLE');
  }

  findAll(): never[] {
    // No legacy status proves approved publication. Keep all historical rows
    // out of browse without mutating/deleting them or inventing W08 approval.
    return [];
  }

  toggleJoin(): never {
    throw new ForbiddenException('INITIATIVE_JOIN_UNAVAILABLE');
  }
}
