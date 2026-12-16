'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { usePatientIds } from '@/components/clinical/clinical-shared';
import { useAuth } from '@/contexts/auth-context';
import { apiFetch } from '@/lib/api';
import { Cr80CardRenderer } from '@/components/smartcard/cr80-card-renderer';
import { downloadCr80Pdf, downloadCr80Pngs } from '@/components/smartcard/cr80-export';
import { transliterateToHindi } from '@/lib/hindi-transliterate';

export interface SmartCardRecord {
  id: string;
  cardUid: string;
  rfidTapped?: boolean;
  rfidTappedAt?: string;
  printedCount?: number;
  lastPrintedAt?: string;
  holderName: string;
  holderNameHindi?: string;
  holderType: 'Patient Couple' | 'Embryologist' | 'Doctor' | 'Lab Technician' | 'Donor';
  identifierId: string; // UHID or Staff ID
  secondaryName?: string; // Partner Name for Couples
  secondaryNameHindi?: string;
  gender?: string; // Female | Male | Couple
  dob?: string; // e.g. 14/05/1992
  contactNo?: string; // e.g. +91 98204 51120
  address?: string; // Patient home address (printed on card back)
  age?: string; // e.g. 34 Y
  bloodGroup?: string; // e.g. B +ve
  registeredDate?: string; // e.g. 01/09/2026
  doctorName?: string; // e.g. Dr. Aarti Sharma
  zones: string[];
  issueDate: string;
  expiryDate: string;
  status: 'Active' | 'Suspended' | 'Revoked' | 'Expired';
  photoUrl?: string;
  photoGradient: string;
  avatarInitials: string;
  lastTapTime?: string;
  lastTapZone?: string;
}

export interface AccessLogItem {
  id: string;
  timestamp: string;
  cardUid: string;
  holderName: string;
  holderType: string;
  zone: string;
  result: 'Granted' | 'Denied - Unauthorized Zone' | 'Denied - Card Suspended' | 'Mismatch Alert';
  doorName: string;
}

const AVAILABLE_ZONES = [
  { id: 'cleanroom', name: 'Class 10,000 IVF Cleanroom', icon: '🔬', level: 'High' },
  { id: 'embryo_lab', name: 'Embryo Culture Suite (Incubators)', icon: '🧫', level: 'Critical' },
  { id: 'cryo_vault', name: 'Cryobank & Nitrogen (LN2) Vault', icon: '❄️', level: 'Critical' },
  { id: 'andrology', name: 'Andrology & Semen Processing', icon: '🧪', level: 'Medium' },
  { id: 'opu_ot', name: 'OPU & ET Operating Theaters', icon: '🏥', level: 'High' },
  { id: 'patient_gate', name: 'Patient Check-in & Witness Gate', icon: '🚪', level: 'Standard' },
];

const INITIAL_CARDS: SmartCardRecord[] = [
  {
    id: 'sc-1',
    cardUid: '',
    rfidTapped: false,
    printedCount: 0,
    holderName: 'Farah Mohammed Khan',
    holderNameHindi: 'फ़राह मोहम्मद खान',
    secondaryName: 'Mohammed Shaikh',
    secondaryNameHindi: 'मोहम्मद शेख',
    holderType: 'Patient Couple',
    identifierId: 'PT-004',
    gender: 'Female',
    dob: '14/05/1992',
    contactNo: '+91 98204 51120',
    address: 'Flat 402, Sunshine Residency, Bandra West, Mumbai - 400050',
    age: '34 Y',
    bloodGroup: 'B +ve',
    registeredDate: '2026-09-01',
    doctorName: 'Dr. Aarti Sharma',
    zones: ['Patient Check-in & Witness Gate', 'OPU & ET Operating Theaters'],
    issueDate: '2026-09-01',
    expiryDate: '2027-09-01',
    status: 'Active',
    photoGradient: 'from-pink-500 to-purple-600',
    avatarInitials: 'FK',
    lastTapTime: 'Today, 09:14 AM',
    lastTapZone: 'OPU & ET Operating Theaters',
  },
  {
    id: 'sc-2',
    cardUid: 'FT-RFID-9102-3341',
    rfidTapped: true,
    printedCount: 1,
    holderName: 'Anita Rajesh Patel',
    holderNameHindi: 'अनीता राजेश पटेल',
    secondaryName: 'Rajesh Patel',
    secondaryNameHindi: 'राजेश पटेल',
    holderType: 'Patient Couple',
    identifierId: 'PT-001',
    gender: 'Female',
    dob: '22/08/1990',
    contactNo: '+91 98192 44310',
    address: 'B-12, Green Park Society, Shivaji Nagar, Pune - 411005',
    age: '36 Y',
    bloodGroup: 'O +ve',
    registeredDate: '2026-08-15',
    doctorName: 'Dr. Aarti Sharma',
    zones: ['Patient Check-in & Witness Gate', 'OPU & ET Operating Theaters'],
    issueDate: '2026-08-15',
    expiryDate: '2027-08-15',
    status: 'Active',
    photoGradient: 'from-violet-500 to-indigo-600',
    avatarInitials: 'AP',
    lastTapTime: 'Yesterday, 11:20 AM',
    lastTapZone: 'Patient Check-in & Witness Gate',
  },
  {
    id: 'sc-3',
    cardUid: 'FT-EMB-1001-A94F',
    rfidTapped: true,
    printedCount: 1,
    holderName: 'Dr. Sachin Kadam',
    holderNameHindi: 'डॉ. सचिन कदम',
    holderType: 'Embryologist',
    identifierId: 'EMB-01',
    gender: 'Male',
    doctorName: 'Chief Clinical Embryologist',
    zones: [
      'Class 10,000 IVF Cleanroom',
      'Embryo Culture Suite (Incubators)',
      'Cryobank & Nitrogen (LN2) Vault',
      'Andrology & Semen Processing',
      'OPU & ET Operating Theaters',
    ],
    issueDate: '2026-01-15',
    expiryDate: '2027-01-15',
    status: 'Active',
    photoGradient: 'from-blue-600 to-indigo-800',
    avatarInitials: 'SK',
    lastTapTime: 'Today, 10:45 AM',
    lastTapZone: 'Class 10,000 IVF Cleanroom',
  },
  {
    id: 'sc-4',
    cardUid: 'FT-DOC-2004-C81B',
    rfidTapped: true,
    printedCount: 1,
    holderName: 'Dr. Aarti Sharma',
    holderNameHindi: 'डॉ. आरती शर्मा',
    holderType: 'Doctor',
    identifierId: 'DOC-03',
    gender: 'Female',
    doctorName: 'Senior IVF Specialist & Director',
    zones: ['OPU & ET Operating Theaters', 'Patient Check-in & Witness Gate'],
    issueDate: '2026-03-10',
    expiryDate: '2027-03-10',
    status: 'Active',
    photoGradient: 'from-purple-600 to-violet-900',
    avatarInitials: 'AS',
    lastTapTime: 'Today, 08:30 AM',
    lastTapZone: 'OPU & ET Operating Theaters',
  },
  {
    id: 'sc-5',
    cardUid: 'FT-LAB-3008-E45D',
    rfidTapped: true,
    printedCount: 1,
    holderName: 'Rahul Verma',
    holderNameHindi: 'राहुल वर्मा',
    holderType: 'Lab Technician',
    identifierId: 'LAB-05',
    gender: 'Male',
    zones: ['Andrology & Semen Processing', 'Cryobank & Nitrogen (LN2) Vault'],
    issueDate: '2026-04-01',
    expiryDate: '2027-04-01',
    status: 'Active',
    photoGradient: 'from-emerald-600 to-teal-800',
    avatarInitials: 'RV',
    lastTapTime: 'Yesterday, 04:12 PM',
    lastTapZone: 'Cryobank & Nitrogen (LN2) Vault',
  },
  {
    id: 'sc-6',
    cardUid: 'FT-DNR-4091-889A',
    rfidTapped: true,
    printedCount: 0,
    holderName: 'Donor D-902',
    holderNameHindi: 'डोनर डी-902',
    holderType: 'Donor',
    identifierId: 'OD-902',
    gender: 'Female',
    zones: ['Patient Check-in & Witness Gate'],
    issueDate: '2026-09-10',
    expiryDate: '2026-09-28',
    status: 'Suspended',
    photoGradient: 'from-amber-500 to-orange-700',
    avatarInitials: 'DN',
    lastTapTime: '3 days ago',
    lastTapZone: 'Patient Check-in & Witness Gate',
  },
];

const INITIAL_LOGS: AccessLogItem[] = [
  {
    id: 'log-1',
    timestamp: 'Today, 10:45:12 AM',
    cardUid: 'FT-EMB-1001-A94F',
    holderName: 'Dr. Sachin Kadam',
    holderType: 'Embryologist',
    zone: 'Class 10,000 IVF Cleanroom',
    doorName: 'Cleanroom Airlock Door #1',
    result: 'Granted',
  },
  {
    id: 'log-2',
    timestamp: 'Today, 09:14:03 AM',
    cardUid: 'FT-RFID-8842-9901',
    holderName: 'Farah Mohammed Khan',
    holderType: 'Patient Couple',
    zone: 'OPU & ET Operating Theaters',
    doorName: 'OT Bay 2 Patient Ingress',
    result: 'Granted',
  },
  {
    id: 'log-3',
    timestamp: 'Today, 08:52:19 AM',
    cardUid: 'FT-DNR-4091-889A',
    holderName: 'Donor D-902',
    holderType: 'Donor',
    zone: 'Class 10,000 IVF Cleanroom',
    doorName: 'Cleanroom Airlock Door #1',
    result: 'Denied - Unauthorized Zone',
  },
  {
    id: 'log-4',
    timestamp: 'Today, 08:30:45 AM',
    cardUid: 'FT-DOC-2004-C81B',
    holderName: 'Dr. Aarti Sharma',
    holderType: 'Doctor',
    zone: 'OPU & ET Operating Theaters',
    doorName: 'OT Doctors Scrub Entry',
    result: 'Granted',
  },
];

// Play pleasant web audio synth beep on tap
function playBeep(success: boolean) {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (success) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.setValueAtTime(196, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function SmartCardClient() {
  const searchParams = useSearchParams();
  const { token } = useAuth();
  const { selectedPatient, patientName, patId, satId } = usePatientIds();
  const partnerName = selectedPatient?.partner ?? '';

  const [cards, setCards] = useState<SmartCardRecord[]>(INITIAL_CARDS);
  const [logs, setLogs] = useState<AccessLogItem[]>(INITIAL_LOGS);
  const [selectedCardId, setSelectedCardId] = useState<string>(INITIAL_CARDS[0].id);

  // Card View Controls
  const [cardSideView, setCardSideView] = useState<'front' | 'back' | 'both'>('front');
  const [clinicName, setClinicName] = useState<string>('SMART');
  const [footerText, setFooterText] = useState<string>('Clinic Contact: +91 22 4900 8800');

  // Modals & simulation
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showTapModal, setShowTapModal] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Print Modal Configuration
  const [printSides, setPrintSides] = useState<'both' | 'front' | 'back'>('both');
  const [printPreset, setPrintPreset] = useState<'zc300' | 'zd611r' | 'a4'>('zc300');
  const [ribbonType, setRibbonType] = useState<'ymcko' | 'resin-black'>('ymcko');
  const [exporting, setExporting] = useState<'pdf' | 'png' | null>(null);

  // Tap simulation state
  const [simDoor, setSimDoor] = useState(AVAILABLE_ZONES[0].name);
  const [tapFeedback, setTapFeedback] = useState<{
    success: boolean;
    text: string;
    holder: string;
    zone: string;
  } | null>(null);

  // New Card Form state
  const [newHolderType, setNewHolderType] = useState<SmartCardRecord['holderType']>('Patient Couple');
  const [newHolderName, setNewHolderName] = useState(patientName || '');
  const [newHolderNameHindi, setNewHolderNameHindi] = useState(transliterateToHindi(patientName));
  const [newPartnerName, setNewPartnerName] = useState(partnerName || '');
  const [newPartnerNameHindi, setNewPartnerNameHindi] = useState(transliterateToHindi(partnerName));
  const [newDob, setNewDob] = useState('15/06/1993');
  const [newContactNo, setNewContactNo] = useState('+91 98204 51120');
  const [newAddress, setNewAddress] = useState('Flat 402, Sunshine Residency, Bandra West, Mumbai - 400050');
  const [newPhotoUrl, setNewPhotoUrl] = useState<string>('');
  const [newIdNumber, setNewIdNumber] = useState(selectedPatient?.uhid || 'PT-AUTO');
  const [newCardUid, setNewCardUid] = useState('');
  const [newSelectedZones, setNewSelectedZones] = useState<string[]>([AVAILABLE_ZONES[0].name, AVAILABLE_ZONES[4].name]);
  const [newValidityMonths, setNewValidityMonths] = useState('12');

  // Physical White Card RFID Tap Binding & DB Sync State
  const [rfidTapInput, setRfidTapInput] = useState('');
  const [rfidBinding, setRfidBinding] = useState(false);
  const [rfidError, setRfidError] = useState<string | null>(null);
  const [rfidHighlight, setRfidHighlight] = useState(false);
  const [scanLookupInput, setScanLookupInput] = useState('');
  const [scanLookupLoading, setScanLookupLoading] = useState(false);
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const rfidInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const refreshFromDatabase = async () => {
    try {
      const res = await fetch('/api/smartcard', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.cards)) {
        if (data.cards.length > 0) {
          setCards(data.cards);
        }
        if (Array.isArray(data.logs)) {
          setLogs(data.logs);
        }
        setDbConnected(Boolean(data.dbConnected));
      }
    } catch {
      // Keep local resilient fallback if network unavailable
    }
  };

  useEffect(() => {
    void refreshFromDatabase();
  }, []);

  // Dynamically hydrate active patient demographics & clinic settings from SQL Server
  useEffect(() => {
    if (!token) return;
    apiFetch<{ success: boolean; data?: { clinicName?: string; contactPhone?: string } }>(
      '/consent?action=clinic',
      {},
      token
    )
      .then((res) => {
        if (res.data?.contactPhone) {
          setFooterText(`Clinic Contact: ${res.data.contactPhone}`);
        }
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token || !patId) return;
    apiFetch<{
      success: boolean;
      data?: {
        patient?: {
          uhid?: string;
          name?: string;
          partner?: string;
          dob?: string;
          mobile?: string;
          address?: string;
          age?: string;
          date?: string;
        };
        clinic?: { consultant1?: string };
      };
    }>(`/consent?action=patient-context&patId=${patId}&satId=${satId || 0}`, {}, token)
      .then((res) => {
        const p = res.data?.patient;
        if (!p || !p.name) return;
        const uhidVal = p.uhid || selectedPatient?.uhid || `PT-${patId}`;
        setCards((prev) => {
          const existingIdx = prev.findIndex(
            (c) => c.identifierId.toLowerCase() === uhidVal.toLowerCase()
          );
          if (existingIdx >= 0) {
            const next = [...prev];
            const ex = next[existingIdx];
            next[existingIdx] = {
              ...ex,
              holderName: p.name || ex.holderName,
              holderNameHindi: ex.holderNameHindi || transliterateToHindi(p.name || ex.holderName),
              secondaryName: p.partner || ex.secondaryName,
              secondaryNameHindi:
                ex.secondaryNameHindi || (p.partner ? transliterateToHindi(p.partner) : undefined),
              dob: p.dob && p.dob !== '—' ? p.dob : ex.dob,
              contactNo: p.mobile && p.mobile !== '—' ? p.mobile : ex.contactNo,
              address: p.address && p.address !== '—' ? p.address : ex.address,
              age: p.age && p.age !== '—' ? p.age : ex.age,
              doctorName: res.data?.clinic?.consultant1 || ex.doctorName,
            };
            setSelectedCardId(ex.id);
            return next;
          }
          const created: SmartCardRecord = {
            id: `sc-pat-${patId}`,
            cardUid: '',
            rfidTapped: false,
            printedCount: 0,
            holderName: p.name || '',
            holderNameHindi: transliterateToHindi(p.name || ''),
            secondaryName: p.partner && p.partner !== '—' ? p.partner : undefined,
            secondaryNameHindi: p.partner && p.partner !== '—' ? transliterateToHindi(p.partner) : undefined,
            holderType: 'Patient Couple',
            identifierId: uhidVal,
            gender: selectedPatient?.gender || 'Female',
            dob: p.dob && p.dob !== '—' ? p.dob : '',
            contactNo: p.mobile && p.mobile !== '—' ? p.mobile : '',
            address: p.address && p.address !== '—' ? p.address : '',
            age: p.age && p.age !== '—' ? p.age : '',
            registeredDate: new Date().toISOString().split('T')[0],
            doctorName: res.data?.clinic?.consultant1 || '',
            zones: ['Patient Check-in & Witness Gate', 'OPU & ET Operating Theaters'],
            issueDate: new Date().toISOString().split('T')[0],
            expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            status: 'Active',
            photoGradient: 'from-pink-500 to-purple-600',
            avatarInitials: (p.name || 'PT').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase(),
            lastTapTime: 'Awaiting White Card Tap',
            lastTapZone: 'Desk Reader',
          };
          setSelectedCardId(created.id);
          return [created, ...prev];
        });
      })
      .catch(() => {});
  }, [token, patId, satId, selectedPatient?.uhid, selectedPatient?.gender]);

  const persistCardUpsert = async (card: SmartCardRecord) => {
    try {
      await fetch('/api/smartcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upsert', card }),
      });
    } catch {
      // Non-blocking sync
    }
  };

  // Synchronize URL search params (e.g. from Patient Master "💳 Card" navigation)
  useEffect(() => {
    const uhidParam = searchParams.get('uhid');
    const nameParam = searchParams.get('name');
    const partnerParam = searchParams.get('partner');
    const uidParam = searchParams.get('uid');

    if (uhidParam) {
      // Find if this patient already has a card
      const existing = cards.find(
        (c) => c.identifierId.toLowerCase() === uhidParam.toLowerCase() || (uidParam && c.cardUid === uidParam)
      );

      if (existing) {
        setSelectedCardId(existing.id);
      } else if (nameParam) {
        // Synthesize and auto-register card for this patient
        const newUid = uidParam || '';
        const autoCard: SmartCardRecord = {
          id: `sc-auto-${Date.now()}`,
          cardUid: newUid,
          rfidTapped: Boolean(uidParam),
          printedCount: 0,
          holderName: nameParam,
          holderNameHindi: transliterateToHindi(nameParam),
          secondaryName: partnerParam || undefined,
          secondaryNameHindi: partnerParam ? transliterateToHindi(partnerParam) : undefined,
          holderType: 'Patient Couple',
          identifierId: uhidParam,
          gender: 'Female',
          dob: '14/05/1992',
          contactNo: '+91 98204 51120',
          address: 'Flat 402, Sunshine Residency, Bandra West, Mumbai - 400050',
          age: '34 Y',
          bloodGroup: 'B +ve',
          registeredDate: new Date().toISOString().split('T')[0],
          doctorName: 'Dr. Aarti Sharma',
          zones: ['Patient Check-in & Witness Gate', 'OPU & ET Operating Theaters'],
          issueDate: new Date().toISOString().split('T')[0],
          expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          status: 'Active',
          photoGradient: 'from-rose-500 to-indigo-600',
          avatarInitials: nameParam.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase(),
          lastTapTime: 'Just Registered',
          lastTapZone: 'Patient Master',
        };
        setCards((prev) => [autoCard, ...prev]);
        setSelectedCardId(autoCard.id);
        void persistCardUpsert(autoCard);
        showToast(`Loaded Lifetime Patient Card for ${nameParam} (${uhidParam})`);
      }
    }
  }, [searchParams]);

  const selectedCard = useMemo(() => {
    return cards.find((c) => c.id === selectedCardId) || cards[0];
  }, [cards, selectedCardId]);

  // Handle Tap Simulation
  const handleExecuteTap = (cardToTap: SmartCardRecord, door: string) => {
    const isSuspended = cardToTap.status !== 'Active';
    const hasPermission = cardToTap.zones.includes(door);
    const success = !isSuspended && hasPermission;

    playBeep(success);

    const resultStatus: AccessLogItem['result'] = isSuspended
      ? 'Denied - Card Suspended'
      : !hasPermission
      ? 'Denied - Unauthorized Zone'
      : 'Granted';

    const newLog: AccessLogItem = {
      id: `log-${Date.now()}`,
      timestamp: 'Just now',
      cardUid: cardToTap.cardUid,
      holderName: cardToTap.holderName,
      holderType: cardToTap.holderType,
      zone: door,
      doorName: `${door} Access Reader`,
      result: resultStatus,
    };

    setLogs((prev) => [newLog, ...prev]);

    // Update last tap in card
    setCards((prev) =>
      prev.map((c) =>
        c.id === cardToTap.id
          ? {
              ...c,
              lastTapTime: 'Just now',
              lastTapZone: door,
            }
          : c
      )
    );

    setTapFeedback({
      success,
      text: success
        ? `Access Granted! Door unlocked for ${cardToTap.holderName}`
        : isSuspended
        ? `Access Denied: Card is currently ${cardToTap.status}`
        : `Access Denied: ${cardToTap.holderName} does not have clearance for ${door}`,
      holder: cardToTap.holderName,
      zone: door,
    });

    void fetch('/api/smartcard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'tap-log',
        cardId: cardToTap.id,
        cardUid: cardToTap.cardUid,
        identifierId: cardToTap.identifierId,
        holderName: cardToTap.holderName,
        holderType: cardToTap.holderType,
        zone: door,
        doorName: `${door} Access Reader`,
        result: resultStatus,
        lastTapTime: 'Just now',
      }),
    }).catch(() => {});
  };

  // Toggle Card Status (Active / Suspended / Revoked)
  const handleToggleStatus = (cardId: string) => {
    const target = cards.find((c) => c.id === cardId);
    const nextStatus: SmartCardRecord['status'] = target?.status === 'Active' ? 'Suspended' : 'Active';
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== cardId) return c;
        showToast(`Card ${c.identifierId} is now ${nextStatus}`);
        return { ...c, status: nextStatus };
      })
    );
    void fetch('/api/smartcard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'tap-log', cardId, status: nextStatus }),
    }).catch(() => {});
  };

  // Issue New Card
  const handleIssueCardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolderName.trim()) {
      alert('Holder name is required');
      return;
    }

    const today = new Date();
    const expiry = new Date();
    expiry.setMonth(today.getMonth() + parseInt(newValidityMonths, 10));

    const cleanUid = newCardUid.trim();
    const newRecord: SmartCardRecord = {
      id: `sc-${Date.now()}`,
      cardUid: cleanUid,
      rfidTapped: Boolean(cleanUid),
      printedCount: 0,
      holderName: newHolderName,
      holderNameHindi: (newHolderNameHindi || '').trim() || transliterateToHindi(newHolderName),
      secondaryName: newHolderType === 'Patient Couple' ? newPartnerName : undefined,
      secondaryNameHindi:
        newHolderType === 'Patient Couple' && newPartnerName
          ? (newPartnerNameHindi || '').trim() || transliterateToHindi(newPartnerName)
          : undefined,
      holderType: newHolderType,
      identifierId: newIdNumber,
      gender: newHolderType === 'Patient Couple' ? 'Female' : 'Staff',
      dob: newDob.trim() || '15/06/1993',
      contactNo: newContactNo.trim() || '+91 98204 51120',
      address: newAddress.trim() || 'Flat 402, Sunshine Residency, Bandra West, Mumbai - 400050',
      age: '33 Y',
      bloodGroup: 'A +ve',
      registeredDate: today.toISOString().split('T')[0],
      doctorName: 'Dr. Aarti Sharma',
      zones: newSelectedZones,
      issueDate: today.toISOString().split('T')[0],
      expiryDate: expiry.toISOString().split('T')[0],
      status: 'Active',
      photoUrl: newPhotoUrl || undefined,
      photoGradient:
        newHolderType === 'Patient Couple'
          ? 'from-rose-500 to-indigo-600'
          : newHolderType === 'Embryologist'
          ? 'from-blue-600 to-violet-800'
          : 'from-emerald-600 to-cyan-700',
      avatarInitials: newHolderName
        .split(' ')
        .map((n: string) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      lastTapTime: 'Not yet tapped',
      lastTapZone: '-',
    };

    setCards((prev) => [newRecord, ...prev]);
    setSelectedCardId(newRecord.id);
    setShowIssueModal(false);
    void persistCardUpsert(newRecord);
    showToast(
      newRecord.rfidTapped
        ? `Smart Card issued & RFID bound for ${newHolderName}`
        : `Card created for ${newHolderName} — tap blank white RFID card before printing`
    );
    playBeep(true);
  };

  // Bind / Tap physical blank white RFID card to selected patient in SQL DB via SP
  const handleBindWhiteCardRfid = async (overrideUid?: string) => {
    const uid = (overrideUid ?? rfidTapInput).trim();
    if (!uid) {
      playBeep(false);
      setRfidError('Please tap your blank white RFID card on the reader (or enter its UID).');
      rfidInputRef.current?.focus();
      return;
    }

    setRfidBinding(true);
    setRfidError(null);
    try {
      const res = await fetch('/api/smartcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bind-rfid',
          cardId: selectedCard.id,
          rfidUid: uid,
          card: selectedCard,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        playBeep(false);
        setRfidError(data.message || 'Could not bind white card RFID UID.');
        showToast(data.message || 'RFID binding blocked.');
        return;
      }

      if (data.card) {
        setCards((prev) => prev.map((c) => (c.id === selectedCard.id ? data.card : c)));
      }
      setRfidTapInput('');
      setRfidHighlight(false);
      setRfidError(null);
      playBeep(true);
      showToast(`White card RFID synced with ${selectedCard.identifierId} — ready to print!`);
      void refreshFromDatabase();
    } catch {
      playBeep(false);
      setRfidError('Network error while saving RFID binding.');
    } finally {
      setRfidBinding(false);
    }
  };

  // Scan lookup (catches printed patient card details from physical RFID tap or QR/Barcode scan)
  const handleScanLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const token = scanLookupInput.trim();
    if (!token) return;

    setScanLookupLoading(true);
    try {
      const res = await fetch('/api/smartcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'lookup', scanCode: token }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.card) {
        playBeep(false);
        showToast(data.message || 'No patient card matched that RFID / QR scan.');
        return;
      }
      setCards((prev) => {
        const exists = prev.some((c) => c.id === data.card.id);
        return exists ? prev.map((c) => (c.id === data.card.id ? data.card : c)) : [data.card, ...prev];
      });
      setSelectedCardId(data.card.id);
      setScanLookupInput('');
      playBeep(true);
      showToast(`Caught patient from scan: ${data.card.holderName} (${data.card.identifierId})`);
    } catch {
      playBeep(false);
      showToast('Failed to query patient card by scan.');
    } finally {
      setScanLookupLoading(false);
    }
  };

  // Pre-Print Guard: Blocks printing/PDF/PNG until white card RFID is tapped & saved in DB
  const ensureRfidTappedBeforePrint = async (recordPrintEvent = false): Promise<boolean> => {
    if (!selectedCard.rfidTapped || !selectedCard.cardUid.trim()) {
      const msg = `Cannot print yet: Tap your blank white RFID card on the reader first so its chip is synced with PatID ${selectedCard.identifierId}.`;
      playBeep(false);
      setRfidError(msg);
      setRfidHighlight(true);
      setTimeout(() => {
        rfidInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        rfidInputRef.current?.focus();
      }, 60);
      showToast('Print locked — tap blank white RFID card first.');
      return false;
    }

    if (!recordPrintEvent) {
      return true;
    }

    try {
      const res = await fetch('/api/smartcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify-print', cardId: selectedCard.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.allowed) {
        playBeep(false);
        const msg =
          data.message ||
          `RFID not verified in database for ${selectedCard.identifierId}. Please tap your blank white card first.`;
        setRfidError(msg);
        setRfidHighlight(true);
        rfidInputRef.current?.focus();
        showToast(msg);
        return false;
      }
      if (data.card) {
        setCards((prev) => prev.map((c) => (c.id === selectedCard.id ? data.card : c)));
      }
      void refreshFromDatabase();
      return true;
    } catch {
      return true;
    }
  };

  const handleUpdateSelectedField = (
    field: 'holderName' | 'holderNameHindi' | 'secondaryName' | 'secondaryNameHindi' | 'contactNo' | 'address',
    value: string
  ) => {
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== selectedCard.id) return c;
        const nextCard =
          field === 'holderName'
            ? { ...c, holderName: value, holderNameHindi: transliterateToHindi(value) }
            : field === 'secondaryName'
            ? { ...c, secondaryName: value, secondaryNameHindi: value ? transliterateToHindi(value) : '' }
            : { ...c, [field]: value };

        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
          void persistCardUpsert(nextCard);
        }, 500);
        return nextCard;
      })
    );
  };

  const handleUpdateSelectedPhoto = (file: File | null) => {
    if (!file) {
      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== selectedCard.id) return c;
          const next = { ...c, photoUrl: undefined };
          void persistCardUpsert(next);
          return next;
        })
      );
      showToast('Removed patient photo from card.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setCards((prev) =>
        prev.map((c) => {
          if (c.id !== selectedCard.id) return c;
          const next = { ...c, photoUrl: dataUrl };
          void persistCardUpsert(next);
          return next;
        })
      );
      showToast('Updated patient photo on card.');
    };
    reader.readAsDataURL(file);
  };

  const handleOpenPrintModal = async () => {
    const ok = await ensureRfidTappedBeforePrint(false);
    if (ok) setShowPrintModal(true);
  };

  // Trigger Native Print Dialog (with Pre-Print RFID Check + Print Log SP)
  const handleTriggerPrint = async () => {
    const ok = await ensureRfidTappedBeforePrint(true);
    if (!ok) return;
    window.print();
  };

  const handleDownloadPdf = async () => {
    const ok = await ensureRfidTappedBeforePrint(true);
    if (!ok) return;
    setExporting('pdf');
    try {
      await downloadCr80Pdf({
        card: selectedCard,
        qrValue: qrString,
        ribbon: ribbonType,
        sides: printSides,
        preset: printPreset,
        clinicName,
        footerText,
      });
      showToast(
        printPreset === 'a4'
          ? 'Downloaded A4 2-up CR-80 Print PDF (exact 85.60 × 53.98 mm)'
          : 'Downloaded CR-80 Card Print PDF (85.60 × 53.98 mm)'
      );
    } catch {
      showToast('Failed to generate CR-80 Print PDF.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPngs = async () => {
    const ok = await ensureRfidTappedBeforePrint(true);
    if (!ok) return;
    setExporting('png');
    try {
      await downloadCr80Pngs({
        card: selectedCard,
        qrValue: qrString,
        ribbon: ribbonType,
        sides: printSides,
        clinicName,
        footerText,
      });
      showToast('Downloaded crisp 600 DPI PNGs (2022 × 1276 px · CR-80 ISO)');
    } catch {
      showToast('Failed to export 300 DPI PNGs.');
    } finally {
      setExporting(null);
    }
  };

  // FertiTrace Witnessing QR String Payload
  const qrString = `FT-WITNESS|UHID:${selectedCard.identifierId}|NAME:${encodeURIComponent(selectedCard.holderName)}|PARTNER:${encodeURIComponent(selectedCard.secondaryName || '')}|UID:${selectedCard.cardUid}|EXP:${selectedCard.expiryDate}`;

  return (
    <>
    <div className="space-y-2.5 pb-4 print:hidden">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-white px-4 py-3 shadow-xl ring-1 ring-emerald-500/20 animate-in fade-in slide-in-from-top-4">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">✓</span>
          <span className="text-xs font-bold text-slate-800">{toastMessage}</span>
        </div>
      )}

      {/* 1. Header Banner & Template Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-2 shadow-2xs">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-purple-800 text-white shadow-md shadow-indigo-500/20">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="5" width="20" height="14" rx="3" />
              <line x1="2" y1="10" x2="22" y2="10" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Smart Card & RFID Witnessing Studio
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                CR-80 ISO Print Engine Ready
              </span>
              {dbConnected !== null && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                    dbConnected
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  {dbConnected ? 'SQL SP Sync Active' : 'Local Demo Mode'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              ISO/IEC 7810 ID-1 (85.60 &times; 53.98 mm) · Blank RFID overlay &amp; cleanroom access
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void handleOpenPrintModal()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs transition active:scale-[0.98]"
            title="Open Print to CR-80 ISO Card Dialog"
          >
            <span>🖨️</span>
            <span>Print CR-80</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTapModal(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 transition active:scale-[0.98]"
          >
            <span>📶</span>
            <span>Simulate RFID Tap</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewHolderName(patientName || '');
              setNewHolderNameHindi(transliterateToHindi(patientName));
              setNewPartnerName(partnerName || '');
              setNewPartnerNameHindi(transliterateToHindi(partnerName));
              setNewIdNumber(selectedPatient?.uhid || 'PT-AUTO');
              setShowIssueModal(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs transition active:scale-[0.98]"
          >
            <span>+</span>
            <span>Issue New Card</span>
          </button>
        </div>
      </div>

      {/* 2. Guided White RFID Card Flow + View Bar */}
      <div className="rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/70 via-sky-50/50 to-slate-50 p-2 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-bold text-white shadow-2xs">
              <span>💳</span>
              <span>White RFID Card Sync &amp; Print Workflow</span>
            </span>
            <span className="text-[11px] font-medium text-slate-600 hidden sm:inline">
              Tap blank white card before printing so RFID chip + QR + Barcode point to the same patient
            </span>
          </div>

          {/* View Side Controller */}
          <div className="flex items-center gap-1 rounded-lg bg-white p-1 border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setCardSideView('front')}
              className={`rounded px-2.5 py-1 transition ${
                cardSideView === 'front' ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Front Side
            </button>
            <button
              type="button"
              onClick={() => setCardSideView('back')}
              className={`rounded px-2.5 py-1 transition ${
                cardSideView === 'back' ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Back Side
            </button>
            <button
              type="button"
              onClick={() => setCardSideView('both')}
              className={`rounded px-2.5 py-1 transition ${
                cardSideView === 'both' ? 'bg-slate-900 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dual View (CR-80)
            </button>
          </div>
        </div>

        {/* 4-Step Operator Flow */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
          <div
            className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-2 ${
              selectedCard.rfidTapped
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
                : 'border-amber-300 bg-amber-50 text-amber-950 ring-1 ring-amber-300'
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-extrabold shadow-2xs">
              {selectedCard.rfidTapped ? '✓' : '1'}
            </span>
            <div className="min-w-0">
              <div className="font-bold truncate">Tap Blank White Card</div>
              <div className="text-[10px] opacity-80 truncate">
                {selectedCard.rfidTapped ? 'Chip UID captured' : 'Required before print'}
              </div>
            </div>
          </div>

          <div
            className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-2 ${
              selectedCard.rfidTapped
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-extrabold shadow-2xs">
              {selectedCard.rfidTapped ? '✓' : '2'}
            </span>
            <div className="min-w-0">
              <div className="font-bold truncate">Synced in Database</div>
              <div className="text-[10px] opacity-80 truncate">
                Linked to {selectedCard.identifierId} via SP
              </div>
            </div>
          </div>

          <div
            className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-2 ${
              (selectedCard.printedCount || 0) > 0
                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900'
                : selectedCard.rfidTapped
                ? 'border-indigo-200 bg-white text-indigo-900'
                : 'border-slate-200 bg-white/70 text-slate-500'
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-extrabold shadow-2xs">
              {(selectedCard.printedCount || 0) > 0 ? '✓' : '3'}
            </span>
            <div className="min-w-0">
              <div className="font-bold truncate">Print CR-80 Card</div>
              <div className="text-[10px] opacity-80 truncate">
                {(selectedCard.printedCount || 0) > 0
                  ? `Printed ${selectedCard.printedCount}x`
                  : selectedCard.rfidTapped
                  ? 'Ready to print'
                  : 'Locked until step 1'}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 flex items-center gap-2 text-slate-700">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-extrabold">
              4
            </span>
            <div className="min-w-0">
              <div className="font-bold truncate">Scan RFID or QR</div>
              <div className="text-[10px] opacity-80 truncate">Catches full patient record</div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Top Metric KPI Tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">Lifetime Cards</span>
            <span className="text-[10px] text-emerald-600 font-medium">● {cards.filter((c) => c.status === 'Active').length} Active</span>
          </div>
          <p className="font-mono text-lg font-bold text-slate-900">{cards.length}</p>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">Patient Couple</span>
            <span className="text-[10px] text-purple-600 font-medium">Lifetime ID</span>
          </div>
          <p className="font-mono text-lg font-bold text-purple-900">
            {cards.filter((c) => c.holderType === 'Patient Couple').length}
          </p>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">Cleanroom Staff</span>
            <span className="text-[10px] text-slate-500 font-medium">Class 10k access</span>
          </div>
          <p className="font-mono text-lg font-bold text-indigo-900">
            {cards.filter((c) => c.zones.includes('Class 10,000 IVF Cleanroom')).length}
          </p>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">Access Events</span>
            <span className="text-[10px] text-slate-500 font-medium">
              {logs.filter((l) => l.result === 'Granted').length} Granted / {logs.filter((l) => l.result !== 'Granted').length} Denied
            </span>
          </div>
          <p className="font-mono text-lg font-bold text-emerald-900">{logs.length}</p>
        </div>
      </div>

      {/* 4. Main Center Split View: Realistic CR-80 Card Visualizer + Patient Management */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Left Column (Col 6): Visualizer & Direct Controls */}
        <div className="lg:col-span-6 space-y-2">
          {/* Card Dimensions & Spec Label */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-slate-700">ISO/IEC 7810 ID-1 (CR-80)</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                85.60 mm &times; 53.98 mm (3.37&quot; &times; 2.125&quot;)
              </span>
            </div>
          </div>

          {/* Visual Plastic Smart Card Container */}
          <div className="space-y-2.5">
            {/* FRONT SIDE (Rendered when side is 'front' or 'both') */}
            {(cardSideView === 'front' || cardSideView === 'both') && (
              <div className="relative group">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
                  <span>Front Side (Obverse)</span>
                  <span className="font-mono text-slate-500">Zebra ZC300 / ZC100 Compatible</span>
                </div>

                <Cr80CardRenderer
                  card={selectedCard}
                  qrValue={qrString}
                  side="front"
                  clinicName={clinicName}
                  footerText={footerText}
                  sizing="fluid"
                  className="shadow-xl"
                />
              </div>
            )}

            {/* BACK SIDE (Rendered when side is 'back' or 'both') */}
            {(cardSideView === 'back' || cardSideView === 'both') && (
              <div className="relative group">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
                  <span>Back Side (Reverse)</span>
                  <span className="font-mono text-slate-500">Legal Compliance &amp; Code 128 Barcode</span>
                </div>

                <Cr80CardRenderer
                  card={selectedCard}
                  qrValue={qrString}
                  side="back"
                  clinicName={clinicName}
                  footerText={footerText}
                  sizing="fluid"
                  className="shadow-xl"
                />
              </div>
            )}
          </div>

          {/* Quick Action Control Strip */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <button
              type="button"
              onClick={() => void handleOpenPrintModal()}
              className={`flex-1 min-w-[160px] rounded-lg px-3.5 py-2 text-xs font-bold text-white shadow-xs transition active:scale-[0.98] ${
                selectedCard.rfidTapped
                  ? 'bg-indigo-600 hover:bg-indigo-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {selectedCard.rfidTapped ? '🖨️ Print Card (CR-80)' : '🔒 Tap RFID First to Print'}
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleDownloadPdf()}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-white shadow-xs transition disabled:opacity-50"
              title="Download exact 85.60 × 53.98 mm Print PDF"
            >
              {exporting === 'pdf' ? 'Building PDF...' : '⬇ Print PDF'}
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleDownloadPngs()}
              className="rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 shadow-xs transition disabled:opacity-50"
              title="Download high-res 600 DPI PNGs (2022 × 1276 px)"
            >
              {exporting === 'png' ? 'Exporting...' : '⬇ 600 DPI PNG'}
            </button>
            <button
              type="button"
              onClick={() => handleExecuteTap(selectedCard, AVAILABLE_ZONES[0].name)}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition active:scale-[0.98]"
            >
              ⚡ Test RFID
            </button>
            <button
              type="button"
              onClick={() => handleToggleStatus(selectedCard.id)}
              className={`rounded-lg px-3 py-2 text-xs font-bold transition border shadow-xs ${
                selectedCard.status === 'Active'
                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              {selectedCard.status === 'Active' ? '⏸ Suspend' : '▶ Activate'}
            </button>
          </div>
        </div>

        {/* Right Column (Col 6): Scan Lookup, White RFID Binding & Card Details */}
        <div className="lg:col-span-6 space-y-3">
          {/* Step 4: Live RFID / QR / Barcode Scan Patient Lookup */}
          <form
            onSubmit={(e) => void handleScanLookup(e)}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 text-xs"
          >
            <span className="font-bold text-indigo-900 whitespace-nowrap">📡 Catch Card by Scan:</span>
            <input
              type="text"
              value={scanLookupInput}
              onChange={(e) => setScanLookupInput(e.target.value)}
              placeholder="Tap printed RFID card or scan Front QR / Back PatID..."
              className="flex-1 min-w-[180px] rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={scanLookupLoading}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {scanLookupLoading ? 'Finding...' : 'Find Patient'}
            </button>
          </form>

          {/* Pre-Print White Card RFID Binding Station (Not printed on card face) */}
          <div
            className={`rounded-xl border p-3.5 shadow-xs space-y-2.5 text-xs transition ${
              !selectedCard.rfidTapped
                ? rfidHighlight
                  ? 'border-rose-400 bg-rose-50/70 ring-2 ring-rose-300'
                  : 'border-amber-300 bg-amber-50/60'
                : 'border-emerald-200 bg-emerald-50/40'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm">{selectedCard.rfidTapped ? '🟢' : '⚠️'}</span>
                <span className="font-extrabold uppercase tracking-wider text-slate-800 text-[11px]">
                  Step 1: White Card RFID Check (Required Before Print)
                </span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                  selectedCard.rfidTapped
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-rose-100 text-rose-800 border-rose-300'
                }`}
              >
                {selectedCard.rfidTapped
                  ? `Synced in DB (${selectedCard.cardUid.slice(0, 4)}••••${selectedCard.cardUid.slice(-4)})`
                  : 'Not Tapped Yet — Print Locked'}
              </span>
            </div>

            <p className="text-[11px] text-slate-600 leading-snug">
              Tap your blank white PVC card on the USB RFID reader below before putting it in the card printer. The chip UID links silently to <strong>{selectedCard.identifierId}</strong> in SQL database (not printed on card artwork).
            </p>

            {rfidError && (
              <div className="rounded-lg border border-rose-300 bg-rose-100/90 px-3 py-2 text-[11px] font-bold text-rose-900">
                {rfidError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={rfidInputRef}
                type="text"
                value={rfidTapInput}
                onChange={(e) => {
                  setRfidTapInput(e.target.value);
                  if (rfidError) setRfidError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleBindWhiteCardRfid();
                  }
                }}
                placeholder={
                  selectedCard.rfidTapped
                    ? 'Tap another blank white card to replace RFID...'
                    : 'Click here & tap blank white card on USB RFID reader...'
                }
                className="flex-1 min-w-[210px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={rfidBinding}
                onClick={() => void handleBindWhiteCardRfid()}
                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white shadow-2xs disabled:opacity-50"
              >
                {rfidBinding ? 'Saving to DB...' : selectedCard.rfidTapped ? 'Re-Bind RFID' : 'Tap & Bind RFID'}
              </button>
              <button
                type="button"
                disabled={rfidBinding}
                onClick={() => {
                  const demoChip = `WH-${Math.floor(100000 + Math.random() * 900000)}`;
                  setRfidTapInput(demoChip);
                  void handleBindWhiteCardRfid(demoChip);
                }}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700"
                title="Simulate desk USB RFID card tap when hardware reader is disconnected"
              >
                📶 Demo Tap
              </button>
            </div>
          </div>

          {/* Card Details (Names, Contact, Address & Photo) */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3 text-xs">
            <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
              Card Details (Hindi &amp; English Names, Contact, Address &amp; Photo)
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Patient Name (English)
                </label>
                <input
                  type="text"
                  value={selectedCard.holderName}
                  onChange={(e) => handleUpdateSelectedField('holderName', e.target.value)}
                  placeholder="English name"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Patient Name (Hindi / हिंदी नाम)
                </label>
                <input
                  type="text"
                  value={selectedCard.holderNameHindi ?? transliterateToHindi(selectedCard.holderName)}
                  onChange={(e) => handleUpdateSelectedField('holderNameHindi', e.target.value)}
                  placeholder="हिंदी नाम"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                />
              </div>

              {selectedCard.holderType === 'Patient Couple' && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Husband Name (English)
                    </label>
                    <input
                      type="text"
                      value={selectedCard.secondaryName || ''}
                      onChange={(e) => handleUpdateSelectedField('secondaryName', e.target.value)}
                      placeholder="Husband English name"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Husband Name (Hindi / पति का नाम)
                    </label>
                    <input
                      type="text"
                      value={
                        selectedCard.secondaryNameHindi ??
                        (selectedCard.secondaryName ? transliterateToHindi(selectedCard.secondaryName) : '')
                      }
                      onChange={(e) => handleUpdateSelectedField('secondaryNameHindi', e.target.value)}
                      placeholder="पति का नाम (हिंदी)"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Patient Contact No.
                </label>
                <input
                  type="text"
                  value={selectedCard.contactNo || ''}
                  onChange={(e) => handleUpdateSelectedField('contactNo', e.target.value)}
                  placeholder="+91 98204 51120"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Clinic Contact No. (Card Footer)
                </label>
                <input
                  type="text"
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="Clinic Contact: +91 22 4900 8800"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Clinic Name on Card
                </label>
                <input
                  type="text"
                  value={clinicName}
                  onChange={(e) => setClinicName(e.target.value)}
                  placeholder="SMART"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold uppercase text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Patient Address (Back Side)
                </label>
                <input
                  type="text"
                  value={selectedCard.address || ''}
                  onChange={(e) => handleUpdateSelectedField('address', e.target.value)}
                  placeholder="Patient residential address"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Patient Photo
                </label>
                <div className="flex items-center gap-1.5">
                  <label className="flex-1 cursor-pointer rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-center text-[11px] font-bold text-slate-700 truncate">
                    {selectedCard.photoUrl ? 'Change Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        if (file) handleUpdateSelectedPhoto(file);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {selectedCard.photoUrl && (
                    <button
                      type="button"
                      onClick={() => handleUpdateSelectedPhoto(null)}
                      className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2 py-1.5 text-[11px] font-bold text-rose-700"
                      title="Remove photo"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Print to CR-80 ISO Card Modal */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4 max-h-[94vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-lg">🖨️</span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Print to CR-80 ISO Card</h3>
                  <p className="text-[11px] text-slate-500">
                    {printPreset === 'a4'
                      ? 'Standard A4 Sheet (Front & Back 2-up with trim guides)'
                      : 'Zebra ZC300 / ZC100 Card Printer · CR-80 (85.60 × 53.98 mm) · Code 128 in reserved lower quiet band'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {/* Print Settings Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Target Printer Preset</label>
                <select
                  value={printPreset}
                  onChange={(e) => setPrintPreset(e.target.value as 'zc300' | 'zd611r' | 'a4')}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 font-medium"
                >
                  <option value="zc300">Zebra ZC300 USB Card Printer</option>
                  <option value="zd611r">Zebra ZC100 Single-Sided Card Printer</option>
                  <option value="a4">Standard A4 Sheet (2x Cards)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Card Sides</label>
                <select
                  value={printSides}
                  onChange={(e) => setPrintSides(e.target.value as 'both' | 'front' | 'back')}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 font-medium"
                >
                  <option value="both">Both Sides (Duplex / 2-Page)</option>
                  <option value="front">Front Side Only</option>
                  <option value="back">Back Side Only</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Thermal Ribbon Type</label>
                <select
                  value={ribbonType}
                  onChange={(e) => setRibbonType(e.target.value as 'ymcko' | 'resin-black')}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 font-medium"
                >
                  <option value="ymcko">YMCKO Full Color Ribbon</option>
                  <option value="resin-black">Monochrome Resin Black (KrO)</option>
                </select>
              </div>
            </div>

            {/* CR-80 Dimension Specification Banner */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold">
                ISO/IEC 7810 ID-1 (CR-80) &middot; 30 mil PVC &middot; 0 mm Edge Bleed (300 DPI)
              </div>
              <span className="font-mono font-bold text-indigo-700 bg-white px-2 py-0.5 rounded border border-indigo-200">
                85.60 mm &times; 53.98 mm
              </span>
            </div>

            {/* Proportional Print Preview Queue */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Print Preview Queue
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {printSides === 'both' ? '2 Pages (Front + Back)' : '1 Page'} &middot;{' '}
                  {ribbonType === 'ymcko' ? 'Full Color YMCKO' : 'Resin Monochrome K'}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-100/90 p-4">
                <div
                  className={`grid gap-4 items-start justify-items-center ${
                    printSides === 'both' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {(printSides === 'both' || printSides === 'front') && (
                    <div className="w-full max-w-[390px] space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <span>Page 1 &middot; Front Side (Obverse)</span>
                        <span className="font-mono">85.6 &times; 53.98 mm</span>
                      </div>
                      <Cr80CardRenderer
                        card={selectedCard}
                        qrValue={qrString}
                        side="front"
                        ribbon={ribbonType}
                        clinicName={clinicName}
                        footerText={footerText}
                        sizing="fluid"
                        className="shadow-lg"
                      />
                    </div>
                  )}

                  {(printSides === 'both' || printSides === 'back') && (
                    <div className="w-full max-w-[390px] space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <span>{printSides === 'both' ? 'Page 2' : 'Page 1'} &middot; Back Side (Reverse)</span>
                        <span className="font-mono">85.6 &times; 53.98 mm</span>
                      </div>
                      <Cr80CardRenderer
                        card={selectedCard}
                        qrValue={qrString}
                        side="back"
                        ribbon={ribbonType}
                        clinicName={clinicName}
                        footerText={footerText}
                        sizing="fluid"
                        className="shadow-lg"
                      />
                    </div>
                  )}
                </div>

                <p className="mt-3 text-[10.5px] text-slate-500 text-center">
                  Scaled proportionally to exact ISO CR-80 aspect ratio (1.586:1). Enable <strong>Background graphics</strong> &amp; set <strong>Margins: None</strong> in the browser print dialog.
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50"
                >
                  <span>⬇</span>
                  <span>
                    {exporting === 'pdf'
                      ? 'Building Exact PDF...'
                      : printPreset === 'a4'
                        ? 'Download A4 Trim PDF'
                        : 'Download Print PDF (85.6×53.98 mm)'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => void handleDownloadPngs()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 disabled:opacity-50"
                >
                  <span>🖼</span>
                  <span>{exporting === 'png' ? 'Exporting PNGs...' : 'Download 600 DPI PNG'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  className="rounded-lg bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleTriggerPrint().then(() => setShowPrintModal(false));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-5 py-2 text-xs font-bold text-white shadow-xs"
                >
                  <span>🖨️</span>
                  <span>{printPreset === 'a4' ? 'Print A4 Sheet' : 'Send to Zebra Card Printer'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. RFID Tap Simulator Modal */}
      {showTapModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">📶</span>
                <h3 className="text-sm font-bold text-slate-900">NFC / RFID Reader Simulator</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowTapModal(false);
                  setTapFeedback(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select Access Station Door</label>
                <select
                  value={simDoor}
                  onChange={(e) => setSimDoor(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-medium"
                >
                  {AVAILABLE_ZONES.map((z) => (
                    <option key={z.id} value={z.name}>
                      {z.icon} {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Select Card to Tap</label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-1">
                  {cards.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleExecuteTap(c, simDoor)}
                      className="w-full flex items-center justify-between rounded p-2 text-left text-xs hover:bg-indigo-50 transition border border-transparent hover:border-indigo-200"
                    >
                      <div>
                        <span className="font-bold text-slate-800">{c.holderName}</span>
                        <span className="block text-[10px] text-slate-500 font-mono">{c.cardUid}</span>
                      </div>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">
                        Tap →
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {tapFeedback && (
                <div
                  className={`rounded-xl p-3 text-xs border ${
                    tapFeedback.success
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  <p className="font-bold">{tapFeedback.success ? '✓ ACCESS GRANTED' : '⚠️ ACCESS DENIED'}</p>
                  <p className="mt-0.5 text-[11px]">{tapFeedback.text}</p>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowTapModal(false);
                  setTapFeedback(null);
                }}
                className="rounded-lg bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Close Simulator
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Issue New Smart Card Modal */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in">
          <form
            onSubmit={handleIssueCardSubmit}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">💳</span>
                <h3 className="text-sm font-bold text-slate-900">Issue New Electronic Smart Card</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cardholder Category</label>
                  <select
                    value={newHolderType}
                    onChange={(e) => setNewHolderType(e.target.value as SmartCardRecord['holderType'])}
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  >
                    <option value="Patient Couple">Patient Couple</option>
                    <option value="Embryologist">Embryologist</option>
                    <option value="Doctor">Doctor / Clinician</option>
                    <option value="Lab Technician">Lab Technician</option>
                    <option value="Donor">Oocyte / Sperm Donor</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ID Number (UHID / Emp ID)</label>
                  <input
                    type="text"
                    value={newIdNumber}
                    onChange={(e) => setNewIdNumber(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 p-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cardholder Name (English)</label>
                  <input
                    type="text"
                    value={newHolderName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewHolderName(val);
                      setNewHolderNameHindi(transliterateToHindi(val));
                    }}
                    placeholder="e.g. Farah Mohammed Khan"
                    required
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cardholder Name (Hindi / हिंदी)</label>
                  <input
                    type="text"
                    value={newHolderNameHindi}
                    onChange={(e) => setNewHolderNameHindi(e.target.value)}
                    placeholder="e.g. फ़राह मोहम्मद खान"
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {newHolderType === 'Patient Couple' && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Husband Name (English)</label>
                      <input
                        type="text"
                        value={newPartnerName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewPartnerName(val);
                          setNewPartnerNameHindi(transliterateToHindi(val));
                        }}
                        placeholder="e.g. Mohammed Shaikh"
                        className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Husband Name (Hindi)</label>
                      <input
                        type="text"
                        value={newPartnerNameHindi}
                        onChange={(e) => setNewPartnerNameHindi(e.target.value)}
                        placeholder="e.g. मोहम्मद शेख"
                        className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">DOB</label>
                  <input
                    type="text"
                    value={newDob}
                    onChange={(e) => setNewDob(e.target.value)}
                    placeholder="DD/MM/YYYY"
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Patient Contact No.</label>
                  <input
                    type="text"
                    value={newContactNo}
                    onChange={(e) => setNewContactNo(e.target.value)}
                    placeholder="+91 98204 51120"
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Patient Address (Back Side)</label>
                  <input
                    type="text"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Residential address"
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Patient Photo (Optional)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) {
                      setNewPhotoUrl('');
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') setNewPhotoUrl(reader.result);
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="w-full rounded-lg border border-slate-300 p-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Tap Blank White RFID Card (Optional Now)
                  </label>
                  <input
                    type="text"
                    value={newCardUid}
                    onChange={(e) => setNewCardUid(e.target.value)}
                    placeholder="Tap USB RFID reader or leave blank to tap before print"
                    className="w-full rounded-lg border border-slate-300 p-2 font-mono text-indigo-700 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Validity Period</label>
                  <select
                    value={newValidityMonths}
                    onChange={(e) => setNewValidityMonths(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 font-medium"
                  >
                    <option value="1">1 Month (Donor / Short-term)</option>
                    <option value="6">6 Months (Cycle Duration)</option>
                    <option value="12">12 Months (Standard Staff)</option>
                    <option value="24">24 Months</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Clearance Access Zones</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 border border-slate-200 rounded-lg p-2.5 max-h-36 overflow-y-auto">
                  {AVAILABLE_ZONES.map((z) => {
                    const checked = newSelectedZones.includes(z.name);
                    return (
                      <label key={z.id} className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewSelectedZones((prev) => [...prev, z.name]);
                            } else {
                              setNewSelectedZones((prev) => prev.filter((item) => item !== z.name));
                            }
                          }}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-[11px] font-medium text-slate-700 truncate">{z.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="rounded-lg bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-5 py-2 text-xs font-bold text-white shadow-xs"
              >
                Issue & Encode Card
              </button>
            </div>
          </form>
        </div>
      )}

    </div>

      {/* CR80 Print Output Container (supports direct Zebra CR-80 duplex AND A4 2-up trim sheet) */}
      <div id="cr80-print-container" className="hidden print:block">
        <style dangerouslySetInnerHTML={{
          __html: `
            @page fertitrace-card {
              size: 85.6mm 53.98mm;
              margin: 0;
            }
            @page fertitrace-card-a4 {
              size: A4 portrait;
              margin: 15mm;
            }
            @media print {
              * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                background: #ffffff !important;
              }
              body * { visibility: hidden !important; }
              #cr80-print-container, #cr80-print-container * { visibility: visible !important; }
              #cr80-print-container {
                page: ${printPreset === 'a4' ? 'fertitrace-card-a4' : 'fertitrace-card'};
                position: fixed !important;
                left: 0 !important;
                top: 0 !important;
                width: ${printPreset === 'a4' ? '100%' : '85.6mm'} !important;
                margin: 0 !important;
                padding: ${printPreset === 'a4' ? '10mm' : '0'} !important;
                background: #ffffff !important;
                display: ${printPreset === 'a4' ? 'flex' : 'block'} !important;
                flex-direction: column !important;
                align-items: center !important;
                gap: ${printPreset === 'a4' ? '12mm' : '0'} !important;
              }
              .cr80-page {
                width: 85.6mm !important;
                height: 53.98mm !important;
                margin: 0 !important;
                overflow: hidden !important;
                page-break-after: ${printPreset === 'a4' ? 'auto' : 'always'} !important;
                break-after: ${printPreset === 'a4' ? 'auto' : 'page'} !important;
                box-sizing: border-box !important;
                border-radius: ${printPreset === 'a4' ? '3.18mm' : '0'} !important;
              }
              .cr80-page:last-child {
                page-break-after: auto !important;
                break-after: auto !important;
              }
            }
          `
        }} />
        {(printSides === 'both' || printSides === 'front') && (
          <div className={`cr80-page ${printPreset === 'a4' ? 'border border-dashed border-slate-400 p-[2px]' : ''}`}>
            <Cr80CardRenderer
              card={selectedCard}
              qrValue={qrString}
              side="front"
              ribbon={ribbonType}
              clinicName={clinicName}
              footerText={footerText}
              sizing="physical"
              className="rounded-none border-0 shadow-none"
            />
          </div>
        )}
        {(printSides === 'both' || printSides === 'back') && (
          <div className={`cr80-page ${printPreset === 'a4' ? 'border border-dashed border-slate-400 p-[2px]' : ''}`}>
            <Cr80CardRenderer
              card={selectedCard}
              qrValue={qrString}
              side="back"
              ribbon={ribbonType}
              clinicName={clinicName}
              footerText={footerText}
              sizing="physical"
              className="rounded-none border-0 shadow-none"
            />
          </div>
        )}
      </div>
    </>
  );
}
