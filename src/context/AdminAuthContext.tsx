"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { adminApiClient } from '../lib/api-client';
import { installSessionActivityTracking } from '../lib/session-activity';

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'YARD_MANAGER' | 'DISPATCHER' | 'ACCOUNTANT';

export interface AdminUser {
  userId: string;
  name: string;
  email: string;
  mobile: string;
  role: AdminRole;
  avatarUrl?: string;
  assignedDivision?: string;
  productAnalyticsRead?: boolean;
}

interface AdminAuthContextType {
  admin: AdminUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionExpiredMessage: string | null;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

const isValidJwt = (token: string): boolean => {
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
};

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  useEffect(() => {
    const startupWatchdog = window.setTimeout(() => {
      setSessionExpiredMessage('Admin sign-in restoration is taking longer than expected. Check your connection and retry.');
      setIsLoading(false);
    }, 12_000);
    // Restore the session after a reload. The access token only lives 15 minutes,
    // so an expired one must be renewed with the (30 day) refresh token instead of
    // sending the admin back to the login screen.
    const initAuth = async () => {
      try {
        const storedProfile = localStorage.getItem('aslikaata_admin_profile');
        const storedToken = localStorage.getItem('aslikaata_admin_access_token');
        if (!storedProfile) {
          adminApiClient.clearTokens();
          return;
        }
        let tokenOk = !!storedToken && isValidJwt(storedToken);
        if (!tokenOk) {
          const fresh = await adminApiClient.acquireFreshToken();
          // A rejected refresh token is cleared by the client. If it is still stored the
          // backend was just unreachable, so keep the admin signed in and retry later.
          tokenOk = !!fresh || !!localStorage.getItem('aslikaata_admin_refresh_token');
        }
        if (tokenOk) {
          const profile: AdminUser = JSON.parse(storedProfile);
          // The role shown/used in the UI always comes from the server, never from storage.
          const me = await adminApiClient.get('/auth/me');
          if (me.success && me.data?.staffRole) {
            profile.role = me.data.staffRole as AdminRole;
            profile.productAnalyticsRead = me.data.productAnalyticsRead === true;
            localStorage.setItem('aslikaata_admin_profile', JSON.stringify(profile));
            setAdmin(profile);
          } else if (me.success) {
            // Valid token but no staff role (removed/never assigned): not an admin session.
            adminApiClient.clearTokens();
            setAdmin(null);
          } else {
            // Keep the cached profile only when a token pair remains. A terminal refresh
            // rejection clears storage and dispatches auth-expired during this request.
            const recoverable = Boolean(
              localStorage.getItem('aslikaata_admin_access_token') ||
              localStorage.getItem('aslikaata_admin_refresh_token'),
            );
            setAdmin(recoverable ? profile : null);
          }
        } else {
          adminApiClient.clearTokens();
          setAdmin(null);
        }
      } catch (err) {
        console.warn('AdminAuth initAuth error:', err);
        adminApiClient.clearTokens();
      } finally {
        window.clearTimeout(startupWatchdog);
        setIsLoading(false);
      }
    };

    initAuth();
    return () => window.clearTimeout(startupWatchdog);
  }, []);

  useEffect(() => {
    const onStorage = async (event: StorageEvent) => {
      if (event.key !== 'aslikaata_admin_access_token' &&
          event.key !== 'aslikaata_admin_refresh_token' &&
          event.key !== 'aslikaata_admin_profile') return;
      const accessToken = localStorage.getItem('aslikaata_admin_access_token');
      const refreshToken = localStorage.getItem('aslikaata_admin_refresh_token');
      if (!accessToken && !refreshToken) {
        setAdmin(null);
        router.push('/login?reason=session-ended');
        return;
      }
      let profile: AdminUser | null = null;
      try {
        const stored = localStorage.getItem('aslikaata_admin_profile');
        if (stored) profile = JSON.parse(stored) as AdminUser;
      } catch { profile = null; }
      if (!profile) return;
      const me = await adminApiClient.get('/auth/me');
      if (me.success && me.data?.staffRole) {
        profile.role = me.data.staffRole as AdminRole;
        profile.productAnalyticsRead = me.data.productAnalyticsRead === true;
        setAdmin(profile);
      } else if (me.success) {
        adminApiClient.clearTokens();
        setAdmin(null);
        router.push('/login?reason=session-expired');
      } else if (localStorage.getItem('aslikaata_admin_refresh_token')) {
        setAdmin(profile);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [router]);

  useEffect(() => {
    const onAuthExpired = (event: Event) => {
      setAdmin(null);
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setSessionExpiredMessage(detail?.message || 'Your Admin session expired. Sign in again to continue.');
      router.push('/login?reason=session-expired');
    };
    window.addEventListener('aslikaata:auth-expired', onAuthExpired);
    return () => window.removeEventListener('aslikaata:auth-expired', onAuthExpired);
  }, [router]);

  useEffect(() => installSessionActivityTracking(!!admin, async () => {
    const result = await adminApiClient.recordSessionActivity();
    if (!result.success) throw new Error('Activity update did not complete');
  }), [admin?.userId]);

  /**
   * Real dynamic login with backend endpoint
   */
  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await adminApiClient.post('/auth/admin/login', {
        email: email.trim(),
        password,
      });

      if (res.success && res.data) {
        const { accessToken, refreshToken, admin: adminData } = res.data;
        adminApiClient.setTokens(accessToken, refreshToken);

        const profile: AdminUser = {
          userId: adminData.id,
          name: adminData.name || 'Admin User',
          email: adminData.email,
          mobile: adminData.mobile || '',
          role: (adminData.role || 'SUPER_ADMIN') as AdminRole,
          assignedDivision: adminData.assignedDivision || 'All Andhra Divisions',
          productAnalyticsRead: adminData.productAnalyticsRead === true,
        };

        setAdmin(profile);
        setSessionExpiredMessage(null);
        localStorage.setItem('aslikaata_admin_profile', JSON.stringify(profile));
        return { success: true };
      }

      return {
        success: false,
        error: res.error || 'Invalid email or password. Please verify your credentials.',
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unable to connect to authentication server.',
      };
    }
  };

  const logout = async () => {
    setAdmin(null);
    await adminApiClient.logout();
    if (typeof window !== 'undefined') {
      router.push('/login');
    }
  };

  return (
    <AdminAuthContext.Provider
      value={{
        admin,
        isAuthenticated: !!admin,
        isLoading,
        sessionExpiredMessage,
        login,
        logout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
};

export const useAdminAuth = () => {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  return ctx;
};
