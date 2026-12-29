import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  apiRequest,
  registerRefreshHandler,
  setActiveCompanyHeader,
  setAuthToken,
} from '@/lib/api';
import type {
  AuthSessionResponse,
  RegisterCompanyResponse,
  SafeUser,
  UserMembershipSummary,
} from '@/types/api';

const ACTIVE_COMPANY_STORAGE_KEY = 'dc_active_company_id';

interface AuthContextValue {
  user: SafeUser | null;
  memberships: UserMembershipSummary[];
  activeCompanyId: string | null;
  activeMembership: UserMembershipSummary | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthSessionResponse>;
  registerCompany: (payload: {
    companyName: string;
    companyDomain?: string;
    timezone: string;
    adminName: string;
    email: string;
    password: string;
  }) => Promise<RegisterCompanyResponse>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<string | null>;
  switchCompany: (companyId: string) => void;
  setUser: (user: SafeUser) => void;
  reloadMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<SafeUser | null>(null);
  const [memberships, setMemberships] = useState<UserMembershipSummary[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const applySession = useCallback((session: AuthSessionResponse) => {
    setAuthToken(session.accessToken);
    setUserState(session.user);
    setMemberships(session.memberships);

    const savedCompanyId = window.localStorage.getItem(ACTIVE_COMPANY_STORAGE_KEY);
    const activeMemberships = session.memberships.filter(
      (m) => m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE',
    );
    const resolvedCompanyId =
      savedCompanyId && activeMemberships.some((m) => m.companyId === savedCompanyId)
        ? savedCompanyId
        : (session.activeCompanyId ?? activeMemberships[0]?.companyId ?? null);

    setActiveCompanyId(resolvedCompanyId);
    setActiveCompanyHeader(resolvedCompanyId);
    if (resolvedCompanyId) {
      window.localStorage.setItem(ACTIVE_COMPANY_STORAGE_KEY, resolvedCompanyId);
    }
  }, []);

  const clearSession = useCallback(() => {
    setAuthToken(null);
    setActiveCompanyHeader(null);
    setUserState(null);
    setMemberships([]);
    setActiveCompanyId(null);
  }, []);

  const refreshSession = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = (async () => {
      try {
        const session = await apiRequest<AuthSessionResponse>('/auth/refresh', {
          method: 'POST',
          skipAuthRefresh: true,
          skipAuthHeader: true,
        });
        applySession(session);
        return session.accessToken;
      } catch {
        clearSession();
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  }, [applySession, clearSession]);

  useEffect(() => {
    registerRefreshHandler(refreshSession);
    void refreshSession().finally(() => {
      setIsLoading(false);
    });
  }, [refreshSession]);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthSessionResponse> => {
      const session = await apiRequest<AuthSessionResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        skipAuthRefresh: true,
        skipAuthHeader: true,
      });
      applySession(session);
      return session;
    },
    [applySession],
  );

  const registerCompany = useCallback(
    async (payload: {
      companyName: string;
      companyDomain?: string;
      timezone: string;
      adminName: string;
      email: string;
      password: string;
    }): Promise<RegisterCompanyResponse> => {
      return apiRequest<RegisterCompanyResponse>('/auth/register-company', {
        method: 'POST',
        body: JSON.stringify(payload),
        skipAuthRefresh: true,
        skipAuthHeader: true,
      });
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', {
        method: 'POST',
        skipAuthRefresh: true,
      });
    } catch {
      // Clear local session regardless of network errors
    } finally {
      window.localStorage.removeItem(ACTIVE_COMPANY_STORAGE_KEY);
      clearSession();
    }
  }, [clearSession]);

  const switchCompany = useCallback(
    (companyId: string) => {
      const match = memberships.find(
        (m) => m.companyId === companyId && m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE',
      );
      if (!match) return;
      setActiveCompanyId(companyId);
      setActiveCompanyHeader(companyId);
      window.localStorage.setItem(ACTIVE_COMPANY_STORAGE_KEY, companyId);
    },
    [memberships],
  );

  const reloadMe = useCallback(async () => {
    const data = await apiRequest<{
      user: SafeUser;
      memberships: UserMembershipSummary[];
      activeCompanyId: string | null;
    }>('/auth/me');
    setUserState(data.user);
    setMemberships(data.memberships);
  }, []);

  const activeMembership = useMemo(
    () =>
      memberships.find((m) => m.companyId === activeCompanyId && m.status === 'ACTIVE') ?? null,
    [memberships, activeCompanyId],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      memberships,
      activeCompanyId,
      activeMembership,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      registerCompany,
      logout,
      refreshSession,
      switchCompany,
      setUser: setUserState,
      reloadMe,
    }),
    [
      user,
      memberships,
      activeCompanyId,
      activeMembership,
      isLoading,
      login,
      registerCompany,
      logout,
      refreshSession,
      switchCompany,
      reloadMe,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
