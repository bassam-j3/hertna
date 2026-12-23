import {
  FALLBACK_COPY,
  NOTICE_COPY,
  type NoticeCopy,
} from './outbox-delivery.service';
import { DECISION_NOTICE_COPY } from '../disputes/disputes.service';
import { initiativeCancelledMessage } from '../initiatives/initiatives.service';

// Recipient-facing notification text is Modern Standard Arabic: no Latin
// letters, a short title, and a one-sentence body ending in a full stop.
const LATIN = /[A-Za-z]/;
const ARABIC = /[؀-ۿ]/;

function expectArabicCopy(copy: Pick<NoticeCopy, 'title' | 'message'>) {
  expect(copy.title).toMatch(ARABIC);
  expect(copy.title).not.toMatch(LATIN);
  expect(copy.title.endsWith('.')).toBe(false);
  expect(copy.message).toMatch(ARABIC);
  expect(copy.message).not.toMatch(LATIN);
  expect(copy.message.endsWith('.')).toBe(true);
  // One sentence: the only full stop is the closing one.
  expect(copy.message.slice(0, -1)).not.toContain('.');
}

describe('Arabic notification copy', () => {
  it.each(Object.entries(NOTICE_COPY))('%s is Arabic', (_event, copy) => {
    expectArabicCopy(copy);
  });

  it('keeps machine notification types unchanged', () => {
    expect(
      Object.fromEntries(
        Object.entries(NOTICE_COPY).map(([event, copy]) => [event, copy.type]),
      ),
    ).toEqual({
      REGISTRATION_APPROVED: 'APPROVAL',
      REGISTRATION_REJECTED: 'SYSTEM',
      SWAP_APPLICATION_CREATED: 'REQUEST',
      TERMS_PROPOSED: 'SYSTEM',
      SWAP_ACCEPTED: 'APPROVAL',
      TERMS_ACKNOWLEDGED: 'SYSTEM',
      HANDOVER_REPORTED: 'SYSTEM',
      FULFILLMENT_REPORTED: 'SYSTEM',
      SWAP_WITHDRAWN: 'SYSTEM',
      SWAP_DECLINED: 'SYSTEM',
      SWAP_CANCELLED: 'SYSTEM',
      SWAP_NOT_SELECTED: 'SYSTEM',
      CONSENT_GRANTED: 'SYSTEM',
      CONSENT_REVOKED: 'SYSTEM',
      LOAN_DUE_SOON: 'URGENT',
      LOAN_DUE_DATE: 'URGENT',
      LOAN_OVERDUE: 'URGENT',
      RATING_RECEIVED_1: 'SYSTEM',
      RATING_RECEIVED_2: 'SYSTEM',
      RATING_RECEIVED_3: 'SYSTEM',
      RATING_RECEIVED_4: 'SYSTEM',
      RATING_RECEIVED_5: 'SYSTEM',
    });
    expect(FALLBACK_COPY.type).toBe('SYSTEM');
  });

  it('fallback and dispute decision notices are Arabic', () => {
    expectArabicCopy(FALLBACK_COPY);
    expectArabicCopy(DECISION_NOTICE_COPY);
  });

  it('initiative cancellation quotes the reason and ends once', () => {
    expect(initiativeCancelledMessage('سوء الأحوال الجوية')).toBe(
      'أُلغيت المبادرة، والسبب: سوء الأحوال الجوية.',
    );
    expect(initiativeCancelledMessage('سوء الأحوال الجوية.')).toBe(
      'أُلغيت المبادرة، والسبب: سوء الأحوال الجوية.',
    );
  });
});
