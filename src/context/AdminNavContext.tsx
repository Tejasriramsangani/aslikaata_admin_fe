"use client";

import React, { createContext, useCallback, useContext, useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { adminApiClient, getSocketBaseUrl } from '../lib/api-client';
import { useAdminAuth } from './AdminAuthContext';

export type AdminNavSection =
  | 'pricing' // Phase 1: Real-time Scrap Rates & Dynamic Margin Engine
  | 'fleet' // Phase 2: Vehicle Registry, Maintenance & Fuel
  | 'workforce' // Phase 3: HRM, Pickers, Drivers, Daily Cash Floats
  | 'inward' // Phase 4: Multi-Channel Scrap Intake & Yard Gate Walk-in
  | 'dispatch' // Manual accept + assign customer pickup requests
  | 'calendar' // Phase 5: Holiday Operations Calendar & Weekly Shift
  | 'outward' // Phase 6: Outward Mill Dispatches & Sales
  | 'analytics' // Phase 6: Financial P&L & Unit Economics
  | 'audits' // Phase 6: Fraud & Discrepancy Sentinel
  | 'users'; // RBAC Users & Staff Role Management

export interface DivisionOption {
  id: string;
  code: string;
  name: string;
  city?: string;
  state?: string;
  activePickups?: number;
}

interface AdminNavContextType {
  activeSection: AdminNavSection;
  setActiveSection: (sec: AdminNavSection) => void;
  selectedDivisionId: string;
  setSelectedDivisionId: (divId: string) => void;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  isMobileNavOpen: boolean;
  setIsMobileNavOpen: (open: boolean) => void;
  isBackendConnected: boolean;
  unassignedBulkCount: number;
  setUnassignedBulkCount: React.Dispatch<React.SetStateAction<number>>;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  divisions: DivisionOption[];
  /** Freelance-picker requests waiting for a decision (sidebar badge). */
  pendingPickerRequests: number;
  refreshPickerRequestCount: () => Promise<void>;
  /** Bumps whenever a picker request is raised/decided so open screens can reload. */
  pickerRequestEventTick: number;
}

const AdminNavContext = createContext<AdminNavContextType | undefined>(undefined);

export const AdminNavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { admin } = useAdminAuth();
  const adminId = admin?.userId;
  const [activeSection, setActiveSection] = useState<AdminNavSection>('pricing');
  const [selectedDivisionId, updateSelectedDivisionId] = useState<string>('all');
  const setSelectedDivisionId = useCallback((id: string) => { adminApiClient.setServiceLocation(id); updateSelectedDivisionId(id); if (adminId) { try { const key = 'aslikaata-dashboard-' + adminId; localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), location: id })); } catch { /* Storage is optional. */ } } }, [adminId]);
  const [divisions, setDivisions] = useState<DivisionOption[]>([
    { id: 'all', code: 'ALL', name: 'All Divisions (Network-Wide)' },
  ]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [sidebarPreferenceReadyFor, setSidebarPreferenceReadyFor] = useState<string | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isBackendConnected, setIsBackendConnected] = useState(false);
  const [unassignedBulkCount, setUnassignedBulkCount] = useState(0);
  const [unassignedEventTick, setUnassignedEventTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  const [pendingPickerRequests, setPendingPickerRequests] = useState(0);
  const [pickerRequestEventTick, setPickerRequestEventTick] = useState(0);

  const toggleSidebar = () => setIsSidebarCollapsed((prev) => !prev);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (!adminId) {
        setIsSidebarCollapsed(false);
        setSidebarPreferenceReadyFor(null);
        return;
      }
      setSidebarPreferenceReadyFor(null);
      try {
        setIsSidebarCollapsed(localStorage.getItem(`aslikaata-sidebar-collapsed-${adminId}`) === 'true');
      } catch {
        setIsSidebarCollapsed(false);
      }
      setSidebarPreferenceReadyFor(adminId);
    });
    return () => { active = false; };
  }, [adminId]);

  useEffect(() => {
    if (!adminId || sidebarPreferenceReadyFor !== adminId) return;
    try {
      localStorage.setItem(`aslikaata-sidebar-collapsed-${adminId}`, String(isSidebarCollapsed));
    } catch {
      // Sidebar preference is optional when browser storage is unavailable.
    }
  }, [adminId, isSidebarCollapsed, sidebarPreferenceReadyFor]);

  const refreshPickerRequestCount = useCallback(async () => {
    const res = await adminApiClient.get<{ pending: number }>('/admin/picker-requests/pending-count');
    if (res.success && res.data) setPendingPickerRequests(Number(res.data.pending) || 0);
  }, []);

  useEffect(() => {
    if (adminId) void Promise.resolve().then(refreshPickerRequestCount);
  }, [adminId, refreshPickerRequestCount]);

  useEffect(() => {
    if (!adminId) return; // not signed in (e.g. login page): nothing to load
    let active = true;
    const loadNavigationData = async () => {
      const [divisionRes, unassignedRes, requestedRes] = await Promise.all([
        adminApiClient.get<{ canConsolidate: boolean; items: { _id: string; name: string; code?: string; city?: string; state?: string; activePickups?: number }[] }>('/admin/dashboard/locations'),
        adminApiClient.get<{ total: number }>('/admin/dashboard/records?location=' + selectedDivisionId + '&status=SCHEDULED'),
        adminApiClient.get<{ total: number }>('/admin/dashboard/records?location=' + selectedDivisionId + '&status=REQUESTED'),
      ]);
      if (!active) return;
      if (divisionRes.success && Array.isArray(divisionRes.data?.items)) {
        const includeAll = Boolean(divisionRes.data.canConsolidate && divisionRes.data.items.length > 1);
        setDivisions([
          ...(includeAll ? [{ id: 'all', code: 'ALL', name: 'All Locations' }] : []),
          ...divisionRes.data.items.map((division) => ({
            id: division._id,
            code: division.code || '—',
            name: division.name || '—',
            city: division.city,
            state: division.state,
            activePickups: Number(division.activePickups || 0),
          })),
        ]);
      } else {
        // Do not leave the temporary "all" option in place after a failed
        // location request; pickup screens must not interpret it as a valid scope.
        setDivisions([]);
      }
      if (divisionRes.success && divisionRes.data?.items) {
        const includeAll = Boolean(divisionRes.data.canConsolidate && divisionRes.data.items.length > 1);
        const ids = [...(includeAll ? ['all'] : []), ...divisionRes.data.items.map((d: { _id: string }) => d._id)];
        let saved: { location?: string } | null = null;
        try { saved = JSON.parse(localStorage.getItem('aslikaata-dashboard-' + adminId) || 'null'); } catch { /* Storage is optional. */ }
        const defaultId = divisionRes.data.items.length === 1 ? divisionRes.data.items[0]._id : ids[0];
        if (ids.length) setSelectedDivisionId(divisionRes.data.items.length === 1 ? defaultId : saved?.location && ids.includes(saved.location) ? saved.location : defaultId);
      }
      setUnassignedBulkCount(
        (unassignedRes.success ? unassignedRes.data.total : 0) + (requestedRes.success ? requestedRes.data.total : 0),
      );
    };
    loadNavigationData();
    return () => { active = false; };
  }, [adminId, setSelectedDivisionId, selectedDivisionId, unassignedEventTick]);

  // Real-time Socket.IO Connection to NestJS Backend
  useEffect(() => {
    if (!adminId) return; // sockets require a valid token; connect only once signed in
    const socketUrl = getSocketBaseUrl();
    let socket: Socket | null = null;
    let onAccessTokenUpdated: (() => void) | null = null;
    let onSessionExpired: (() => void) | null = null;
    let onStorage: ((event: StorageEvent) => void) | null = null;

    try {
      socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        timeout: 5000,
        reconnectionAttempts: 10,
        // Resolved on every (re)connect so an expired access token is renewed first.
        auth: (cb) => {
          adminApiClient.getValidAccessToken().then((token) => cb(token ? { token } : {}));
        },
      });

      let hasConnectedOnce = false;
      socket.on('connect', () => {
        setIsBackendConnected(true);
        if (hasConnectedOnce) {
          window.dispatchEvent(new CustomEvent('aslikaata:admin-refresh', { detail: { reason: 'socket_reconnect' } }));
        }
        hasConnectedOnce = true;
      });

      socket.on('disconnect', () => {
        setIsBackendConnected(false);
      });

      socket.on('connect_error', () => {
        setIsBackendConnected(false);
      });

      const reauthorize = async () => {
        const token = await adminApiClient.getValidAccessToken();
        if (!token || !socket) return;
        socket.auth = { token };
        socket.disconnect();
        socket.connect();
      };
      onAccessTokenUpdated = () => { void reauthorize(); };
      onSessionExpired = () => { void reauthorize(); };
      onStorage = (event: StorageEvent) => {
        if (event.key === 'aslikaata_admin_access_token' || event.key === 'aslikaata_admin_refresh_token') {
          void reauthorize();
        }
      };
      socket.on('session.expired', onSessionExpired);
      window.addEventListener('aslikaata:access-token-updated', onAccessTokenUpdated);
      window.addEventListener('storage', onStorage);

      // Freelance-picker requests raised / decided (by anyone) -> keep badge + open list fresh
      socket.on('picker_request.created', () => {
        setPendingPickerRequests((c) => c + 1);
        setPickerRequestEventTick((t) => t + 1);
      });
      socket.on('picker_request.updated', () => {
        void refreshPickerRequestCount();
        setPickerRequestEventTick((t) => t + 1);
      });

      // Listen for unassigned pickup alerts
      socket.on('pickup.unassigned_alert', () => {
        setUnassignedEventTick((c) => c + 1);
      });
      socket.on('pickup.payment_details_changed', (payload: { pickupId?: string }) => {
        window.dispatchEvent(new CustomEvent('aslikaata:pickup-payment-details-changed', { detail: { pickupId: payload?.pickupId } }));
        window.dispatchEvent(new CustomEvent('aslikaata:admin-refresh', { detail: { pickupId: payload?.pickupId } }));
      });
      const onAdminPickupSync = (payload: { pickupId?: string }) => {
        window.dispatchEvent(new CustomEvent('aslikaata:admin-refresh', { detail: { pickupId: payload?.pickupId } }));
      };
      socket.on('pickup.created', onAdminPickupSync);
      socket.on('pickup.requested', onAdminPickupSync);
      socket.on('pickup.assigned', onAdminPickupSync);
      socket.on('pickup.status_changed', onAdminPickupSync);
      socket.on('pickup.completed', onAdminPickupSync);
      socket.on('pickup.activity', onAdminPickupSync);
      socket.on('summary.ready', onAdminPickupSync);
      socket.on('otp.verified', onAdminPickupSync);
      socket.on('settlement.completed', onAdminPickupSync);
      socket.on('employee.duty_changed', onAdminPickupSync);
    } catch {
      void Promise.resolve().then(() => setIsBackendConnected(false));
    }

    return () => {
      if (onAccessTokenUpdated) window.removeEventListener('aslikaata:access-token-updated', onAccessTokenUpdated);
      if (onStorage) window.removeEventListener('storage', onStorage);
      if (socket && onSessionExpired) socket.off('session.expired', onSessionExpired);
      if (socket) socket.disconnect();
      setIsBackendConnected(false);
    };
  }, [adminId, refreshPickerRequestCount]);

  return (
    <AdminNavContext.Provider
      value={{
        activeSection,
        setActiveSection,
        selectedDivisionId,
        setSelectedDivisionId,
        isSidebarCollapsed,
        setIsSidebarCollapsed,
        toggleSidebar,
        isMobileNavOpen,
        setIsMobileNavOpen,
        isBackendConnected,
        unassignedBulkCount,
        setUnassignedBulkCount,
        searchQuery,
        setSearchQuery,
        divisions,
        pendingPickerRequests,
        refreshPickerRequestCount,
        pickerRequestEventTick,
      }}
    >
      {children}
    </AdminNavContext.Provider>
  );
};

export const useAdminNav = () => {
  const ctx = useContext(AdminNavContext);
  if (!ctx) throw new Error('useAdminNav must be used within an AdminNavProvider');
  return ctx;
};
