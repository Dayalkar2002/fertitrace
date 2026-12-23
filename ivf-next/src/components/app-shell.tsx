'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, ReactNode, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { usePatient } from '@/contexts/patient-context';
import { PatientContextBar } from '@/components/patient-context-bar';
import { PatientSelectModal } from '@/components/patient-select-modal';
import { TopNav } from '@/components/top-nav';
import { NavIcon } from '@/components/nav-icons';
import { SmartLogo } from '@/components/smart-logo';
import { ScreenSkeletonLoader } from '@/components/screen-skeleton-loader';
import { SIDE_NAV_SECTIONS } from '@/lib/nav-config';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  toggleSidebar,
  setSidebarOpen,
  setShowPatientModal,
  setShowLogoutModal,
} from '@/store/slices/uiSlice';

import { LeftMenuItem, DEFAULT_LEFT_MENUS, TOP_NAV_MENUS } from '@/lib/nav-config';

function withScanValidate(items: LeftMenuItem[]): LeftMenuItem[] {
  const next = [...items];
  const getDef = (route: string) => DEFAULT_LEFT_MENUS.find((d) => d.route === route);
  const managedRoutes = ['/et', '/bt', '/consent', '/reports', '/communication'];
  const presentManaged = managedRoutes
    .map((r) => next.find((item) => item.route === r) || getDef(r))
    .filter((x): x is LeftMenuItem => Boolean(x));
  const cleaned = next.filter((item) => !managedRoutes.includes(item.route));
  const oocyteIdx = cleaned.findIndex((item) => item.route === '/oocyte-embryo');
  if (oocyteIdx >= 0) {
    cleaned.splice(oocyteIdx + 1, 0, ...presentManaged);
  } else {
    cleaned.push(...presentManaged);
  }
  if (cleaned.some((item) => item.route === '/scan-validate')) return cleaned;
  const scan: LeftMenuItem = {
    nodeId: 19,
    nodeName: 'scan_validate',
    label: 'Scan & Validate',
    route: '/scan-validate',
    icon: 'witness',
    orderIndex: 16,
    isActive: true,
  };
  const index = cleaned.findIndex((item) => item.route === '/label-printing' || item.route === '/smartcard');
  if (index < 0) return [...cleaned, scan];
  cleaned.splice(index + 1, 0, scan);
  return cleaned;
}

const NAV_HISTORY_STORAGE_KEY = 'fertitrace_nav_history';

function formatRouteLabel(url: string): string {
  const [path, qs] = url.split('?');
  const params = new URLSearchParams(qs || '');
  const tab = params.get('tab');
  const mod = params.get('module');
  const map: Record<string, string> = {
    '/dashboard': 'Dashboard',
    '/masters/patient': 'Patient Management',
    '/cycle/creation': 'Cycle Creation',
    '/cycle/entry': 'Cycle Retrieval',
    '/iui': 'IUI Module',
    '/sperm': 'Sperm Management',
    '/oocyte-embryo': 'Oocyte & Embryo',
    '/et': 'ET Module',
    '/bt': 'BT Module',
    '/insemination': mod ? `${mod.toUpperCase()} Entry` : 'IVF / ICSI Entry',
    '/consent': 'Consent Form',
    '/reports': 'Reports',
    '/communication': 'Communication',
    '/media': 'Media',
    '/witness': 'Witness System',
    '/inventory': 'Lab Inventory',
    '/audit': 'Audit Trails',
    '/masters': 'Master',
    '/smartcard': 'Smart Card',
    '/label-printing': 'Label Printing',
    '/scan-validate': 'Scan & Validate',
  };
  const base = map[path] || path.replace(/^\//, '').replace(/[/-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Dashboard';
  if (tab) {
    const tabLabel = tab.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return `${base} · ${tabLabel}`;
  }
  return base;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const dispatch = useAppDispatch();
  const { sidebarOpen, showPatientModal, showLogoutModal } = useAppSelector((state) => state.ui);
  const { user, logout } = useAuth();
  const { selectedPatient } = usePatient();
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [leftMenus, setLeftMenus] = useState<LeftMenuItem[]>(
    withScanValidate(DEFAULT_LEFT_MENUS)
  );
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    patient_management: true,
    communication: true,
  });
  const [isNavigating, setIsNavigating] = useState(false);
  const [previousUrl, setPreviousUrl] = useState<string | null>(null);
  const poppingBackRef = useRef(false);

  const queryStr = searchParams?.toString() || '';
  const currentFullUrl = queryStr ? `${pathname}?${queryStr}` : pathname;

  useEffect(() => {
    if (typeof window === 'undefined' || !currentFullUrl) return;
    try {
      const raw = sessionStorage.getItem(NAV_HISTORY_STORAGE_KEY);
      let stack: string[] = raw ? (JSON.parse(raw) as string[]) : [];
      if (!Array.isArray(stack)) stack = [];

      if (poppingBackRef.current) {
        poppingBackRef.current = false;
      } else if (stack[stack.length - 1] !== currentFullUrl) {
        stack.push(currentFullUrl);
        if (stack.length > 30) stack = stack.slice(-30);
        sessionStorage.setItem(NAV_HISTORY_STORAGE_KEY, JSON.stringify(stack));
      }

      setPreviousUrl(stack.length > 1 ? stack[stack.length - 2] : null);
    } catch {
      setPreviousUrl(null);
    }
  }, [currentFullUrl]);

  const handleGoPrevious = () => {
    if (typeof window !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(NAV_HISTORY_STORAGE_KEY);
        const stack: string[] = raw ? (JSON.parse(raw) as string[]) : [];
        if (Array.isArray(stack) && stack.length > 1) {
          stack.pop();
          const target = stack[stack.length - 1];
          sessionStorage.setItem(NAV_HISTORY_STORAGE_KEY, JSON.stringify(stack));
          setPreviousUrl(stack.length > 1 ? stack[stack.length - 2] : null);
          poppingBackRef.current = true;
          router.push(target);
          return;
        }
      } catch {
        // fallback below
      }
      if (window.history.length > 1) {
        router.back();
        return;
      }
    }
    router.push('/dashboard');
  };

  // Close mobile sidebar on route change or when navigation finishes
  useEffect(() => {
    setIsNavigating(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      dispatch(setSidebarOpen(false));
    }
  }, [pathname, searchParams, dispatch]);

  // Default sidebar to closed on mobile on initial mount
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      dispatch(setSidebarOpen(false));
    }
  }, [dispatch]);

  const closeMobileSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      dispatch(setSidebarOpen(false));
    }
  };

  // Turn on skeleton when clicking any navigation route link
  useEffect(() => {
    const handleLinkClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a');
      if (
        target &&
        target.href &&
        target.href.startsWith(window.location.origin) &&
        !target.target &&
        !target.href.includes('#') &&
        target.pathname !== window.location.pathname
      ) {
        setIsNavigating(true);
        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
          dispatch(setSidebarOpen(false));
        }
      }
    };
    document.addEventListener('click', handleLinkClick);
    return () => document.removeEventListener('click', handleLinkClick);
  }, [dispatch]);

  useEffect(() => {
    const MENU_CACHE_KEY = 'fertitrace_left_menus_v3';
    try {
      const cached = sessionStorage.getItem(MENU_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as LeftMenuItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLeftMenus(withScanValidate(parsed));
        }
      }
    } catch {
      // ignore cache errors
    }

    async function loadMenus() {
      try {
        const res = await fetch('/api/menus');
        const json = await res.json();
        if (json.success && json.leftMenu && json.leftMenu.length > 0) {
          const normalized = withScanValidate(
            json.leftMenu.filter(
              (item: LeftMenuItem) =>
                item.nodeName !== 'cryopreservation' &&
                item.label !== 'Cryopreservation'
            )
          );
          setLeftMenus(normalized);
          try {
            sessionStorage.setItem(MENU_CACHE_KEY, JSON.stringify(normalized));
          } catch {
            // ignore storage quota
          }
        }
      } catch {
        // use default fallback
      }
    }
    void loadMenus();
  }, []);

  const toggleExpand = (nodeName: string) => {
    setExpandedNodes((prev) => ({ ...prev, [nodeName]: !prev[nodeName] }));
  };

  useEffect(() => {
    if (searchParams.get('selectPatient') === '1') {
      dispatch(setShowPatientModal(true));
    }
  }, [searchParams, dispatch]);

  function isRouteActive(route: string): boolean {
    const [routePath, routeQuery] = route.split('?');
    if (routeQuery) {
      // Must match path and query parameters
      if (pathname !== routePath) return false;
      const targetParams = new URLSearchParams(routeQuery);
      let matches = true;
      targetParams.forEach((val, key) => {
        if (searchParams.get(key) !== val) {
          matches = false;
        }
      });
      return matches;
    }

    // If target route has no query, but current URL has specific query for another sub-module (e.g. mode=IUI),
    // don't mark default route as active if current query points elsewhere
    if (pathname === routePath) {
      // If we are on /sperm with mode=IUI, /sperm alone should not be considered active if other sub-routes match
      return true;
    }

    return pathname.startsWith(`${routePath}/`);
  }

  function isSubItemActive(subRoute: string): boolean {
    const [routePath, routeQuery] = subRoute.split('?');
    if (pathname !== routePath) return false;
    if (routeQuery) {
      const targetParams = new URLSearchParams(routeQuery);
      for (const [key, val] of targetParams.entries()) {
        if (searchParams.get(key) !== val) return false;
      }
      return true;
    }
    // Sub-item has no query (e.g. /sperm - default mode). It is only active if no conflicting search param is present
    return !searchParams.get('mode') && !searchParams.get('tab') && !searchParams.get('action');
  }

  function isParentActive(item: LeftMenuItem): boolean {
    const [base] = item.route.split('?');
    if (pathname === base || pathname.startsWith(`${base}/`)) return true;
    if (item.nodeName === 'cycle_management' && pathname.startsWith('/cycle/retrieval')) return true;
    if (item.subModules?.some((s) => isSubItemActive(s.route))) return true;
    return false;
  }

  const renderSidebarContent = (isMobile: boolean) => (
    <div className={`flex h-full ${isMobile ? 'w-[280px] max-w-[85vw]' : 'w-[250px]'} flex-col bg-[#181d38] text-white overflow-hidden`}>
      {/* Sidebar Brand Header */}
      <div className="border-b border-white/10 px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SmartLogo className="h-9 w-9" />
          <div>
            <div className="font-black text-lg tracking-tight text-white leading-none">
              FERTITRACE
            </div>
            <div className="text-[10px] font-medium text-slate-400 mt-1">
              IVF Lab System
            </div>
          </div>
        </div>

        {/* Mobile Close Button */}
        {isMobile && (
          <button
            type="button"
            onClick={closeMobileSidebar}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden transition"
            aria-label="Close sidebar"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {/* Sidebar Header Title */}
      <div className="px-5 pt-3.5 pb-1">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
          MAIN MENU
        </span>
      </div>

      {/* Sidebar Navigation Items */}
      <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {leftMenus.map((item) => {
          if (item.nodeName === 'logout') {
            return (
              <button
                key={item.nodeName}
                data-node={item.nodeName}
                type="button"
                onClick={() => {
                  if (isMobile) closeMobileSidebar();
                  dispatch(setShowLogoutModal(true));
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-all"
              >
                <NavIcon name={item.icon || 'logout'} className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          }

          const hasSubs = Boolean(item.subModules && item.subModules.length > 0);
          const isItemActive = hasSubs ? isParentActive(item) : isRouteActive(item.route);
          const isExpanded = expandedNodes[item.nodeName] ?? false;

          return (
            <div key={item.nodeName} className="space-y-0.5">
              <div
                data-node={item.nodeName}
                className={`flex items-center justify-between rounded-lg transition-all ${
                  isItemActive && !hasSubs
                    ? 'bg-[#6b46c1] text-white shadow-md font-semibold'
                    : isItemActive && hasSubs
                    ? 'bg-white/10 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Link
                  href={item.route}
                  onClick={() => {
                    if (isMobile) closeMobileSidebar();
                  }}
                  className="flex flex-1 items-center gap-3 px-3 py-2.5 text-sm font-medium"
                >
                  <NavIcon name={item.icon || 'dashboard'} className="h-4 w-4 shrink-0 opacity-90" />
                  <span className="truncate">{item.label}</span>
                  {item.badgeText && (
                    <span className="ml-auto rounded-full bg-indigo-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                      {item.badgeText}
                    </span>
                  )}
                </Link>
                {hasSubs && (
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.nodeName)}
                    className="px-2 py-2.5 text-slate-400 hover:text-white transition"
                    title="Toggle sub-modules"
                  >
                    <svg
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Sub-modules */}
              {hasSubs && isExpanded && (
                <div className="ml-4 pl-3 border-l border-white/15 space-y-0.5 pt-0.5 pb-1">
                  {item.subModules!.map((sub) => {
                    const subActive = isSubItemActive(sub.route);
                    return (
                      <Link
                        key={sub.nodeName}
                        data-node={sub.nodeName}
                        href={sub.route}
                        onClick={() => {
                          if (isMobile) closeMobileSidebar();
                        }}
                        className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all ${
                          subActive
                            ? 'bg-[#6b46c1] text-white font-semibold shadow-xs'
                            : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            subActive ? 'bg-white' : 'bg-slate-400 opacity-60'
                          }`}
                        />
                        <span className="truncate">{sub.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Mobile-only Quick Access to Top Nav Menus */}
        {isMobile && (
          <div className="pt-3 pb-1 border-t border-white/10 lg:hidden">
            <div className="px-2 pb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                TOP MENUS &amp; QUICK ACCESS
              </span>
            </div>
            <div className="space-y-0.5">
              <Link
                href="/masters"
                onClick={closeMobileSidebar}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white rounded-lg transition"
              >
                <NavIcon name="masters" className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate">Master Directory (30+)</span>
              </Link>
              <Link
                href="/label-printing"
                onClick={closeMobileSidebar}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white rounded-lg transition"
              >
                <NavIcon name="label" className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate">Barcode Label Printing</span>
              </Link>
              <Link
                href="/cryonavigation"
                onClick={closeMobileSidebar}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white rounded-lg transition"
              >
                <NavIcon name="cryo" className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate">Cryonavigation</span>
              </Link>
              <Link
                href="/reports/art-cycle"
                onClick={closeMobileSidebar}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white rounded-lg transition"
              >
                <NavIcon name="reports" className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate">ART Cycle Report</span>
              </Link>
              <Link
                href="/reports/andrology/iui"
                onClick={closeMobileSidebar}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white rounded-lg transition"
              >
                <NavIcon name="reports" className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate">IUI Report</span>
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* Sidebar Footer */}
      <div className="border-t border-white/10 p-3.5 text-center">
        <div className="font-bold tracking-wider text-white text-xs">FERTITRACE</div>
        <div className="text-[10px] text-slate-400 mt-0.5">Version 2.0.0 · Mobile Friendly</div>
      </div>
    </div>
  );

  return (
    <>
      <div className="flex h-screen overflow-hidden bg-[#f4f6fa] text-slate-800">
        {/* Desktop In-Flow Sidebar: Toggles width in-flow beside main content, NEVER overlays in normal desktop window */}
        <aside
          className={`hidden lg:block ${
            sidebarOpen ? 'w-[250px]' : 'w-0'
          } sticky top-0 h-screen shrink-0 overflow-hidden transition-all duration-200 z-30 print:hidden`}
        >
          {renderSidebarContent(false)}
        </aside>

        {/* Mobile Off-Canvas Drawer (Only active on screens below lg) */}
        <div
          className={`fixed inset-0 z-50 lg:hidden transition-all duration-300 ${
            sidebarOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
          }`}
        >
          {/* Mobile Backdrop Overlay */}
          <div
            className={`fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity duration-300 ${
              sidebarOpen ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={closeMobileSidebar}
            aria-hidden="true"
          />

          {/* Slide-out Mobile Drawer */}
          <aside
            className={`fixed inset-y-0 left-0 z-50 flex h-full w-[280px] max-w-[85vw] flex-col bg-[#181d38] text-white shadow-2xl transition-transform duration-300 ease-in-out ${
              sidebarOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>

        {/* Main Content Workspace */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {/* Top Navbar */}
          <header className="sticky top-0 z-20 border-b border-slate-200 bg-white shadow-sm print:hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5 md:px-5">
              {/* Left Side: Logo & Menu Toggle */}
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3 md:gap-4">
                <button
                  type="button"
                  onClick={() => dispatch(toggleSidebar())}
                  className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 transition active:scale-95"
                  aria-label="Toggle sidebar"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </svg>
                </button>

                {(previousUrl || pathname !== '/dashboard') && (
                  <button
                    type="button"
                    onClick={handleGoPrevious}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition active:scale-95"
                    aria-label={previousUrl ? `Go back to ${formatRouteLabel(previousUrl)}` : 'Previous page'}
                    title={previousUrl ? `Previous: ${formatRouteLabel(previousUrl)}` : 'Previous page'}
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                )}

                {/* Logo Brand */}
                <Link href="/dashboard" className="flex shrink-0 items-center gap-2">
                  <SmartLogo className="h-8 w-8 sm:h-9 sm:w-9 shrink-0" />
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="text-base sm:text-lg font-black tracking-tight text-[#1d4ed8]">
                        FERTITRACE
                      </span>
                    </div>
                    <div className="hidden sm:block text-[10px] font-medium text-slate-500 leading-none">
                      IVF Laboratory Management System
                    </div>
                  </div>
                </Link>

                {/* Top Navigation Bar (desktop) */}
                <div className="ml-2 hidden min-w-0 flex-1 lg:flex">
                  <TopNav />
                </div>
              </div>

              {/* Right Side Tools & User Profile */}
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => dispatch(setShowPatientModal(true))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-xs font-semibold text-[#6b46c1] hover:bg-purple-100 transition shrink-0"
                  title={selectedPatient ? `Active Patient: ${selectedPatient.name}` : 'Select Patient'}
                >
                  <span className="text-xs">👤</span>
                  <span className="hidden sm:inline max-w-[160px] xl:max-w-[190px] truncate">
                    {selectedPatient ? selectedPatient.name : 'Select Patient'}
                  </span>
                  <span className="sm:hidden text-[10px] font-bold max-w-[80px] truncate">
                    {selectedPatient ? selectedPatient.name.split(' ')[0] : 'Patient'}
                  </span>
                </button>

                {/* User Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setUserDropdownOpen((v) => !v)}
                    className="flex items-center gap-1.5 sm:gap-2 rounded-lg p-1 hover:bg-slate-100 transition"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-100 text-[#6b46c1] font-bold text-xs shrink-0">
                      Dr
                    </div>
                    <div className="text-left hidden sm:block">
                      <div className="text-xs font-bold text-slate-900 leading-tight">
                        Dr. Admin
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">Administrator</div>
                    </div>
                    <svg className="h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>

                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg z-50">
                      <div className="border-b border-slate-100 px-4 py-2">
                        <p className="text-xs font-bold text-slate-800">
                          {user?.userName || user?.userLoginName || 'Dr. Admin'}
                        </p>
                        <p className="text-[10px] text-slate-500">Dr.Admin@fertitrace.com</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          dispatch(setShowPatientModal(true));
                          setUserDropdownOpen(false);
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {selectedPatient ? `Patient: ${selectedPatient.name}` : 'Select Patient'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUserDropdownOpen(false);
                          dispatch(setShowLogoutModal(true));
                        }}
                        className="w-full px-4 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>

          {/* Patient Context Bar if active */}
          {selectedPatient && (
            <div className="border-b border-slate-200/70 bg-white/95 px-3 py-1.5 sm:px-5 print:hidden">
              <PatientContextBar
                patient={selectedPatient}
                onSelectPatient={() => dispatch(setShowPatientModal(true))}
              />
            </div>
          )}

          {/* Main Workspace with Instant Skeleton Loading & Top Progress Line */}
          <main className="relative flex-1 p-3 sm:p-4 md:px-6 md:py-4 bg-[#f4f6fa] print:bg-white print:p-0">
            {isNavigating && (
              <div className="fixed top-0 left-0 right-0 z-[9999] h-1 bg-gradient-to-r from-[#6345A6] via-[#7c3aed] to-emerald-400 animate-pulse shadow-xs" />
            )}
            <Suspense fallback={<ScreenSkeletonLoader />}>
              {isNavigating ? <ScreenSkeletonLoader /> : children}
            </Suspense>
          </main>
        </div>
      </div>

      <PatientSelectModal open={showPatientModal} onClose={() => dispatch(setShowPatientModal(false))} />

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-900/5">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-600">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </div>

            <h3 className="text-center text-lg font-bold text-slate-900">Confirm Logout</h3>
            <p className="mt-1 text-center text-xs text-slate-500 font-medium">
              Are you sure you want to logout from FERTITRACE?
            </p>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => dispatch(setShowLogoutModal(false))}
                className="flex-1 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch(setShowLogoutModal(false));
                  logout();
                }}
                className="flex-1 rounded-xl bg-red-600 hover:bg-red-700 py-2.5 text-xs font-semibold text-white shadow-sm transition"
              >
                Yes, Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
