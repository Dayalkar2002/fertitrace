'use client';

import Link from 'next/link';
import { type ReactNode, useMemo, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';
import { ModuleRunner } from '@/components/module-runner';
import { ArtCycleReport } from '@/components/reports/art-cycle-report';
import { IuiSummaryReport } from '@/components/reports/iui-summary-report';
import {
  PassbookCryoTableReport,
  PassbookSemenDonorReport,
  PassbookSemenSelfReport,
} from '@/components/reports/passbook-reports';
import {
  SemenSelfFreezeReport,
  SemenValidTillReport,
} from '@/components/reports/andrology-reports';
import {
  PicturesReport,
  StatisticsReport,
} from '@/components/reports/statistics-pictures-reports';
import { REPORT_MENU_GROUPS } from '@/lib/nav-config';
import { getModuleDefinition, titleFromSlug } from '@/lib/module-registry';

const QUICK_REPORT_TABS = [
  { label: 'ART Cycle', route: '/reports/art-cycle' },
  { label: 'IUI', route: '/reports/andrology/iui' },
  { label: 'Valid Till', route: '/reports/andrology/semen-valid-till' },
  { label: 'Statistics', route: '/reports/statistics/fresh-cycles' },
  { label: 'Pictures', route: '/reports/pictures' },
  { label: 'Reports Hub', route: '/reports' },
];

const REPORT_DESCRIPTIONS: Record<string, string> = {
  '/reports/art-cycle': 'OP+ET, FET, THO, ER, OD & OR cycle clinical summaries',
  '/reports/passbook/semen-self': 'Self semen freezing balance, thaw history & sample ledger',
  '/reports/passbook/semen-donor': 'Donor bank vials by lab, blood group, thaw & balance',
  '/reports/passbook/oocytes': 'Retrieved, fresh-used, frozen & post-thaw oocyte balances',
  '/reports/passbook/embryos-self': 'Day-3 ET & Day-5 Blastocyst frozen balance statement',
  '/reports/passbook/embryos-recipient': 'Donor-origin embryo allocations, thaw & transfer summary',
  '/reports/passbook/oocytes-passbook': 'Complete oocyte retrieval to recipient thaw statement',
  '/reports/andrology/iui': 'IUI, HSA, SQA & TIC preparation and pregnancy outcome sheets',
  '/reports/andrology/semen-self-freeze': 'Pre-freezing semen parameters & tank storage certificate',
  '/reports/andrology/semen-valid-till': 'Monitor expired and expiring-within-30-days frozen vials',
  '/reports/statistics/fresh-cycles': 'Fresh ART cycle outcomes, transfers & pregnancy rate metrics',
  '/reports/statistics/frozen-cycles': 'Frozen embryo & thaw cycle outcome register and metrics',
  '/reports/statistics/ratios': 'Laboratory KPI ratios (pregnancy, implantation, ongoing rates)',
  '/reports/pictures': 'Printable 2-up embryo & clinical microscopy image report',
  '/media': 'Upload, organize & select clinical images for printing',
};

const GROUP_STYLES: Record<
  string,
  { accent: string; badgeBg: string; cardHover: string; iconBg: string }
> = {
  Summary: {
    accent: 'text-indigo-700',
    badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    cardHover: 'hover:border-indigo-300 hover:bg-indigo-50/30',
    iconBg: 'bg-indigo-50 text-indigo-600',
  },
  Passbook: {
    accent: 'text-teal-700',
    badgeBg: 'bg-teal-50 text-teal-700 border-teal-200',
    cardHover: 'hover:border-teal-300 hover:bg-teal-50/30',
    iconBg: 'bg-teal-50 text-teal-600',
  },
  Andrology: {
    accent: 'text-violet-700',
    badgeBg: 'bg-violet-50 text-violet-700 border-violet-200',
    cardHover: 'hover:border-violet-300 hover:bg-violet-50/30',
    iconBg: 'bg-violet-50 text-violet-600',
  },
  'Statistics & Pictures': {
    accent: 'text-sky-700',
    badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
    cardHover: 'hover:border-sky-300 hover:bg-sky-50/30',
    iconBg: 'bg-sky-50 text-sky-600',
  },
};

function ReportCategoryIcon({ group }: { group: string }) {
  if (group === 'Passbook') {
    return (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-4.5-9.5l9 5m0-5l-9 5" />
      </svg>
    );
  }
  if (group === 'Andrology') {
    return (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 3v7.5L5.25 18A2.25 2.25 0 007.2 21h9.6a2.25 2.25 0 001.95-3L15 10.5V3M8.25 3h7.5" />
      </svg>
    );
  }
  if (group === 'Statistics & Pictures') {
    return (
      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
}

function isReportTabActive(pathname: string, route: string) {
  if (pathname === route) return true;
  if (route === '/reports/andrology/iui' && (pathname === '/reports/iui' || pathname.startsWith('/reports/andrology/iui'))) {
    return true;
  }
  if (route === '/reports/statistics/fresh-cycles' && pathname.startsWith('/reports/statistics/')) {
    return true;
  }
  if (route === '/reports') return pathname === '/reports';
  return pathname.startsWith(`${route}/`);
}

function ReportScreenHeader({ title }: { title: string }) {
  const pathname = usePathname();
  return (
    <div className="print:hidden mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#6345A6] to-[#123E73] text-white shadow-sm">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
        <div className="flex items-baseline gap-2">
          <h1 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900">{title}</h1>
          <span className="hidden text-[10px] font-bold uppercase tracking-[0.14em] text-[#6345A6] sm:inline">
            Clinical Lab Reports
          </span>
        </div>
      </div>
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200/90 bg-slate-100/80 p-1 shadow-xs">
        {QUICK_REPORT_TABS.map((tab) => {
          const active = isReportTabActive(pathname, tab.route);
          return (
            <Link
              key={tab.route}
              href={tab.route}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? 'bg-[#6345A6] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function ClinicalReportFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <ReportScreenHeader title={title} />
      {children}
    </div>
  );
}

function ReportsHubView() {
  const [search, setSearch] = useState('');
  const [activeGroup, setActiveGroup] = useState<string>('ALL');

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return REPORT_MENU_GROUPS.filter((g) => activeGroup === 'ALL' || g.label === activeGroup)
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          if (!q) return true;
          const desc = REPORT_DESCRIPTIONS[item.route] ?? '';
          return (
            item.label.toLowerCase().includes(q) ||
            desc.toLowerCase().includes(q) ||
            g.label.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [search, activeGroup]);

  const totalReports = useMemo(
    () => REPORT_MENU_GROUPS.reduce((sum, g) => sum + g.items.length, 0),
    []
  );

  return (
    <div className="space-y-3">
      {/* Compact Single-Row Toolbar */}
      <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-r from-slate-900 via-[#1b2b52] to-[#3c276e] px-4 py-3 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-purple-100">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                  Clinical &amp; Laboratory Reports
                </h1>
                <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-purple-100">
                  {totalReports} Reports
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                Summaries, cryo passbooks, andrology ledgers, outcome statistics &amp; clinical pictures
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveGroup('ALL')}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  activeGroup === 'ALL'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                All
              </button>
              {REPORT_MENU_GROUPS.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => setActiveGroup(g.label)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    activeGroup === g.label
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="relative w-48 sm:w-56">
              <svg
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 115 11a6 6 0 0112 0z" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search report..."
                className="w-full rounded-lg border border-white/20 bg-white/95 py-1.5 pl-8 pr-7 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-white focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-slate-700"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Single-Page 4-Column Bento Grid */}
      {filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No reports matched &ldquo;{search}&rdquo;. Clear the filter to see all clinical reports.
        </div>
      ) : (
        <div
          className={`grid gap-3 items-stretch ${
            filteredGroups.length === 1
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              : filteredGroups.length === 2
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
          }`}
        >
          {filteredGroups.map((group) => {
            const style = GROUP_STYLES[group.label] ?? GROUP_STYLES.Summary;
            return (
              <section
                key={group.label}
                className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs"
              >
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${style.iconBg}`}>
                      <ReportCategoryIcon group={group.label} />
                    </span>
                    <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-slate-800 truncate">
                      {group.label}
                    </h2>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.badgeBg}`}>
                    {group.items.length}
                  </span>
                </div>

                <div className="flex-1 space-y-1.5">
                  {group.items.map((item) => (
                    <Link
                      key={item.route}
                      href={item.route}
                      title={REPORT_DESCRIPTIONS[item.route]}
                      className={`group flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/50 px-2.5 py-2 transition-all hover:shadow-2xs ${style.cardHover}`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 group-hover:text-[#6345A6] truncate">
                          {item.label}
                        </div>
                        <div className="text-[10.5px] text-slate-500 truncate">
                          {REPORT_DESCRIPTIONS[item.route] ?? 'Open structured report'}
                        </div>
                      </div>
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-slate-400 ring-1 ring-slate-200 transition group-hover:bg-[#6345A6] group-hover:text-white group-hover:ring-[#6345A6]">
                        →
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ReportPage() {
  const params = useParams<{ slug?: string[] }>();
  const slug = params.slug ?? [];
  const path = slug.length ? `reports/${slug.join('/')}` : 'reports';
  const title = titleFromSlug(slug.length ? slug : ['reports']);
  const slugPath = slug.join('/');

  const matchedRoute = useMemo(() => {
    for (const group of REPORT_MENU_GROUPS) {
      for (const item of group.items) {
        const routeSlug = item.route.replace(/^\/reports\/?/, '');
        if (routeSlug === slug.join('/')) return item;
      }
    }
    return null;
  }, [slug]);

  const displayTitle = matchedRoute?.label ?? title;
  const reportsHub = slug.length === 0;

  if (slugPath === 'art-cycle') {
    return (
      <ClinicalReportFrame title="ART Cycle Report">
        <ArtCycleReport />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'passbook/semen-self') {
    return (
      <ClinicalReportFrame title="Frozen Semen Self Passbook">
        <PassbookSemenSelfReport />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'passbook/semen-donor') {
    return (
      <ClinicalReportFrame title="Frozen Semen Donor Passbook">
        <PassbookSemenDonorReport />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'passbook/oocytes') {
    return (
      <ClinicalReportFrame title="Frozen Oocytes Passbook">
        <PassbookCryoTableReport kind="oocytes" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'passbook/embryos-self') {
    return (
      <ClinicalReportFrame title="Embryos – Self Passbook">
        <PassbookCryoTableReport kind="embryos-self" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'passbook/embryos-recipient') {
    return (
      <ClinicalReportFrame title="Embryos Recipient / Donation Passbook">
        <PassbookCryoTableReport kind="embryos-recipient" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'passbook/oocytes-passbook') {
    return (
      <ClinicalReportFrame title="Oocytes Passbook">
        <PassbookCryoTableReport kind="oocytes-passbook" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'andrology/iui' || slugPath === 'iui') {
    return (
      <ClinicalReportFrame title="IUI Report">
        <IuiSummaryReport />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'andrology/semen-self-freeze') {
    return (
      <ClinicalReportFrame title="Semen Self Freezing Report">
        <SemenSelfFreezeReport />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'andrology/semen-valid-till') {
    return (
      <ClinicalReportFrame title="Semen Self – Valid Till Monitor">
        <SemenValidTillReport />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'statistics/fresh-cycles') {
    return (
      <ClinicalReportFrame title="Statistics — Fresh Cycles">
        <StatisticsReport defaultKind="fresh-cycles" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'statistics/frozen-cycles') {
    return (
      <ClinicalReportFrame title="Statistics — Frozen Cycles">
        <StatisticsReport defaultKind="frozen-cycles" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'statistics/ratios') {
    return (
      <ClinicalReportFrame title="Statistics — Clinical Ratios">
        <StatisticsReport defaultKind="ratios" />
      </ClinicalReportFrame>
    );
  }
  if (slugPath === 'pictures' || slugPath === 'embryo-pictures') {
    return (
      <ClinicalReportFrame title="Clinical Pictures Report">
        <PicturesReport />
      </ClinicalReportFrame>
    );
  }

  if (reportsHub) {
    return <ReportsHubView />;
  }

  const def = getModuleDefinition(path);
  if (def) {
    return <ModuleRunner path={path} titleOverride={displayTitle} />;
  }

  return (
    <div className="space-y-4">
      <ModuleRunner path={path} titleOverride={displayTitle} />
      <ReportsHubView />
    </div>
  );
}
