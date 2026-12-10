import { Button } from '../ui';
import React, { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  MapPin,
  UserCheck,
  ChevronDown,
  LogOut,
  KeyRound,
  RefreshCw,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAdminNav } from '../../context/AdminNavContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { ChangePasswordModal } from './ChangePasswordModal';

const serviceLocationLabel = (location: { name: string; city?: string; state?: string }) => {
  const isVijayawada = /vijayawada/i.test(`${location.city || ''} ${location.name}`);
  const city = isVijayawada ? 'Vijayawada' : location.city || location.name;
  const state = location.state || (isVijayawada ? 'Andhra Pradesh' : '');
  return [city, state].filter(Boolean).join(', ');
};

export const AdminTopHeader: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const handleGlobalRefresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aslikaata:admin-refresh'));
    }
    router.refresh();
    setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    setTimeout(() => setIsRefreshing(false), 600);
  };
  const {
    selectedDivisionId,
    setSelectedDivisionId,
    isBackendConnected,
    searchQuery,
    setSearchQuery,
    divisions,
    isMobileNavOpen,
    setIsMobileNavOpen,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
  } = useAdminNav();
  const { admin, logout } = useAdminAuth();
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);

  const titles: Record<string, string> = {
    '/': 'Dashboard', '/pickups': 'Pickup Management', '/customers': 'Customers',
    '/dispatch': 'Dispatch', '/pricing': 'Scrap Rates', '/fleet': 'Fleet & Vehicles',
    '/workforce': 'Workforce', '/inward': 'Purchases & Intake', '/calendar': 'Operations Calendar',
    '/outward': 'Sales', '/analytics': 'Reports & Analytics', '/audits': 'Audit Logs',
    '/users': 'Roles & Permissions', '/picker-requests': 'Picker Requests',
    '/scheduling': 'Pickup Scheduling', '/service-areas': 'Service Areas', '/weight-ranges': 'Weight Ranges',
  };
  const sectionTitle = titles[pathname] || 'Admin';

  const roleLabel = (admin?.role || '').replace(/_/g, ' ');
  const activeLocationOptions = divisions.filter((division) => division.id !== 'all');
  const singleLocation = activeLocationOptions.length === 1 ? activeLocationOptions[0] : null;
  const singleLocationLabel = singleLocation ? serviceLocationLabel(singleLocation) : '';

  return (
    <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-1">
      {/* Left: Active Section & Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <Button
          className="hidden md:inline-flex size-9 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-emerald-800"
          aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        >
          {isSidebarCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </Button>
        <Button className="md:hidden text-brand p-2 rounded-lg" aria-label="Open navigation" aria-expanded={isMobileNavOpen} aria-controls="admin-navigation" onClick={() => { setIsSidebarCollapsed(false); setIsMobileNavOpen(true); }}><Menu className="size-5" /></Button>
        <h1 className="text-sm md:text-base font-bold text-slate-900 tracking-tight truncate">
          {sectionTitle}
        </h1>
      </div>

      {/* Right Controls: Division Filter, Search, WebSocket, Alerts, Role Switcher */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 max-w-full">
        {/* Division Selector */}
        {singleLocation && (
          <div aria-label="Service Location" className="flex min-w-0 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span className="max-w-[170px] truncate sm:max-w-none">{singleLocationLabel}</span>
          </div>
        )}
        <div className={`relative min-w-0 ${singleLocation ? 'hidden' : ''}`}>
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2.5 text-xs font-bold text-slate-700 hover:border-slate-300 transition-colors">
            <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span
              aria-label="Division"
              className="max-w-[160px] sm:max-w-[200px] text-xs font-bold text-slate-800 pr-1 truncate"
            >
              Vijayawada, Andhra Pradesh
            </span>
          </div>
        </div>

        {/* Global Search Bar */}
        <div className="relative hidden xl:block w-48 2xl:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input aria-label="Search pickup, vehicle, employee..."
            type="text"
            placeholder="Search pickup, vehicle, employee..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-emerald-600 focus:bg-white transition-all font-medium"
          />
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 bg-slate-200 px-1 py-0.5 rounded">
            ⌘K
          </span>
        </div>

        {/* CF-02 Global Manual Refresh */}
        <Button
          onClick={handleGlobalRefresh}
          disabled={isRefreshing}
          title={lastUpdated ? `Last updated: ${lastUpdated}` : 'Refresh Admin data'}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-700' : ''}`} />
          <span className="hidden md:inline">{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
        </Button>

        {/* Real-time Connection Indicator */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
            isBackendConnected
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
          title={
            isBackendConnected
              ? 'Connected to NestJS WebSocket (Port 4000)'
              : 'Realtime connection unavailable'
          }
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isBackendConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            }`}
          />
          <span className="hidden sm:inline">
            {isBackendConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>

        {/* Signed-in staff member */}
        <div className="relative">
          <Button
            onClick={() => setIsRoleDropdownOpen((prev) => !prev)}
            aria-label="Account menu"
            aria-expanded={isRoleDropdownOpen}
            className="flex items-center gap-1.5 bg-emerald-50/70 hover:bg-emerald-100 border border-emerald-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-brand transition-colors cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{roleLabel || 'STAFF'}</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </Button>

          {isRoleDropdownOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 bg-white rounded-md shadow-sm border border-slate-200 p-2 z-50 animate-in fade-in duration-150">
              <div className="px-2 py-1.5 border-b border-slate-100 mb-1">
                <span className="text-xs font-extrabold text-slate-800 block">{admin?.name}</span>
                <span className="text-[11px] text-slate-500 block truncate">{admin?.email}</span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  {roleLabel}
                </span>
              </div>
              <Button
                onClick={() => {
                  setIsRoleDropdownOpen(false);
                  setIsChangePasswordOpen(true);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Change Password
              </Button>
              <Button
                onClick={() => {
                  setIsRoleDropdownOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </Button>
            </div>
          )}
        </div>
      </div>
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        onSuccess={() => logout()}
      />
    </header>
  );
};
