'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { usePatient } from '@/contexts/patient-context';
import { NavIcon } from '@/components/nav-icons';
import { fetchDashboardSummary } from '@/lib/services/dashboard';
import { listMasterPatients } from '@/lib/services/masters';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  setDashboardSummary,
  setDashboardPatientCount,
  setDashboardLoading,
  setDashboardError,
} from '@/store/slices/dashboardSlice';
import { fetchQuickAccess, QuickAccessItem } from '@/lib/services/quick-access';
import { QuickAccessManagerModal } from '@/components/quick-access-manager-modal';

const DONUT_RADIUS = 14.5;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

const SCHEDULE_TONE_CLASSES = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  purple: 'bg-purple-50 text-[#6345A6] border-purple-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  sky: 'bg-sky-50 text-sky-700 border-sky-200',
} as const;

const ALERT_TONE_CLASSES = {
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
} as const;

export default function DashboardPage() {
  const { token, user } = useAuth();
  const { selectedPatient } = usePatient();
  const dispatch = useAppDispatch();
  const { summary, patientCount, loading, lastUpdated } = useAppSelector((state) => state.dashboard);
  const [quickAccessModules, setQuickAccessModules] = useState<QuickAccessItem[]>([]);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

  const loadQuickAccess = useCallback(async () => {
    try {
      const res = await fetchQuickAccess(token || undefined, {
        userId: user?.id,
        loginName: user?.userName || 'admin',
      });
      if (res.items && res.items.length > 0) {
        setQuickAccessModules(res.items);
      }
    } catch (e) {
      console.warn('Failed to fetch quick access modules, using default layout:', e);
    }
  }, [token, user?.id, user?.userName]);

  useEffect(() => {
    void loadQuickAccess();
  }, [loadQuickAccess]);

  const themeClasses: Record<string, string> = {
    purple: 'bg-purple-100 text-[#6345A6]',
    blue: 'bg-blue-100 text-blue-600',
    teal: 'bg-teal-100 text-teal-600',
    emerald: 'bg-emerald-100 text-emerald-600',
    pink: 'bg-pink-100 text-pink-600',
    sky: 'bg-sky-100 text-sky-600',
    amber: 'bg-amber-100 text-amber-700',
    rose: 'bg-rose-100 text-rose-600',
    indigo: 'bg-indigo-100 text-indigo-600',
  };

  const displayModules =
    quickAccessModules.length > 0
      ? quickAccessModules
      : [
          { moduleKey: 'patient_management', title: 'Patient Management', description: 'Demographics & Directory', icon: 'patient', route: '/masters/patient', colorTheme: 'purple', orderIndex: 1, isPinned: true, isActive: true },
          { moduleKey: 'barcode_printing', title: 'Barcode Label Printing', description: 'Dish, Tube & Straw Labels', icon: 'label', route: '/label-printing', colorTheme: 'indigo', orderIndex: 2, isPinned: true, isActive: true },
          { moduleKey: 'scan_validate', title: 'Scan & Validate', description: 'TC22 barcode and QR lookup', icon: 'witness', route: '/scan-validate', colorTheme: 'emerald', orderIndex: 2, isPinned: true, isActive: true },
          { moduleKey: 'cycle_creation', title: 'Cycle Creation', description: 'Start a new ART cycle', icon: 'cycle', route: '/cycle/creation', colorTheme: 'blue', orderIndex: 3, isPinned: true, isActive: true },
          { moduleKey: 'cycle_summary', title: 'Cycle Summary', description: 'All cycles taken by the patient', icon: 'cycle', route: '/cycle/summary', colorTheme: 'sky', orderIndex: 3, isPinned: true, isActive: true },
          { moduleKey: 'cycle_management', title: 'Cycle Retrieval Screen', description: 'Oocyte & semen source', icon: 'cycle', route: '/cycle/entry', colorTheme: 'indigo', orderIndex: 4, isPinned: true, isActive: true },
          { moduleKey: 'sperm_management', title: 'Sperm Processing', description: 'Semen Analysis & Prep', icon: 'sperm', route: '/sperm', colorTheme: 'teal', orderIndex: 5, isPinned: true, isActive: true },
          { moduleKey: 'oocyte_management', title: 'Oocyte & Embryo', description: 'OPU & Culturing', icon: 'embryo', route: '/oocyte-embryo', colorTheme: 'pink', orderIndex: 6, isPinned: true, isActive: true },
          { moduleKey: 'cryopreservation', title: 'Cryopreservation', description: 'Straws & Tanks', icon: 'cryo', route: '/sperm?mode=Cryopreservation', colorTheme: 'sky', orderIndex: 7, isPinned: true, isActive: true },
          { moduleKey: 'witness_system', title: 'Witness Verification', description: 'RFID & Mismatch Shield', icon: 'witness', route: '/witness', colorTheme: 'emerald', orderIndex: 8, isPinned: true, isActive: true },
          { moduleKey: 'reports_analytics', title: 'Reports', description: 'Compliance & Summary Records', icon: 'reports', route: '/reports', colorTheme: 'amber', orderIndex: 9, isPinned: true, isActive: true },
        ];

  const [currentTime, setCurrentTime] = useState<string>('');
  const [currentDate, setCurrentDate] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentDate(
        now.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          weekday: 'short',
        })
      );
      setCurrentTime(
        now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
    };

    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadStats = useCallback(async () => {
    if (!token) return;
    dispatch(setDashboardLoading(true));
    try {
      const [sumRes, patRes] = await Promise.allSettled([
        fetchDashboardSummary(token, { patId: selectedPatient?.id }),
        listMasterPatients(token),
      ]);

      if (sumRes.status === 'fulfilled' && sumRes.value) {
        dispatch(setDashboardSummary(sumRes.value));
      }
      if (patRes.status === 'fulfilled' && patRes.value) {
        dispatch(setDashboardPatientCount(patRes.value.length));
      }
    } catch (err) {
      console.error('Failed to load dashboard stats:', err);
      dispatch(setDashboardError(err instanceof Error ? err.message : 'Failed to load stats.'));
    } finally {
      dispatch(setDashboardLoading(false));
    }
  }, [token, selectedPatient?.id, dispatch]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  // Dynamic KPI values from live database
  const kpis = summary?.kpis;
  const totalPatientsVal = patientCount > 0 ? patientCount : (kpis?.patients ?? 0);
  const activeCyclesVal = kpis?.cycles ?? 0;
  const oocytesVal = kpis?.oocytes ?? 0;
  const embryosVal = kpis?.embryos ?? 0;
  const cryoVal = kpis?.cryo ?? 0;
  const witnessVal = kpis?.witness ?? 0;

  // Dynamic Cycle Status Breakdown donut segments
  const cycleBreakdown = summary?.cycleBreakdown;
  const breakdownItems = useMemo(
    () =>
      cycleBreakdown?.items || [
        { key: 'stimulation', label: 'Stimulation / Active', count: 0, pct: 0, color: '#6345A6', dotClass: 'bg-[#6345A6]' },
        { key: 'retrieved', label: 'Oocyte Retrieved', count: 0, pct: 0, color: '#16a34a', dotClass: 'bg-green-600' },
        { key: 'lab', label: 'IVF / ICSI Lab', count: 0, pct: 0, color: '#ea580c', dotClass: 'bg-orange-600' },
        { key: 'transfer', label: 'ET / BT Transfer', count: 0, pct: 0, color: '#0284c7', dotClass: 'bg-sky-600' },
      ],
    [cycleBreakdown]
  );

  const donutSegments = useMemo(() => {
    const sum = breakdownItems.reduce((acc, item) => acc + item.count, 0);
    let offset = 0;
    return breakdownItems.map((item) => {
      const length = sum > 0 ? (item.count / sum) * DONUT_CIRCUMFERENCE : 0;
      const seg = { ...item, length, offset };
      offset -= length;
      return seg;
    });
  }, [breakdownItems]);

  // Dynamic Embryo Culturing stage bars
  const embryoStages = useMemo(
    () =>
      summary?.embryoStages || [
        { day: 'Day 1', label: '2PN', val: 0, colorClass: 'bg-blue-600' },
        { day: 'Day 2', label: 'Cleaved', val: 0, colorClass: 'bg-emerald-600' },
        { day: 'Day 3', label: 'ET Grid', val: 0, colorClass: 'bg-orange-500' },
        { day: 'Day 5', label: 'Blastocyst', val: 0, colorClass: 'bg-[#6345A6]' },
        { day: 'Day 6', label: 'Cryo', val: 0, colorClass: 'bg-teal-500' },
      ],
    [summary?.embryoStages]
  );

  const maxEmbryoStage = Math.max(1, ...embryoStages.map((s) => s.val));
  const scheduleItems = summary?.schedule || [];
  const notifications = summary?.notifications || [];
  const witnessLogs = summary?.witnessLogs || [];

  return (
    <div className="space-y-5 font-sans text-slate-800 selection:bg-purple-500 selection:text-white">
      {/* 1. Welcome Header, Live Clock & Quick Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              IVF Lab Dashboard
            </h1>
            {loading ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-[#6345A6] animate-pulse">
                Syncing live data…
              </span>
            ) : lastUpdated ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live DB
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-slate-500">
            Welcome back, <span className="font-bold text-[#6345A6]">{user?.userName || 'Dr. Admin'}</span> · Real-time laboratory witnessing &amp; clinical overview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200/90 bg-white px-3 text-xs shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/15" />
            <span className="font-semibold text-slate-700">{currentDate || 'Loading…'}</span>
            <span className="h-3.5 w-px bg-slate-200" />
            <span className="font-mono font-bold tabular-nums text-[#6345A6]">
              {currentTime || '00:00:00 AM'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void loadStats()}
            disabled={loading}
            title="Refresh live dashboard stats"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[#6345A6]' : 'text-slate-500'}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M23 4v6h-6M1 20v-6h6" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
            </svg>
            Refresh
          </button>

          <Link
            href="/scan-validate"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs transition hover:border-purple-300 hover:bg-purple-50 hover:text-[#6345A6]"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M7 12h10" />
            </svg>
            Scan Dish
          </Link>

          <Link
            href="/cycle/creation"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6345A6] to-indigo-600 px-3.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            New Cycle
          </Link>
        </div>
      </div>

      {/* 2. Top 6 Dynamic Metric Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6">
        {[
          {
            title: 'Total Patients',
            count: totalPatientsVal.toLocaleString(),
            sub: 'Registered Patients',
            icon: 'patient',
            href: '/masters/patient',
            bg: 'border-purple-200/80 hover:border-purple-300',
            iconBg: 'bg-[#6345A6] text-white',
          },
          {
            title: 'Active Cycles',
            count: activeCyclesVal.toLocaleString(),
            sub: `${kpis?.iui ?? 0} IUI · ${kpis?.ivf ?? 0} IVF · ${kpis?.icsi ?? 0} ICSI`,
            icon: 'cycle',
            href: '/cycle/entry',
            bg: 'border-blue-200/80 hover:border-blue-300',
            iconBg: 'bg-blue-600 text-white',
          },
          {
            title: 'Oocytes Retrieved',
            count: oocytesVal.toLocaleString(),
            sub: 'Follicles & Oocytes',
            icon: 'flask',
            href: '/oocyte-embryo',
            bg: 'border-emerald-200/80 hover:border-emerald-300',
            iconBg: 'bg-emerald-600 text-white',
          },
          {
            title: 'Embryos Tracked',
            count: embryosVal.toLocaleString(),
            sub: `${kpis?.et ?? 0} ET · ${kpis?.bt ?? 0} BT`,
            icon: 'embryo',
            href: '/et',
            bg: 'border-pink-200/80 hover:border-pink-300',
            iconBg: 'bg-pink-600 text-white',
          },
          {
            title: 'Cryostored Units',
            count: cryoVal.toLocaleString(),
            sub: 'Sperm & Donor Vials',
            icon: 'cryo',
            href: '/sperm?mode=Cryopreservation',
            bg: 'border-amber-200/80 hover:border-amber-300',
            iconBg: 'bg-amber-600 text-white',
          },
          {
            title: 'Witness & Logs',
            count: witnessVal.toLocaleString(),
            sub: 'Audit & Verified Events',
            icon: 'witness',
            href: '/witness',
            bg: 'border-teal-200/80 hover:border-teal-300',
            iconBg: 'bg-teal-600 text-white',
          },
        ].map((card) => (
          <Link
            key={card.title}
            href={card.href}
            className={`group flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${card.bg}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-500 group-hover:text-slate-800">{card.title}</span>
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.iconBg} shadow-2xs`}>
                <NavIcon name={card.icon} className="h-4.5 w-4.5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-black leading-none tracking-tight text-slate-900">
                {card.count}
              </div>
              <div className="mt-1.5 truncate text-[10px] font-semibold text-slate-400">{card.sub}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* 3. Balanced Workspace Row: Quick Access (8 cols) + Recent Lab Queue (4 cols) */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        {/* Quick Access Modules */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-card lg:col-span-8">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">Quick Access Modules</h2>
              <span className="rounded-full bg-purple-50 border border-purple-200/70 px-2 py-0.5 text-[10px] font-bold text-[#6345A6]">
                {displayModules.length} Active
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsCustomizeOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-purple-200 hover:bg-purple-50 hover:text-[#6345A6]"
            >
              <span>Customize</span>
            </button>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {displayModules.map((module) => {
              const bgTheme = themeClasses[module.colorTheme || 'purple'] || 'bg-purple-100 text-[#6345A6]';
              return (
                <Link
                  key={module.moduleKey}
                  href={module.route}
                  className="group relative flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-purple-300 hover:bg-white hover:shadow-md"
                >
                  {module.isPinned && (
                    <span className="absolute right-2.5 top-2.5 text-[11px] text-amber-500" title="Pinned favorite">
                      ★
                    </span>
                  )}
                  <div
                    className={`mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl ${bgTheme} shadow-2xs transition-transform group-hover:scale-105`}
                  >
                    <NavIcon name={module.icon} className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-slate-900 transition-colors group-hover:text-[#6345A6]">
                      {module.title}
                    </span>
                    {module.description && (
                      <span className="mt-0.5 block line-clamp-1 text-[10px] font-medium text-slate-400">
                        {module.description}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recent Lab Procedures & Queue (Right 4 cols, matched height) */}
        <section className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-card lg:col-span-4">
          <div className="mb-3.5 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Lab Activity</h2>
              <p className="text-[11px] text-slate-400">Latest procedures &amp; active cycles</p>
            </div>
            <span className="rounded-full bg-indigo-50 border border-indigo-200/80 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
              {scheduleItems.length} Recent
            </span>
          </div>

          <div className="flex-1 space-y-2.5">
            {scheduleItems.length > 0 ? (
              scheduleItems.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 text-xs transition hover:border-indigo-200 hover:bg-white hover:shadow-2xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400">
                      <span>{item.time}</span>
                      {item.patientName && (
                        <>
                          <span>·</span>
                          <span className="truncate font-semibold text-slate-600">{item.patientName}</span>
                        </>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-bold text-slate-800">{item.title}</div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg border px-2 py-0.5 font-mono text-[10px] font-bold ${
                      SCHEDULE_TONE_CLASSES[item.tone] || SCHEDULE_TONE_CLASSES.purple
                    }`}
                  >
                    {item.count}
                  </span>
                </Link>
              ))
            ) : (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center">
                <p className="text-xs font-semibold text-slate-600">No recent procedure records yet</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Create a cycle or record an IUI / IVF / ET procedure to see live activity here.
                </p>
                <Link
                  href="/cycle/creation"
                  className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                >
                  + Start Cycle
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 4. Bottom Analytics & Telemetry Row (4 Equal-Height Live Cards) */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Dynamic Cycle Status Breakdown */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Cycle Status Breakdown</h2>
            <span className="text-[10px] font-semibold text-slate-400">Live DB</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r={DONUT_RADIUS} fill="none" stroke="#e2e8f0" strokeWidth="4" />
                {donutSegments.map((seg) =>
                  seg.length > 0 ? (
                    <circle
                      key={seg.key}
                      cx="18"
                      cy="18"
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="4"
                      strokeDasharray={`${seg.length.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`}
                      strokeDashoffset={seg.offset.toFixed(2)}
                    />
                  ) : null
                )}
              </svg>
              <div className="absolute text-center">
                <div className="text-xl font-black leading-tight text-slate-900">
                  {(cycleBreakdown?.total ?? activeCyclesVal).toLocaleString()}
                </div>
                <div className="text-[10px] font-medium text-slate-400">Total Stages</div>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2 text-xs">
              {breakdownItems.map((item) => (
                <div key={item.key} className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.dotClass}`} />
                  <span className="truncate font-medium text-slate-700">{item.label}</span>
                  <span className="ml-auto shrink-0 font-bold text-slate-600 tabular-nums">
                    {item.count} <span className="text-[10px] font-medium text-slate-400">({item.pct}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 2: Dynamic Embryo Culturing Stages */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Embryo Culturing <span className="font-normal text-slate-400">(Stage Totals)</span>
            </h2>
            <Link href="/oocyte-embryo" className="text-[11px] font-bold text-[#6345A6] hover:underline">
              Details
            </Link>
          </div>

          <div className="relative flex h-40 items-end justify-between gap-2.5 border-b border-l border-slate-200 px-2 pt-4">
            {embryoStages.map((bar) => {
              const heightPct =
                bar.val > 0 ? Math.max(14, Math.round((bar.val / maxEmbryoStage) * 100)) : 4;
              return (
                <div key={bar.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[11px] font-bold text-slate-800 tabular-nums">{bar.val}</span>
                  <div
                    className={`w-full max-w-[26px] rounded-t-md ${bar.colorClass} transition-all duration-300`}
                    style={{ height: `${heightPct}%` }}
                    title={`${bar.day} (${bar.label}): ${bar.val}`}
                  />
                  <div className="mt-1 text-center leading-tight">
                    <span className="block text-[10px] font-bold text-slate-700">{bar.day}</span>
                    <span className="block text-[9px] font-medium text-slate-400">{bar.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 3: Dynamic Verified Witness & Audit Logs */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Verified Witness &amp; Audit</h2>
            <Link href="/witness" className="text-[11px] font-bold text-[#6345A6] hover:underline">
              Open Witness
            </Link>
          </div>

          <div className="flex-1 space-y-2.5">
            {witnessLogs.length > 0 ? (
              witnessLogs.map((evt) => (
                <Link
                  key={evt.id}
                  href={evt.href}
                  className="flex items-center gap-2.5 border-b border-slate-100 pb-2 transition hover:opacity-85 last:border-0 last:pb-0"
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      evt.status === 'WARNING'
                        ? 'bg-amber-100 text-amber-700'
                        : evt.status === 'LOGGED'
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-emerald-100 text-emerald-600'
                    }`}
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-slate-900">{evt.title}</div>
                    <div className="truncate text-[10px] font-medium text-slate-500">
                      {evt.timeLabel} · <span className="font-semibold text-[#6345A6]">{evt.operator}</span>
                    </div>
                  </div>
                </Link>
              ))
            ) : (
              <div className="flex h-full min-h-[120px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-3 text-center">
                <p className="text-xs font-semibold text-slate-600">No witness events logged yet</p>
                <Link
                  href="/scan-validate"
                  className="mt-2 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                >
                  Scan &amp; Verify
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Card 4: Dynamic System & Inventory Notifications */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">System &amp; Lab Alerts</h2>
            <Link href="/inventory" className="text-[11px] font-bold text-[#6345A6] hover:underline">
              Inventory
            </Link>
          </div>

          <div className="flex-1 space-y-2">
            {notifications.length > 0 ? (
              notifications.map((alert) => (
                <Link
                  key={alert.id}
                  href={alert.href}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs transition hover:border-slate-200 hover:bg-white"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-800">{alert.label}</div>
                    {alert.detail && (
                      <div className="truncate text-[10px] text-slate-400">{alert.detail}</div>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      ALERT_TONE_CLASSES[alert.tone] || ALERT_TONE_CLASSES.indigo
                    }`}
                  >
                    {alert.badge}
                  </span>
                </Link>
              ))
            ) : (
              <div className="flex h-full min-h-[120px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-3 text-center text-xs text-slate-500">
                All laboratory systems nominal
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-6 flex flex-col items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-xs text-slate-400 sm:flex-row">
        <div>© {new Date().getFullYear()} FERTITRACE. All rights reserved.</div>
        <div className="flex items-center gap-4 font-semibold text-slate-500">
          <span>ISO 15189 Compliant</span>
          <span>•</span>
          <span>Double Witness Shield</span>
          <span>•</span>
          <span>V2.0</span>
        </div>
      </footer>

      <QuickAccessManagerModal
        isOpen={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        userId={user?.id}
        loginName={user?.userName || 'admin'}
        token={token || undefined}
        onUpdated={(updated) => {
          setQuickAccessModules(updated);
        }}
      />
    </div>
  );
}
