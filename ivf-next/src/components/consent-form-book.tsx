'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type SVGProps } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { usePatient } from '@/contexts/patient-context';
import {
  fetchConsentCatalog,
  fetchConsentClinic,
  fetchConsentPatientContext,
  fetchRecentConsentBooks,
  generateConsentBookJob,
  saveConsentClinic,
  saveIndependentCounsellorApi,
  saveParentGuardianApi,
  searchConsentPatientsByMode,
  type ConsentBookJobResult,
  type ConsentCatalogCategory,
  type ConsentCatalogData,
  type ConsentCatalogPreset,
  type ConsentClinicProfile,
  type ConsentPatientContext,
  type ConsentPatientHit,
  type ConsentRecentBook,
  type ConsentSavedCycle,
  type ConsentSearchMode,
} from '@/lib/services/consent';

type IconProps = SVGProps<SVGSVGElement>;

function IconBase({ children, className = 'h-3.5 w-3.5', ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      {children}
    </svg>
  );
}

const AlertCircle = (p: IconProps) => (
  <IconBase {...p}><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></IconBase>
);
const Building2 = (p: IconProps) => (
  <IconBase {...p}><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" /><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" /><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" /><path d="M10 6h4" /><path d="M10 10h4" /><path d="M10 14h4" /><path d="M10 18h4" /></IconBase>
);
const CheckCircle2 = (p: IconProps) => (
  <IconBase {...p}><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></IconBase>
);
const Download = (p: IconProps) => (
  <IconBase {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></IconBase>
);
const Eye = (p: IconProps) => (
  <IconBase {...p}><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></IconBase>
);
const FileText = (p: IconProps) => (
  <IconBase {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></IconBase>
);
const Loader2 = ({ className = 'h-3.5 w-3.5', ...rest }: IconProps) => (
  <IconBase className={`animate-spin ${className}`} {...rest}><path d="M21 12a9 9 0 1 1-6.219-8.56" /></IconBase>
);
const Printer = (p: IconProps) => (
  <IconBase {...p}><polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect width="12" height="8" x="6" y="14" /></IconBase>
);
const RefreshCw = (p: IconProps) => (
  <IconBase {...p}><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></IconBase>
);
const Save = (p: IconProps) => (
  <IconBase {...p}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></IconBase>
);
const Search = (p: IconProps) => (
  <IconBase {...p}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></IconBase>
);
const UserCheck = (p: IconProps) => (
  <IconBase {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><polyline points="16 11 18 13 22 9" /></IconBase>
);
const X = (p: IconProps) => (
  <IconBase {...p}><path d="M18 6 6 18" /><path d="m6 6 12 12" /></IconBase>
);

const SEARCH_MODES: { value: ConsentSearchMode; label: string; placeholder: string }[] = [
  { value: 'uhid', label: 'UHID', placeholder: 'Enter UHID / Patient ID...' },
  { value: 'name', label: 'Name', placeholder: 'Enter Patient or Husband Name...' },
  { value: 'mobile', label: 'Mobile', placeholder: 'Enter Mobile Number...' },
  { value: 'registration', label: 'Reg. No.', placeholder: 'Enter Registration No...' },
];

function todayDdMmmYyyy(): string {
  const d = new Date();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')}-${months[d.getMonth()]}-${d.getFullYear()}`;
}

function estimateFormPages(displayName: string): number {
  const lower = displayName.toLowerCase();
  if (/affidavit|thaw|form\s*6\b|form\s*9\b|form\s*12\b|form\s*14/.test(lower)) return 2;
  return 1;
}

function shortCatLabel(title: string): string {
  return title
    .replace(/\s*Consent\s*Forms?/i, '')
    .replace(/\s*Forms?/i, '')
    .trim();
}

function IndeterminateCheckbox({
  checked,
  indeterminate,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = Boolean(indeterminate && !checked);
    }
  }, [indeterminate, checked]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={ariaLabel}
      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
    />
  );
}

export function ConsentFormBook() {
  const { token } = useAuth();
  const { selectedPatient } = usePatient();

  // Search
  const [searchMode, setSearchMode] = useState<ConsentSearchMode>('uhid');
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ConsentPatientHit[]>([]);

  // Patient & Cycle Context
  const [patientCtx, setPatientCtx] = useState<ConsentPatientContext | null>(null);
  const [loadingContext, setLoadingContext] = useState(false);
  const [selectedSavedCycleKey, setSelectedSavedCycleKey] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [cycleNo, setCycleNo] = useState('');
  const [consentDate, setConsentDate] = useState(todayDdMmmYyyy);

  // Editable merge overrides
  const [parentGuardian, setParentGuardian] = useState('');
  const [independentCounsellor, setIndependentCounsellor] = useState('');
  const [savingParentGuardian, setSavingParentGuardian] = useState(false);
  const [savingCounsellor, setSavingCounsellor] = useState(false);

  // Clinic & LibreOffice / Gotenberg status
  const [clinic, setClinic] = useState<ConsentClinicProfile | null>(null);
  const [sofficePath, setSofficePath] = useState('');
  const [gotenbergConfigured, setGotenbergConfigured] = useState(false);
  const [clinicModalOpen, setClinicModalOpen] = useState(false);
  const [clinicDraft, setClinicDraft] = useState<ConsentClinicProfile | null>(null);
  const [savingClinic, setSavingClinic] = useState(false);

  // Forms catalog
  const catalogCacheRef = useRef<Partial<Record<'IVF' | 'IUI', ConsentCatalogData>>>({});
  const [moduleName, setModuleName] = useState<'IVF' | 'IUI'>('IVF');
  const [categories, setCategories] = useState<ConsentCatalogCategory[]>([]);
  const [presets, setPresets] = useState<ConsentCatalogPreset[]>([]);
  const [activeCategoryTab, setActiveCategoryTab] = useState<string>('ALL');
  const [formFilter, setFormFilter] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);

  // Output / Preview / Recent
  const [buildingAction, setBuildingAction] = useState<'Generate' | 'Preview' | 'Print' | null>(null);
  const [lastBuilt, setLastBuilt] = useState<ConsentBookJobResult | null>(null);
  const [isDirty, setIsDirty] = useState(true);
  const [previewModal, setPreviewModal] = useState<{
    url: string;
    title: string;
    downloadUrl: string;
    printUrl: string;
    fileName: string;
    blobUrl?: string;
    loading?: boolean;
    error?: string;
  } | null>(null);
  const [recentBooks, setRecentBooks] = useState<ConsentRecentBook[]>([]);
  const sessionBlobUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const map = sessionBlobUrlsRef.current;
    return () => {
      Object.values(map).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Status banner
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const showBanner = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setBanner({ type, message });
  }, []);

  const markDirty = useCallback(() => {
    setIsDirty(true);
  }, []);

  const loadCatalog = useCallback(
    async (mod: 'IVF' | 'IUI', keepSelection = false, forceRefresh = false): Promise<ConsentCatalogData | null> => {
      if (!forceRefresh && catalogCacheRef.current[mod]) {
        const cached = catalogCacheRef.current[mod]!;
        setModuleName(mod);
        setCategories(cached.categories || []);
        setPresets(cached.presets || []);
        setActiveCategoryTab('ALL');
        if (!keepSelection) {
          setSelectedPaths([]);
          setSelectedPresetId('');
        }
        return cached;
      }

      setLoadingCatalog(true);
      try {
        const data = await fetchConsentCatalog(token, mod);
        catalogCacheRef.current[mod] = data;
        setModuleName(mod);
        setCategories(data.categories || []);
        setPresets(data.presets || []);
        setActiveCategoryTab('ALL');
        if (!keepSelection) {
          setSelectedPaths([]);
          setSelectedPresetId('');
        }
        return data;
      } catch (err) {
        showBanner('error', err instanceof Error ? err.message : 'Failed to load consent catalog.');
        return null;
      } finally {
        setLoadingCatalog(false);
      }
    },
    [token, showBanner]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      await loadCatalog('IVF');
      try {
        const [clinicRes, recentRes] = await Promise.all([
          fetchConsentClinic(token),
          fetchRecentConsentBooks(token),
        ]);
        if (!active) return;
        setClinic(clinicRes);
        setSofficePath(clinicRes.sofficePath || '');
        setGotenbergConfigured(Boolean(clinicRes.gotenbergConfigured));
        setIndependentCounsellor(clinicRes.independentCounsellor || '');
        setRecentBooks(recentRes);
      } catch {
        // non-fatal
      }
    })();
    return () => {
      active = false;
    };
  }, [token, loadCatalog]);

  const applyPresetSelection = useCallback(
    (presetId: string, presetList: ConsentCatalogPreset[], extraPaths: string[] = []) => {
      setSelectedPresetId(presetId);
      const preset = presetList.find((p) => p.id === presetId);
      const merged = new Set<string>(preset?.paths || []);
      extraPaths.forEach((p) => {
        if (p) merged.add(p);
      });
      setSelectedPaths(Array.from(merged));
      markDirty();
      if (preset?.missing && preset.missing.length > 0) {
        showBanner('info', `Preset "${preset.title}" applied. Missing template(s): ${preset.missing.join(', ')}`);
      }
    },
    [markDirty, showBanner]
  );

  const loadPatientById = useCallback(
    async (patId: number, satId = 0) => {
      if (!patId) return;
      setLoadingContext(true);
      try {
        const ctx = await fetchConsentPatientContext(token, patId, satId);
        setPatientCtx(ctx);
        setClinic((prev) => ({
          ...ctx.clinic,
          sofficePath: prev?.sofficePath || ctx.clinic.sofficePath,
          gotenbergConfigured: prev?.gotenbergConfigured ?? ctx.clinic.gotenbergConfigured,
        }));
        setParentGuardian(ctx.patient.parentGuardian || '');
        setIndependentCounsellor(ctx.clinic.independentCounsellor || '');
        setSelectedSavedCycleKey('');
        setCycleNo(ctx.cycles?.[0]?.cycleId || '');
        setSelectedPresetId('');
        setSelectedPaths([]);
        markDirty();
        showBanner('success', `Loaded ${ctx.patient.name} (${ctx.patient.uhid})`);
      } catch (err) {
        showBanner('error', err instanceof Error ? err.message : 'Could not load patient context.');
      } finally {
        setLoadingContext(false);
      }
    },
    [token, markDirty, showBanner]
  );

  const lastSyncedPatientKeyRef = useRef('');
  useEffect(() => {
    if (!selectedPatient?.id) {
      if (lastSyncedPatientKeyRef.current) {
        lastSyncedPatientKeyRef.current = '';
      }
      return;
    }
    const nextKey = `${selectedPatient.id}:${selectedPatient.satelliteId || 0}`;
    if (lastSyncedPatientKeyRef.current !== nextKey) {
      lastSyncedPatientKeyRef.current = nextKey;
      void loadPatientById(selectedPatient.id, selectedPatient.satelliteId || 0);
    }
  }, [selectedPatient?.id, selectedPatient?.satelliteId, loadPatientById]);

  const handleSearch = async () => {
    setSearching(true);
    try {
      const hits = await searchConsentPatientsByMode(token, {
        search: searchTerm.trim(),
        mode: searchMode,
        satelliteId: selectedPatient?.satelliteId || 0,
      });
      setSearchResults(hits);
      if (hits.length === 0) {
        showBanner('info', `No patient matched "${searchTerm.trim()}" (${searchMode.toUpperCase()}).`);
      } else if (hits.length === 1) {
        await loadPatientById(hits[0].id, hits[0].satelliteId || 0);
        setSearchResults([]);
      } else {
        showBanner('info', `Found ${hits.length} matching patients.`);
      }
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Patient search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleClearPatient = () => {
    setSearchTerm('');
    setSearchResults([]);
    setPatientCtx(null);
    setSelectedSavedCycleKey('');
    setSelectedPresetId('');
    setCycleNo('');
    setParentGuardian('');
    setSelectedPaths([]);
    markDirty();
    showBanner('info', 'Patient cleared.');
  };

  const handleModuleSwitch = async (nextMod: 'IVF' | 'IUI') => {
    if (nextMod === moduleName) return;
    setSelectedPresetId('');
    if (selectedSavedCycleKey && !selectedSavedCycleKey.startsWith(`${nextMod}::`)) {
      setSelectedSavedCycleKey('');
      setCycleNo('');
    }
    await loadCatalog(nextMod, false, false);
    markDirty();
  };

  const handleSavedCycleChange = async (value: string) => {
    setSelectedSavedCycleKey(value);
    markDirty();
    if (!value) {
      setCycleNo('');
      return;
    }
    const found: ConsentSavedCycle | undefined = patientCtx?.savedCycles.find(
      (c) => `${c.module}::${c.cycleId}` === value
    );
    if (!found) return;
    setCycleNo(found.cycleId);
    const catalog = await loadCatalog(found.module, false, false);
    if (found.module === 'IVF' && found.presetId) {
      applyPresetSelection(found.presetId, catalog?.presets || [], found.extraFormPaths || []);
    } else {
      setSelectedPresetId('');
      setSelectedPaths(Array.from(new Set(found.extraFormPaths || [])));
    }
    showBanner(
      'info',
      `Cycle ${found.cycleId} (${found.categoryDisplay || found.module}) selected with matching forms.`
    );
  };

  const handlePresetChange = (presetId: string) => {
    if (!presetId) {
      setSelectedPresetId('');
      markDirty();
      return;
    }
    applyPresetSelection(presetId, presets);
  };

  const handleSaveParentGuardian = async () => {
    if (!patientCtx?.patient.id) {
      showBanner('error', 'Load a patient first.');
      return;
    }
    setSavingParentGuardian(true);
    try {
      const res = await saveParentGuardianApi(token, patientCtx.patient.id, parentGuardian.trim());
      markDirty();
      showBanner(res.success ? 'success' : 'info', res.message || 'Parent / Guardian saved.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save Parent / Guardian.');
    } finally {
      setSavingParentGuardian(false);
    }
  };

  const handleSaveIndependentCounsellor = async () => {
    setSavingCounsellor(true);
    try {
      const res = await saveIndependentCounsellorApi(token, independentCounsellor.trim());
      setClinic((prev) => ({ ...res.data, sofficePath: prev?.sofficePath || sofficePath }));
      markDirty();
      showBanner('success', res.message || 'Counsellor saved.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save Counsellor.');
    } finally {
      setSavingCounsellor(false);
    }
  };

  const openClinicModal = () => {
    if (!clinic) return;
    setClinicDraft({ ...clinic });
    setClinicModalOpen(true);
  };

  const handleSaveClinicModal = async () => {
    if (!clinicDraft) return;
    setSavingClinic(true);
    try {
      const res = await saveConsentClinic(token, clinicDraft);
      setClinic({ ...res.data, sofficePath });
      setIndependentCounsellor(res.data.independentCounsellor || '');
      setClinicModalOpen(false);
      markDirty();
      showBanner('success', res.message || 'Clinic & merge overrides saved.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to save clinic overrides.');
    } finally {
      setSavingClinic(false);
    }
  };

  const allForms = useMemo(() => categories.flatMap((c) => c.forms), [categories]);
  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);

  const estimatedPages = useMemo(
    () =>
      allForms
        .filter((f) => selectedSet.has(f.relativePath))
        .reduce((acc, f) => acc + estimateFormPages(f.displayName), 0),
    [allForms, selectedSet]
  );

  const visibleCategories = useMemo(() => {
    const q = formFilter.trim().toLowerCase();
    return categories
      .filter((c) => activeCategoryTab === 'ALL' || c.title === activeCategoryTab)
      .map((c) => ({
        ...c,
        forms: q ? c.forms.filter((f) => f.displayName.toLowerCase().includes(q)) : c.forms,
      }))
      .filter((c) => c.forms.length > 0);
  }, [categories, activeCategoryTab, formFilter]);

  const visibleForms = useMemo(() => visibleCategories.flatMap((c) => c.forms), [visibleCategories]);
  const allVisibleChecked =
    visibleForms.length > 0 && visibleForms.every((f) => selectedSet.has(f.relativePath));
  const someVisibleChecked =
    !allVisibleChecked && visibleForms.some((f) => selectedSet.has(f.relativePath));

  const toggleAllVisible = () => {
    const paths = visibleForms.map((f) => f.relativePath);
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (allVisibleChecked) paths.forEach((p) => next.delete(p));
      else paths.forEach((p) => next.add(p));
      return Array.from(next);
    });
    markDirty();
  };

  const toggleCategoryForms = (cat: ConsentCatalogCategory) => {
    const catPaths = cat.forms.map((f) => f.relativePath);
    const allInCat = catPaths.length > 0 && catPaths.every((p) => selectedSet.has(p));
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (allInCat) catPaths.forEach((p) => next.delete(p));
      else catPaths.forEach((p) => next.add(p));
      return Array.from(next);
    });
    markDirty();
  };

  const toggleSingleForm = (relPath: string) => {
    setSelectedPaths((prev) =>
      prev.includes(relPath) ? prev.filter((p) => p !== relPath) : [...prev, relPath]
    );
    markDirty();
  };

  const getOrCreateBlobUrl = (fileName: string, pdfBase64?: string): string | undefined => {
    const existing = sessionBlobUrlsRef.current[fileName];
    if (existing) return existing;
    if (!pdfBase64) return undefined;
    try {
      const binary = atob(pdfBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      sessionBlobUrlsRef.current[fileName] = url;
      return url;
    } catch {
      return undefined;
    }
  };

  const ensureBlobUrl = async (fileName: string, fetchUrl: string, pdfBase64?: string): Promise<string> => {
    const cached = getOrCreateBlobUrl(fileName, pdfBase64);
    if (cached) return cached;

    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(fetchUrl, { headers });
    if (!res.ok) {
      throw new Error(`Unable to load PDF (${res.status}).`);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/pdf')) {
      throw new Error('Server did not return a PDF document.');
    }
    const buf = await res.arrayBuffer();
    const blob = new Blob([buf], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    sessionBlobUrlsRef.current[fileName] = url;
    return url;
  };

  const openPreviewWithBlob = async (opts: {
    fileName: string;
    title: string;
    fetchUrl: string;
    downloadUrl: string;
    printUrl: string;
    pdfBase64?: string;
  }) => {
    const cached = getOrCreateBlobUrl(opts.fileName, opts.pdfBase64);
    if (cached) {
      setPreviewModal({
        url: cached,
        title: opts.title,
        downloadUrl: cached,
        printUrl: opts.printUrl,
        fileName: opts.fileName,
        blobUrl: cached,
        loading: false,
      });
      return;
    }

    setPreviewModal({
      url: '',
      title: opts.title,
      downloadUrl: opts.downloadUrl,
      printUrl: opts.printUrl,
      fileName: opts.fileName,
      loading: true,
    });

    try {
      const resolvedBlob = await ensureBlobUrl(opts.fileName, opts.fetchUrl, opts.pdfBase64);
      setPreviewModal((prev) =>
        prev && prev.fileName === opts.fileName
          ? {
              ...prev,
              url: resolvedBlob,
              downloadUrl: resolvedBlob,
              blobUrl: resolvedBlob,
              loading: false,
            }
          : prev
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load PDF preview.';
      setPreviewModal((prev) =>
        prev && prev.fileName === opts.fileName
          ? { ...prev, loading: false, error: msg }
          : prev
      );
    }
  };

  const openPrintView = (printUrl: string, blobUrl: string | undefined, title: string, fileName: string) => {
    if (!blobUrl) {
      window.open(printUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const win = window.open('', '_blank');
    if (!win) {
      showBanner('info', 'Popup blocked. Use Preview → Print or allow popups for this site.');
      return;
    }
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Print Consent Book - ${esc(fileName)}</title>
  <style>
    html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; font-family: system-ui, -apple-system, sans-serif; background: #1e293b; }
    .bar { height: 44px; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; font-size: 13px; border-bottom: 1px solid #334155; }
    .bar .actions { display: flex; gap: 8px; }
    .bar button, .bar a { background: #6366f1; color: #fff; border: 0; border-radius: 6px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: none; }
    .bar a.sec { background: #334155; }
    iframe { width: 100%; height: calc(100vh - 44px); border: 0; background: #fff; }
    @media print { .bar { display: none; } iframe { height: 100vh; } }
  </style>
</head>
<body>
  <div class="bar">
    <span><strong>${esc(title)}</strong></span>
    <div class="actions">
      <a class="sec" href="${esc(blobUrl)}" download="${esc(fileName)}">Download PDF</a>
      <button type="button" onclick="triggerPrint()">Print PDF</button>
    </div>
  </div>
  <iframe id="pdfFrame" src="${esc(blobUrl)}"></iframe>
  <script>
    function triggerPrint() {
      var f = document.getElementById('pdfFrame');
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.print(); }
    }
    document.getElementById('pdfFrame').addEventListener('load', function () {
      setTimeout(triggerPrint, 450);
    });
  </script>
</body>
</html>`);
    win.document.close();
  };

  const triggerDownload = (url: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const executePdfAction = async (mode: 'Generate' | 'Preview' | 'Print') => {
    if (selectedPaths.length === 0) {
      showBanner('error', 'Select at least one consent form first.');
      return;
    }

    if (!isDirty && lastBuilt) {
      const cachedBlob = getOrCreateBlobUrl(lastBuilt.fileName, lastBuilt.pdfBase64);
      const effectiveDownload = cachedBlob || lastBuilt.downloadUrl;
      const title = `${lastBuilt.patientName} (${lastBuilt.uhid}) — ${lastBuilt.formsCount} forms, ${lastBuilt.pageCount} pg`;

      if (mode === 'Generate') {
        triggerDownload(effectiveDownload, lastBuilt.fileName);
        showBanner('success', `Downloaded ${lastBuilt.fileName} (${lastBuilt.pageCount} pg).`);
        return;
      }
      if (mode === 'Preview') {
        void openPreviewWithBlob({
          fileName: lastBuilt.fileName,
          title,
          fetchUrl: `${lastBuilt.previewUrl}&raw=1`,
          downloadUrl: effectiveDownload,
          printUrl: lastBuilt.printUrl,
          pdfBase64: lastBuilt.pdfBase64,
        });
        return;
      }
      const printBlob =
        cachedBlob || (await ensureBlobUrl(lastBuilt.fileName, `${lastBuilt.previewUrl}&raw=1`, lastBuilt.pdfBase64).catch(() => undefined));
      openPrintView(lastBuilt.printUrl, printBlob, title, lastBuilt.fileName);
      return;
    }

    setBuildingAction(mode);
    const activeSavedCycle = patientCtx?.savedCycles.find(
      (c) => `${c.module}::${c.cycleId}` === selectedSavedCycleKey
    );
    try {
      const result = await generateConsentBookJob(token, {
        patId: patientCtx?.patient.id || 0,
        satId: patientCtx?.patient.satelliteId || 0,
        paths: selectedPaths,
        patientName: patientCtx?.patient.name || 'Patient',
        cycleId: cycleNo,
        patientType: activeSavedCycle?.categoryDisplay || '',
        strictCycleSelection: Boolean(selectedSavedCycleKey && cycleNo),
        parentGuardian: parentGuardian.trim(),
        independentCounsellor: independentCounsellor.trim(),
        stampHeader: false,
        consentDate,
      });

      const blobUrl = getOrCreateBlobUrl(result.fileName, result.pdfBase64);
      const effectiveDownload = blobUrl || result.downloadUrl;
      const title = `${result.patientName} (${result.uhid}) — ${result.formsCount} forms, ${result.pageCount} pages`;

      setLastBuilt(result);
      setIsDirty(false);
      if (result.recentBooks) setRecentBooks(result.recentBooks);

      if (mode === 'Generate') {
        triggerDownload(effectiveDownload, result.fileName);
        showBanner('success', `Generated & downloaded ${result.fileName} (${result.pageCount} pages).`);
      } else if (mode === 'Preview') {
        void openPreviewWithBlob({
          fileName: result.fileName,
          title,
          fetchUrl: `${result.previewUrl}&raw=1`,
          downloadUrl: effectiveDownload,
          printUrl: result.printUrl,
          pdfBase64: result.pdfBase64,
        });
        showBanner('success', `Built ${result.fileName} (${result.pageCount} pages).`);
      } else {
        const printBlob =
          blobUrl || (await ensureBlobUrl(result.fileName, `${result.previewUrl}&raw=1`, result.pdfBase64).catch(() => undefined));
        openPrintView(result.printUrl, printBlob, title, result.fileName);
        showBanner('success', `Opened print dialog for ${result.fileName}.`);
      }
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Consent PDF generation failed.');
    } finally {
      setBuildingAction(null);
    }
  };

  const activePlaceholder =
    SEARCH_MODES.find((m) => m.value === searchMode)?.placeholder || 'Search patient...';
  const p = patientCtx?.patient;

  return (
    <div className="space-y-2 pb-2">
      {/* Slim Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 text-indigo-600" />
          <h1 className="text-sm font-bold text-slate-900">Consent Form Book</h1>
          <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
            ART Act 2022 · ICMR · PCPNDT
          </span>
          {sofficePath ? (
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              LibreOffice: {sofficePath}
            </span>
          ) : gotenbergConfigured ? (
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              PDF Engine: Gotenberg
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {banner && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                banner.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : banner.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-800'
              }`}
            >
              {banner.type === 'success' ? (
                <CheckCircle2 className="h-3 w-3 shrink-0" />
              ) : (
                <AlertCircle className="h-3 w-3 shrink-0" />
              )}
              <span className="max-w-[280px] truncate">{banner.message}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-semibold text-slate-700">
            {selectedPaths.length} forms · ~{estimatedPages} est. pg
          </span>
        </div>
      </div>

      {/* Row 1: Search Patient + Cycle & Pre-set Category */}
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
        {/* Search Patient */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Search Patient
            </span>
            <div className="flex items-center gap-1">
              {SEARCH_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setSearchMode(m.value)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                    searchMode === m.value
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder={activePlaceholder}
              className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSearch()}
              disabled={searching || loadingContext}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {searching ? <Loader2 /> : <Search />}
              Search
            </button>
            <button
              type="button"
              onClick={() => {
                if (selectedPatient?.id) {
                  void loadPatientById(selectedPatient.id, selectedPatient.satelliteId || 0);
                } else {
                  showBanner('info', 'No Active Patient selected in top bar.');
                }
              }}
              disabled={loadingContext}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            >
              <UserCheck />
              Active Patient
            </button>
            <button
              type="button"
              onClick={handleClearPatient}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Clear
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
              <div className="flex items-center justify-between px-1 pb-0.5 text-[10px] font-semibold text-slate-500">
                <span>Matches ({searchResults.length})</span>
                <button
                  type="button"
                  onClick={() => setSearchResults([])}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="max-h-24 overflow-y-auto divide-y divide-slate-100 rounded border border-slate-200 bg-white">
                {searchResults.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => {
                      setSearchResults([]);
                      void loadPatientById(hit.id, hit.satelliteId || 0);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1 text-left text-[11px] hover:bg-indigo-50 cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800">
                      <span className="font-mono text-indigo-600 mr-1.5">{hit.uhid || `IVF${hit.id}`}</span>
                      {hit.name}
                      {hit.mobile ? ` · ${hit.mobile}` : ''}
                    </span>
                    <span className="shrink-0 text-[10px] text-indigo-600 font-semibold">Load →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Cycle & Pre-set Category */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Cycle &amp; Pre-set Category
            </span>
            <span className="text-[10px] text-slate-400">Auto-ticks matching forms &amp; fills cycle numbers</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-0.5">
                Saved Patient Cycle (IVF / IUI)
              </label>
              <select
                value={selectedSavedCycleKey}
                onChange={(e) => void handleSavedCycleChange(e.target.value)}
                disabled={!patientCtx || (patientCtx.savedCycles || []).length === 0}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60"
              >
                <option value="">
                  {patientCtx
                    ? (patientCtx.savedCycles || []).length > 0
                      ? '- Auto (Latest filled) / Select cycle -'
                      : 'No saved cycles'
                    : '- Load a patient first -'}
                </option>
                {(patientCtx?.savedCycles || []).map((c) => {
                  const key = `${c.module}::${c.cycleId}`;
                  return (
                    <option key={key} value={key}>
                      {c.displayText}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-0.5">
                Case Category Preset
              </label>
              <select
                value={selectedPresetId}
                onChange={(e) => handlePresetChange(e.target.value)}
                disabled={presets.length === 0}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60"
              >
                <option value="">- Select case type to auto-tick -</option>
                {presets.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.id}. {pr.title} ({pr.paths.length})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: 3-Column smART Single-Page Workspace (Zero vertical page scroll on desktop) */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 items-stretch">
        {/* LEFT COLUMN (4 cols): PATIENT DETAILS (AUTO FILLED) + CLINIC & CONSULTANTS */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs flex flex-col justify-between space-y-2.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Patient Details (Auto Filled)
                </span>
                {loadingContext && <Loader2 className="h-3.5 w-3.5 text-indigo-600" />}
              </div>
              {clinic && (
                <button
                  type="button"
                  onClick={openClinicModal}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  <Building2 className="h-3 w-3" />
                  Clinic
                </button>
              )}
            </div>

            {/* Couple Highlight Bar */}
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-indigo-50/70 border border-indigo-100 px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">
                  Female / Wife / Woman
                </div>
                <div className="text-xs font-bold text-slate-900 truncate" title={p?.name || ''}>
                  {p?.name || '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">
                  Male / Husband / Man
                </div>
                <div className="text-xs font-bold text-slate-900 truncate" title={p?.partner || ''}>
                  {p?.partner || '—'}
                </div>
              </div>
            </div>

            {/* 3-Column Auto-Filled Metadata Grid */}
            <div className="grid grid-cols-3 gap-x-2.5 gap-y-1.5 text-[11px]">
              <AutoField label="UHID / Patient ID" value={p?.uhid} />
              <AutoField label="Registration No." value={p?.registrationNo} />
              <div>
                <div className="text-[9px] font-bold uppercase text-slate-400">Cycle No.</div>
                <input
                  type="text"
                  value={cycleNo}
                  onChange={(e) => {
                    setCycleNo(e.target.value);
                    markDirty();
                  }}
                  placeholder="-"
                  className="w-full rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <AutoField label="Age" value={p?.age} />
              <AutoField label="Date of Birth" value={p?.dob} />
              <div>
                <div className="text-[9px] font-bold uppercase text-slate-400">Date</div>
                <input
                  type="text"
                  value={consentDate}
                  onChange={(e) => {
                    setConsentDate(e.target.value);
                    markDirty();
                  }}
                  className="w-full rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <AutoField label="Mobile" value={p?.mobile} />
              <AutoField label="Aadhar (Female)" value={p?.aadhar} />
              <AutoField label="Aadhar (Male)" value={p?.maleAadhar} />

              <AutoField label="Residence Address" value={p?.address} className="col-span-2" wrap />
              <AutoField label="Email" value={p?.email} wrap />

              <AutoField label="Diagnosis" value={p?.diagnosis} className="col-span-3" wrap />
            </div>

            {/* Inline Parent/Guardian (F11) & Counsellor (F13) */}
            <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100">
              <div>
                <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                  Parent / Guardian (Form 11)
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={parentGuardian}
                    onChange={(e) => {
                      setParentGuardian(e.target.value);
                      markDirty();
                    }}
                    placeholder="Legal Guardian Name"
                    className="flex-1 min-w-0 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveParentGuardian()}
                    disabled={savingParentGuardian || !p?.id}
                    className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                  >
                    {savingParentGuardian ? '...' : 'Save'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                  Independent Counsellor (F13)
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={independentCounsellor}
                    onChange={(e) => {
                      setIndependentCounsellor(e.target.value);
                      markDirty();
                    }}
                    placeholder="Counsellor Name"
                    className="flex-1 min-w-0 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveIndependentCounsellor()}
                    disabled={savingCounsellor}
                    className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                  >
                    {savingCounsellor ? '...' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Clinic & Consultants Box */}
          {clinic && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2 text-[10px]">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold uppercase tracking-wider text-slate-600">
                  Clinic &amp; Consultants
                </span>
                <button
                  type="button"
                  onClick={openClinicModal}
                  className="font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-3 gap-x-2 gap-y-1">
                <ClinicCell label="Consultant 1" line1={clinic.consultant1} line2={clinic.consultant1Reg} />
                <ClinicCell label="Consultant 2" line1={clinic.consultant2} line2={clinic.consultant2Reg} />
                <ClinicCell label="Consultant 3 (Ref)" line1={p?.referredBy || clinic.consultant1} line2={clinic.consultantReg} />
                <ClinicCell label="ART Reg. No." line1={clinic.artRegNo} />
                <ClinicCell label="PCPNDT Reg." line1={clinic.pcpndtRegNo} />
                <ClinicCell label="Facility Type" line1={clinic.facilityType} />
                <ClinicCell label="Doctor (Forms)" line1={clinic.doctorConsentForms || p?.doctor} />
                <ClinicCell label="Witness Name" line1={clinic.witnessName} />
                <ClinicCell label="Witness Addr." line1={clinic.witnessAddress} />
              </div>
            </div>
          )}
        </section>

        {/* MIDDLE COLUMN (5 cols): SELECT CONSENT FORMS (Compact) */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Select Consent Forms
              </span>
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                {selectedPaths.length} forms · {estimatedPages} pg
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                <IndeterminateCheckbox
                  checked={allVisibleChecked}
                  indeterminate={someVisibleChecked}
                  onChange={toggleAllVisible}
                  ariaLabel="Toggle visible consent forms"
                />
                All
              </label>
              <button
                type="button"
                onClick={() => void loadCatalog(moduleName, true, true)}
                disabled={loadingCatalog}
                title="Refresh list"
                className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={loadingCatalog ? 'h-3 w-3 animate-spin' : 'h-3 w-3'} />
              </button>
            </div>
          </div>

          {/* Module Tabs + Quick Filter */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => void handleModuleSwitch('IVF')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  moduleName === 'IVF' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                IVF Module
              </button>
              <button
                type="button"
                onClick={() => void handleModuleSwitch('IUI')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  moduleName === 'IUI' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                IUI Module
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-1 justify-end">
              <input
                type="text"
                value={formFilter}
                onChange={(e) => setFormFilter(e.target.value)}
                placeholder="Filter form name..."
                className="w-36 sm:w-44 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              {selectedPaths.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPaths([]);
                    setSelectedPresetId('');
                    markDirty();
                  }}
                  className="text-[10px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Category Quick-Filter Pills */}
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveCategoryTab('ALL')}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                activeCategoryTab === 'ALL'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({selectedPaths.length}/{allForms.length})
            </button>
            {categories.map((cat) => {
              const catSel = cat.forms.filter((f) => selectedSet.has(f.relativePath)).length;
              const active = activeCategoryTab === cat.title;
              return (
                <button
                  key={cat.title}
                  type="button"
                  onClick={() => setActiveCategoryTab(cat.title)}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : catSel > 0
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {shortCatLabel(cat.title)} ({catSel}/{cat.forms.length})
                </button>
              );
            })}
          </div>

          {/* Bounded Scrollable Form Checklist (Fits single screen!) */}
          <div className="mt-2 flex-1 max-h-[430px] overflow-y-auto pr-1 space-y-2">
            {loadingCatalog && categories.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 text-indigo-600" />
                Loading {moduleName} forms...
              </div>
            ) : visibleCategories.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                No matching consent forms.
              </div>
            ) : (
              visibleCategories.map((cat) => {
                const catSelCount = cat.forms.filter((f) => selectedSet.has(f.relativePath)).length;
                const catAll = cat.forms.length > 0 && catSelCount === cat.forms.length;
                const catSome = catSelCount > 0 && !catAll;

                return (
                  <div key={cat.title} className="space-y-1">
                    <div className="flex items-center justify-between rounded bg-slate-50 px-2 py-1 border border-slate-200/70">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                        <IndeterminateCheckbox
                          checked={catAll}
                          indeterminate={catSome}
                          onChange={() => toggleCategoryForms(cat)}
                          ariaLabel={`Select all in ${cat.title}`}
                        />
                        <span>{cat.title}</span>
                      </label>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {catSelCount}/{cat.forms.length}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      {cat.forms.map((form) => {
                        const checked = selectedSet.has(form.relativePath);
                        return (
                          <label
                            key={form.relativePath}
                            title={form.relativePath}
                            className={`flex items-center gap-2 rounded-md border px-2 py-1 text-[11px] cursor-pointer transition ${
                              checked
                                ? 'border-indigo-300 bg-indigo-50/70 text-indigo-950 font-medium'
                                : 'border-transparent hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSingleForm(form.relativePath)}
                              className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                            <span className="flex-1 truncate" title={form.displayName}>
                              {form.displayName}
                            </span>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              ~{estimateFormPages(form.displayName)}p
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT COLUMN (3 cols): PDF ACTIONS + RECENT BOOKS */}
        <div className="lg:col-span-3 flex flex-col gap-2.5">
          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                PDF Actions
              </span>
              {lastBuilt && !isDirty && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  Built · {lastBuilt.pageCount}p
                </span>
              )}
            </div>

            {buildingAction && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] text-indigo-900">
                <div className="flex items-center gap-1.5 font-medium">
                  <Loader2 className="h-3 w-3 text-indigo-600" />
                  <span>Converting {selectedPaths.length} forms...</span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void executePdfAction('Generate')}
              disabled={Boolean(buildingAction) || selectedPaths.length === 0}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {buildingAction === 'Generate' ? <Loader2 /> : <Download />}
              Generate &amp; Download PDF
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => void executePdfAction('Preview')}
                disabled={Boolean(buildingAction) || selectedPaths.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {buildingAction === 'Preview' ? <Loader2 /> : <Eye className="h-3 w-3 text-indigo-600" />}
                Preview PDF
              </button>

              <button
                type="button"
                onClick={() => void executePdfAction('Print')}
                disabled={Boolean(buildingAction) || selectedPaths.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {buildingAction === 'Print' ? <Loader2 /> : <Printer className="h-3 w-3 text-emerald-600" />}
                Print PDF
              </button>
            </div>
          </section>

          <section className="flex-1 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs flex flex-col">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Recent Books ({recentBooks.length})
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const list = await fetchRecentConsentBooks(token);
                    setRecentBooks(list);
                  } catch {
                    // ignore
                  }
                }}
                title="Refresh"
                className="text-slate-400 hover:text-indigo-600 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>

            {recentBooks.length === 0 ? (
              <p className="py-6 text-center text-[11px] text-slate-400">
                Generated PDFs appear here after building a book.
              </p>
            ) : (
              <div className="mt-1.5 flex-1 max-h-[300px] overflow-y-auto divide-y divide-slate-100">
                {recentBooks.map((b) => {
                  const enc = encodeURIComponent(b.fileName);
                  const sessionBlob = sessionBlobUrlsRef.current[b.fileName];
                  const dlUrl = sessionBlob || `/api/consent/book?file=${enc}`;
                  const pvUrl = sessionBlob || `/api/consent/book?file=${enc}&preview=1`;
                  const prUrl = `/api/consent/book?file=${enc}&print=1`;
                  const modalTitle = `${b.patientName} (${b.uhid}) — ${b.forms} forms, ${b.pages} pg`;
                  return (
                    <div key={b.id} className="flex items-center justify-between gap-1.5 py-1.5 text-[11px]">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate" title={b.patientName}>
                          {b.patientName}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {b.uhid} · {b.forms}f · {b.pages}p · {b.generatedOn}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void openPreviewWithBlob({
                              fileName: b.fileName,
                              title: modalTitle,
                              fetchUrl: pvUrl,
                              downloadUrl: dlUrl,
                              printUrl: prUrl,
                            })
                          }
                          title="View"
                          className="rounded p-1 text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        >
                          <Eye />
                        </button>
                        <a
                          href={dlUrl}
                          download={b.fileName}
                          title="Download"
                          className="rounded p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Download />
                        </a>
                        <button
                          type="button"
                          onClick={() => openPrintView(prUrl, sessionBlob, modalTitle, b.fileName)}
                          title="Print"
                          className="rounded p-1 text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                        >
                          <Printer />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Clinic Overrides Modal */}
      {clinicModalOpen && clinicDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Edit Clinic &amp; Merge Overrides</h3>
                <p className="text-[11px] text-slate-500">
                  Used when filling Word consent templates (Consultants, ART/PCPNDT Reg, Witness, Counsellor).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClinicModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <ModalInput
                label="Clinic Name"
                value={clinicDraft.name}
                onChange={(v) => setClinicDraft({ ...clinicDraft, name: v })}
                className="sm:col-span-2"
              />
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-600">Clinic Address</label>
                  {clinicDraft.reportAddressHint && (
                    <button
                      type="button"
                      onClick={() =>
                        setClinicDraft({ ...clinicDraft, address: clinicDraft.reportAddressHint || '' })
                      }
                      className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Use report address
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={clinicDraft.address}
                  onChange={(e) => setClinicDraft({ ...clinicDraft, address: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <ModalInput
                label="Consultant 1"
                value={clinicDraft.consultant1}
                onChange={(v) => setClinicDraft({ ...clinicDraft, consultant1: v })}
              />
              <ModalInput
                label="Consultant 1 Reg No."
                value={clinicDraft.consultant1Reg}
                onChange={(v) => setClinicDraft({ ...clinicDraft, consultant1Reg: v })}
              />
              <ModalInput
                label="Consultant 2"
                value={clinicDraft.consultant2}
                onChange={(v) => setClinicDraft({ ...clinicDraft, consultant2: v })}
              />
              <ModalInput
                label="Consultant 2 Reg No."
                value={clinicDraft.consultant2Reg}
                onChange={(v) => setClinicDraft({ ...clinicDraft, consultant2Reg: v })}
              />
              <ModalInput
                label="Consultant Reg (Combined)"
                value={clinicDraft.consultantReg}
                onChange={(v) => setClinicDraft({ ...clinicDraft, consultantReg: v })}
              />
              <ModalInput
                label="Consultant Address"
                value={clinicDraft.consultantAddress}
                onChange={(v) => setClinicDraft({ ...clinicDraft, consultantAddress: v })}
              />
              <ModalInput
                label="ART Registration No."
                value={clinicDraft.artRegNo}
                onChange={(v) => setClinicDraft({ ...clinicDraft, artRegNo: v })}
              />
              <ModalInput
                label="PCPNDT Registration No."
                value={clinicDraft.pcpndtRegNo}
                onChange={(v) => setClinicDraft({ ...clinicDraft, pcpndtRegNo: v })}
              />
              <ModalInput
                label="Facility Type"
                value={clinicDraft.facilityType}
                onChange={(v) => setClinicDraft({ ...clinicDraft, facilityType: v })}
              />
              <ModalInput
                label="Doctor (Consent Forms)"
                value={clinicDraft.doctorConsentForms}
                onChange={(v) => setClinicDraft({ ...clinicDraft, doctorConsentForms: v })}
              />
              <ModalInput
                label="Witness Name"
                value={clinicDraft.witnessName}
                onChange={(v) => setClinicDraft({ ...clinicDraft, witnessName: v })}
              />
              <ModalInput
                label="Witness Address"
                value={clinicDraft.witnessAddress}
                onChange={(v) => setClinicDraft({ ...clinicDraft, witnessAddress: v })}
              />
              <ModalInput
                label="Independent Counsellor (Form 13)"
                value={clinicDraft.independentCounsellor}
                onChange={(v) => setClinicDraft({ ...clinicDraft, independentCounsellor: v })}
                className="sm:col-span-2"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setClinicModalOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveClinicModal()}
                disabled={savingClinic}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {savingClinic ? <Loader2 /> : <Save />}
                Save Overrides
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-xs">
          <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 text-white">
              <div className="flex items-center gap-2 text-xs font-semibold truncate">
                <FileText className="h-4 w-4 text-indigo-400 shrink-0" />
                <span className="truncate">{previewModal.title}</span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewModal.downloadUrl}
                  download={previewModal.fileName}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <Download />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() =>
                    openPrintView(
                      previewModal.printUrl,
                      previewModal.blobUrl,
                      previewModal.title,
                      previewModal.fileName
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
                >
                  <Printer />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {previewModal.loading ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-slate-950 text-xs text-slate-300">
                <Loader2 className="h-5 w-5 text-indigo-400" />
                <span>Loading PDF preview…</span>
              </div>
            ) : previewModal.error ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-slate-950 px-6 text-center text-xs text-rose-300">
                <AlertCircle className="h-5 w-5 text-rose-400" />
                <span>{previewModal.error}</span>
              </div>
            ) : (
              <iframe
                src={previewModal.url}
                title="Consent Book PDF Preview"
                className="flex-1 w-full bg-white border-0"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AutoField({
  label,
  value,
  className = '',
  wrap = false,
}: {
  label: string;
  value?: string | number | null;
  className?: string;
  wrap?: boolean;
}) {
  const txt = value && String(value).trim() ? String(value).trim() : '—';
  return (
    <div className={className}>
      <div className="text-[9px] font-bold uppercase text-slate-400">{label}</div>
      <div
        className={`font-semibold text-slate-800 leading-snug ${wrap ? 'break-words' : 'truncate'}`}
        title={txt}
      >
        {txt}
      </div>
    </div>
  );
}

function ClinicCell({
  label,
  line1,
  line2,
}: {
  label: string;
  line1?: string;
  line2?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[9px] font-bold uppercase text-slate-400">{label}</div>
      <div className="font-semibold text-slate-800 truncate" title={line1 || ''}>
        {line1 && line1.trim() ? line1 : '—'}
      </div>
      {line2 && line2.trim() && (
        <div className="text-[9px] text-slate-500 truncate" title={line2}>
          {line2}
        </div>
      )}
    </div>
  );
}

function ModalInput({
  label,
  value,
  onChange,
  className = '',
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="block font-medium text-slate-600 mb-1">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
      />
    </div>
  );
}
