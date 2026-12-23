import { useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useVisibleRefresh } from '../../hooks/useVisibleRefresh';
import { Notice } from '../ui/Notice';

/** Follows the committee's decision, so it applies without a new sign-in. */
function DecisionWatch() {
  const { refreshStats } = useAuth();
  useVisibleRefresh(useCallback(() => void refreshStats(), [refreshStats]));
  return null;
}

/** Read-only reminder for a self-registered account; empty once verified. */
export function VerificationBanner() {
  const { currentUser, restriction } = useAuth();
  if (!currentUser || !restriction) return null;
  const rejected = currentUser.verificationStatus === 'REJECTED';
  const reason = currentUser.verificationReason?.trim();
  return (
    <div data-testid="verification-banner" className="mb-5">
      <DecisionWatch />
      <Notice
        tone="warning"
        role="status"
        icon={rejected ? 'gpp_maybe' : 'hourglass_top'}
      >
        {rejected ? (
          <>
            لم تعتمد لجنة الحي طلب تسجيلك — يمكنك التصفح فقط.
            {reason && ` السبب: ${reason}`}
          </>
        ) : (
          'حسابك بانتظار توثيق لجنة الحي — يمكنك التصفح فقط حالياً.'
        )}
      </Notice>
    </div>
  );
}
