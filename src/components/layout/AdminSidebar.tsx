"use client";

import { Button } from '../ui';
import React, { useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  TrendingUp,
  Truck,
  Users,
  PackagePlus,
  Calendar,
  SendHorizontal,
  BarChart3,
  ShieldAlert,
  LogOut,
  Building2,
  Layers,
  UserCog,
  LayoutDashboard,
  ClipboardList,
  Camera,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useAdminNav, AdminNavSection } from '../../context/AdminNavContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { canAccessPath, ROLE_LABELS } from '../../lib/permissions';

interface NavItem {
  id: AdminNavSection | 'dashboard' | 'picker-requests' | 'pickups' | 'pickup-evidence' | 'customers' | 'service-areas' | 'weight-ranges' | 'scheduling' | 'finance';
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  groupTitle: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupTitle: 'Overview & Operations',
    items: [
      {
        id: 'dashboard',
        href: '/',
        label: 'Dashboard',
        icon: LayoutDashboard,
      },
      {
        id: 'pickups',
        href: '/pickups',
        label: 'Pickup Management',
        icon: ClipboardList,
      },
      {
        id: 'pickup-evidence',
        href: '/pickups/evidence',
        label: 'Pickup Photo Evidence',
        icon: Camera,
      },
      {
        id: 'customers',
        href: '/customers',
        label: 'Customers',
        icon: Users,
      },
      {
        id: 'inward',
        href: '/inward',
        label: 'Purchases & Intake',
        icon: PackagePlus,
      },
    ],
  },
  {
    groupTitle: 'Scrap',
    items: [
      {
        id: 'weight-ranges',
        href: '/weight-ranges',
        label: 'Weight Ranges',
        icon: Layers,
      },
      {
        id: 'pricing',
        href: '/pricing',
        label: 'Scrap Rates',
        icon: TrendingUp,
      },
      {
        id: 'outward',
        href: '/outward',
        label: 'Buyers & Sales',
        icon: SendHorizontal,
      },
    ],
  },
  {
    groupTitle: 'Logistics',
    items: [
      {
        id: 'scheduling',
        href: '/scheduling',
        label: 'Pickup Scheduling',
        icon: Calendar,
      },
      {
        id: 'service-areas',
        href: '/service-areas',
        label: 'Service Areas',
        icon: Building2,
      },
      {
        id: 'fleet',
        href: '/fleet',
        label: 'Fleet & Vehicles',
        icon: Truck,
      },
      {
        id: 'calendar',
        href: '/calendar',
        label: 'Operations Calendar',
        icon: Calendar,
      },
    ],
  },
  {
    groupTitle: 'Workforce & System',
    items: [
      {
        id: 'workforce',
        href: '/workforce',
        label: 'Workforce',
        icon: Users,
      },
      {
        id: 'picker-requests',
        href: '/picker-requests',
        label: 'Picker Requests',
        icon: UserPlus,
      },
      {
        id: 'users',
        href: '/users',
        label: 'Roles & Permissions',
        icon: UserCog,
      },
    ],
  },
  {
    groupTitle: 'Reports & Audit',
    items: [
      {
        id: 'finance',
        href: '/finance',
        label: 'Finance & Payouts',
        icon: Wallet,
      },
      {
        id: 'analytics',
        href: '/analytics',
        label: 'Reports & Analytics',
        icon: BarChart3,
      },
      {
        id: 'audits',
        href: '/audits',
        label: 'Audit Logs',
        icon: ShieldAlert,
      },
    ],
  },
];

export const AdminSidebar: React.FC = () => {
  const pathname = usePathname();
  const { isSidebarCollapsed, unassignedBulkCount, setActiveSection, isMobileNavOpen, setIsMobileNavOpen } =
    useAdminNav();
  const { admin, logout } = useAdminAuth();
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isMobileNavOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const controls = () => Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? []).filter(element => element.getClientRects().length > 0);
    controls()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileNavOpen(false);
      if (event.key === 'Tab') {
        const items = controls();
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); document.body.style.overflow = previousOverflow; previous?.focus(); };
  }, [isMobileNavOpen, setIsMobileNavOpen]);

  return (
    <>
    {isMobileNavOpen && <Button aria-label="Close navigation" onClick={() => setIsMobileNavOpen(false)} className="fixed inset-0 z-30 bg-black/40 md:hidden" />}
    <aside ref={sidebarRef} id="admin-navigation" role={isMobileNavOpen ? 'dialog' : undefined} aria-modal={isMobileNavOpen || undefined} aria-label="Main navigation" data-mobile-open={isMobileNavOpen}
      className={`admin-sidebar h-dvh fixed left-0 md:sticky shrink-0 top-0 bg-sidebar text-sidebar-foreground flex flex-col justify-between transition-all duration-300 z-40 select-none border-r border-border ${
        isSidebarCollapsed ? 'w-16' : 'w-64'
      }`}
    >
      {/* Top Branding & Workspace Identity */}
      <div>
        <div className="h-16 flex items-center justify-between px-4 border-b border-border bg-white">
          <Link href="/" className="flex items-center gap-3 overflow-hidden group">
            <div className="w-9 h-9 rounded-md bg-white p-1 flex items-center justify-center shrink-0">
              <Image
                src="/logo.png"
                alt="ASLI KAATA Logo"
                width={32}
                height={32}
                className="object-contain"
                priority
              />
            </div>
            {!isSidebarCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold tracking-widest text-primary uppercase truncate leading-tight">
                  ASLI KAATA
                </span>
                <span className="text-[11px] font-bold text-muted-foreground tracking-wider uppercase truncate">
                  REAL WEIGHT. REAL VALUE.
                </span>
              </div>
            )}
          </Link>

          <Button aria-label="Close navigation" onClick={() => setIsMobileNavOpen(false)} className="md:hidden text-primary p-2"><X className="size-5" /></Button>

        </div>

        {/* Unassigned Quick Notification Pill */}
        {!isSidebarCollapsed && unassignedBulkCount > 0 && canAccessPath(admin?.role, '/pickups') && (
          <Link
            href="/pickups?quick=unassigned&dispatchTools=1"
            className="mx-3 mt-3 px-3 py-2 rounded-md bg-cream border border-amber-200 flex items-center justify-between text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>{unassignedBulkCount} Pickups Awaiting Assign</span>
            </div>
          </Link>
        )}

        {/* Navigation Group Sections */}
        <div className="px-2 py-3 space-y-4 overflow-y-auto max-h-[calc(100dvh-160px)]">
          {NAV_GROUPS.map((group) => ({
            ...group,
            items: group.items.filter((item) => canAccessPath(admin?.role, item.href)),
          }))
            .filter((group) => group.items.length > 0)
            .map((group, gIdx) => (
            <div key={gIdx} className="space-y-1">
              {!isSidebarCollapsed && (
                <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  {group.groupTitle}
                </p>
              )}

              {group.items.map((item) => {
                const IconComponent = item.icon;
                const isActive =
                  item.href === '/'
                    ? pathname === '/'
                    : (pathname === item.href || pathname.startsWith(`${item.href}/`)) &&
                      !(item.href === '/pickups' && (pathname === '/pickups/evidence' || pathname.startsWith('/pickups/evidence/')));

                return (
                  <Link
                    key={`${group.groupTitle}:${item.href}`}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      setIsMobileNavOpen(false);
                      if (item.id !== 'dashboard' && item.id !== 'picker-requests' && item.id !== 'pickups' && item.id !== 'pickup-evidence' && item.id !== 'customers' && item.id !== 'service-areas' && item.id !== 'weight-ranges' && item.id !== 'scheduling') {
                        setActiveSection(item.id as AdminNavSection);
                      }
                    }}
                    className={`relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium text-sidebar-foreground transition-colors group cursor-pointer ${
                      isActive
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent'
                        : 'text-sidebar-foreground hover:bg-muted'
                    } ${isSidebarCollapsed ? 'justify-center' : ''}`}
                    title={isSidebarCollapsed ? item.label : undefined}
                  >
                    {isActive && <span aria-hidden="true" className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary" />}
                    <IconComponent
                      className={`w-4 h-4 shrink-0 transition-transform ${
                        isActive ? 'text-primary' : 'text-muted-foreground'
                      }`}
                    />

                    {!isSidebarCollapsed && (
                      <span className="min-w-0 flex-1 whitespace-normal break-words">{item.label}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Bottom User Profile & Status */}
      <div className="p-3 border-t border-border bg-white">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-full bg-emerald-700 border border-emerald-500 flex items-center justify-center font-bold text-xs text-white shrink-0">
              {admin?.name?.charAt(0) || 'A'}
            </div>

            {!isSidebarCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-slate-900 truncate leading-tight">
                  {admin?.name || 'Administrator'}
                </span>
                <span className="text-[11px] text-muted-foreground font-bold truncate">
                  {(admin?.role && ROLE_LABELS[admin.role]) || 'Staff'}
                </span>
              </div>
            )}
          </div>

          <Button aria-label="Sign Out"
            onClick={logout}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </aside>
    </>
  );
};
