import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { PENDING_VERIFICATION_MESSAGE } from '../services/apiClient';
import { AuthService, type SignupDto } from '../services/authService';
import { ItemService } from '../services/itemService';
import type { Neighborhood, OwnerProfile } from '../types';

interface AuthContextValue {
  currentUser: OwnerProfile | null;
  isLoading: boolean;
  isLoginModalOpen: boolean;
  setIsLoginModalOpen: (isOpen: boolean) => void;
  login: (phone: string, password: string) => Promise<void>;
  activate: (phone: string, password: string, token: string) => Promise<void>;
  /** Creates the account and signs it in; it can only browse at first. */
  signup: (dto: SignupDto) => Promise<void>;
  refreshProfile: () => Promise<OwnerProfile | null>;
  /** Re-reads the account's own numbers; a failed read changes nothing. */
  refreshStats: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  ensureCsrf: () => Promise<void>;
  neighborhoods: Neighborhood[];
  /** Reads the list again; rows already shown stay if it fails. */
  refreshNeighborhoods: () => void;
  /** Home and map filter; '' shows every neighborhood. */
  feedNeighborhoodId: string;
  setFeedNeighborhoodId: (id: string) => void;
  /** Shows a neighborhood's requests and measures from it; '' goes home. */
  switchNeighborhood: (id: string) => void;
  selectedNeighborhoodId: string;
  setSelectedNeighborhoodId: (id: string) => void;
  selectedNeighborhood: Neighborhood | null;
  /**
   * Why this account may only browse, or null for a verified resident. The
   * server refuses the actions either way; this explains it beforehand.
   */
  restriction: string | null;
  isSuperAdmin: boolean;
  isCommittee: boolean;
  canReviewNeighborhood: (neighborhoodId: string | null | undefined) => boolean;
  canCurateInitiatives: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [currentUser, setCurrentUser] = useState<OwnerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [neighborhoods, setNeighborhoods] = useState<Neighborhood[]>([]);
  const [selectedNeighborhoodId, setSelectedNeighborhoodIdState] =
    useState('');
  const [feedNeighborhoodId, setFeedNeighborhoodId] = useState('');
  const [neighborhoodsRead, setNeighborhoodsRead] = useState(0);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const lastUserId = useRef<string | null>(null);

  const resetUserScopedState = useCallback(() => {
    lastUserId.current = null;
    setCurrentUser(null);
    setNeighborhoods([]);
    setSelectedNeighborhoodIdState('');
    setFeedNeighborhoodId('');
    setIsLoginModalOpen(true);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await AuthService.me();
      setCurrentUser(profile);
      setIsLoginModalOpen(false);
      setAuthNotice(null);
      return profile;
    } catch {
      resetUserScopedState();
      return null;
    }
  }, [resetUserScopedState]);

  const refreshStats = useCallback(async () => {
    try {
      const profile = await AuthService.me();
      // A read that outlives its session must not bring the account back.
      setCurrentUser((current) => (current?.id === profile.id ? profile : current));
    } catch {
      // Keep what is on screen; the session rules live in the API client.
    }
  }, []);

  // Establish the CSRF cookie before the first unsafe request, then attempt a
  // silent cookie-session restore. No token is ever read by application code.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await AuthService.issueCsrf();
      } catch {
        // The login form will retry; a failed preflight is not an auth state.
      }
      if (!active) return;
      try {
        const profile = await AuthService.me();
        if (!active) return;
        setCurrentUser(profile);
        setIsLoginModalOpen(false);
      } catch {
        if (active) {
          setIsLoginModalOpen(true);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      // A first visit also gets a 401; only a signed-in user lost a session.
      if (lastUserId.current) {
        setAuthNotice('انتهت الجلسة. سجّل الدخول من جديد للمتابعة.');
      }
      resetUserScopedState();
    };
    window.addEventListener('auth-unauthorized', onUnauthorized);
    return () =>
      window.removeEventListener('auth-unauthorized', onUnauthorized);
  }, [resetUserScopedState]);

  // Neighborhood list is authenticated and canonical; no local geography is
  // invented. Reset selection when the account identity changes.
  useEffect(() => {
    if (!currentUser) {
      lastUserId.current = null;
      setNeighborhoods([]);
      setSelectedNeighborhoodIdState('');
      setFeedNeighborhoodId('');
      return;
    }
    if (lastUserId.current !== currentUser.id) {
      lastUserId.current = currentUser.id;
      setSelectedNeighborhoodIdState('');
      setFeedNeighborhoodId('');
    }
    let active = true;
    ItemService.neighborhoods()
      .then((rows) => {
        if (active) setNeighborhoods(rows);
      })
      .catch(() => {
        // Keep the rows already loaded; opening a picker reads again.
      });
    return () => {
      active = false;
    };
  }, [currentUser, neighborhoodsRead]);

  const refreshNeighborhoods = useCallback(
    () => setNeighborhoodsRead((value) => value + 1),
    [],
  );

  useEffect(() => {
    if (!currentUser) return;
    const stillValid = neighborhoods.some(
      (row) => row.id === selectedNeighborhoodId,
    );
    if (stillValid) return;
    const preferred = neighborhoods.find(
      (row) => row.id === currentUser.neighborhoodId,
    );
    setSelectedNeighborhoodIdState(preferred?.id ?? neighborhoods[0]?.id ?? '');
  }, [currentUser, neighborhoods, selectedNeighborhoodId]);

  const ensureCsrf = useCallback(async () => {
    await AuthService.issueCsrf();
  }, []);

  const login = useCallback(
    async (phone: string, password: string) => {
      setAuthNotice(null);
      await AuthService.issueCsrf();
      await AuthService.login({ phone: phone.trim(), password });
      const profile = await AuthService.me();
      setCurrentUser(profile);
      setIsLoginModalOpen(false);
    },
    [],
  );

  const activate = useCallback(
    async (phone: string, password: string, token: string) => {
      setAuthNotice(null);
      await AuthService.issueCsrf();
      await AuthService.activateAdmission({ phone: phone.trim(), password, token });
      const profile = await AuthService.me();
      setCurrentUser(profile);
      setIsLoginModalOpen(false);
    },
    [],
  );

  const signup = useCallback(async (dto: SignupDto) => {
    setAuthNotice(null);
    await AuthService.issueCsrf();
    await AuthService.signup(dto);
    const profile = await AuthService.me();
    setCurrentUser(profile);
    setIsLoginModalOpen(false);
  }, []);

  const logout = useCallback(async () => {
    // Fresh CSRF token per mutation; logout still resets locally on failure.
    await AuthService.issueCsrf().catch(() => undefined);
    await AuthService.logout();
    setAuthNotice('تم تسجيل الخروج.');
    resetUserScopedState();
  }, [resetUserScopedState]);

  const logoutAllDevices = useCallback(async () => {
    await AuthService.issueCsrf();
    await AuthService.logoutAll();
    setAuthNotice('تم إنهاء كل الجلسات.');
    resetUserScopedState();
  }, [resetUserScopedState]);

  const setSelectedNeighborhoodId = useCallback((id: string) => {
    setSelectedNeighborhoodIdState(id);
  }, []);

  const homeNeighborhoodId = currentUser?.neighborhoodId ?? '';
  const switchNeighborhood = useCallback(
    (id: string) => {
      setFeedNeighborhoodId(id);
      setSelectedNeighborhoodIdState(id || homeNeighborhoodId);
    },
    [homeNeighborhoodId],
  );

  const selectedNeighborhood =
    neighborhoods.find((row) => row.id === selectedNeighborhoodId) ?? null;
  const status = currentUser?.verificationStatus ?? 'VERIFIED';
  const restriction =
    status === 'VERIFIED'
      ? null
      : status === 'REJECTED'
        ? 'لم تعتمد لجنة الحي طلب تسجيلك، لذلك يمكنك التصفح فقط. راجع لجنة حيك.'
        : PENDING_VERIFICATION_MESSAGE;
  const isSuperAdmin = currentUser?.capabilities?.isSuperAdmin === true;
  const isCommittee =
    isSuperAdmin || currentUser?.capabilities?.isCommittee === true;
  const canReviewNeighborhood = useCallback(
    (neighborhoodId: string | null | undefined) => {
      if (isSuperAdmin) return true;
      if (!neighborhoodId) return false;
      return (
        currentUser?.capabilities?.committeeNeighborhoodIds?.includes(
          neighborhoodId,
        ) === true
      );
    },
    [currentUser, isSuperAdmin],
  );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isLoading,
        isLoginModalOpen,
        setIsLoginModalOpen,
        login,
        activate,
        signup,
        refreshProfile,
        refreshStats,
        logout,
        logoutAllDevices,
        ensureCsrf,
        neighborhoods,
        refreshNeighborhoods,
        feedNeighborhoodId,
        setFeedNeighborhoodId,
        switchNeighborhood,
        selectedNeighborhoodId,
        setSelectedNeighborhoodId,
        selectedNeighborhood,
        restriction,
        isSuperAdmin,
        isCommittee,
        canReviewNeighborhood,
        canCurateInitiatives: isCommittee,
        authNotice,
        clearAuthNotice: () => setAuthNotice(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
