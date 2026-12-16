export interface NavMenuItem {
  label: string;
  route: string;
  icon?: string;
}

export interface NavMenuGroup {
  label: string;
  items: NavMenuItem[];
}

export interface TopNavMenu {
  label: string;
  route?: string;
  icon?: string;
  items?: NavMenuItem[];
  groups?: NavMenuGroup[];
  columns?: MasterMenuItem[][];
}

export interface SideNavSection {
  title: string;
  icon?: string;
  standalone?: boolean;
  flat?: boolean;
  items: NavMenuItem[];
}

export type MasterType =
  | 'common'
  | 'patient'
  | 'doctor'
  | 'satellite'
  | 'user'
  | 'donor-lab'
  | 'outcome-drug'
  | 'appointments'
  | 'patient-selection'
  | 'qr-code';

export interface MasterMenuItem {
  label: string;
  type: MasterType;
  catId?: number;
  column: 1 | 2 | 3 | 4;
  route: string;
  isFertiTrace?: boolean;
  isQrCode?: boolean;
  qrRole?: string;
}

function routeFor(item: Omit<MasterMenuItem, 'route'>): string {
  switch (item.type) {
    case 'common':
      return `/masters/common/${item.catId}`;
    case 'patient':
      return '/masters/patient';
    case 'doctor':
      return '/masters/doctor';
    case 'satellite':
      return '/masters/satellite';
    case 'user':
      return '/masters/user';
    case 'donor-lab':
      return '/masters/donor-lab';
    case 'outcome-drug':
      return '/masters/outcome-drug';
    case 'appointments':
      return '/masters/appointments';
    case 'patient-selection':
      return '/dashboard?selectPatient=1';
    case 'qr-code':
      return '/masters/qr-code';
    default:
      return '/masters';
  }
}

const RAW_REGISTRY: Omit<MasterMenuItem, 'route'>[] = [
  // Column 1
  { label: 'QR Code Master', type: 'qr-code', column: 1, isFertiTrace: true },
  { label: 'Allergies Master', type: 'common', catId: 12, column: 1, isFertiTrace: true },
  { label: 'Catheter Master', type: 'common', catId: 9, column: 1, isFertiTrace: true },
  { label: 'Contamination', type: 'common', catId: 27, column: 1, isFertiTrace: true },
  { label: 'Donor Lab', type: 'donor-lab', column: 1, isFertiTrace: true },
  { label: 'FSH Drug Master', type: 'common', catId: 14, column: 1, isFertiTrace: true },
  { label: 'Indication Master', type: 'common', catId: 23, column: 1, isFertiTrace: true },
  { label: 'Media Brand', type: 'common', catId: 28, column: 1, isFertiTrace: true },
  { label: 'Out Come Drug Master', type: 'outcome-drug', column: 1, isFertiTrace: false },
  { label: 'Referring Doctor', type: 'common', catId: 21, column: 1, isFertiTrace: true },
  { label: 'Termination Master', type: 'common', catId: 11, column: 1, isFertiTrace: false },

  // Column 2
  { label: 'Antagonist Master', type: 'common', catId: 18, column: 2, isFertiTrace: true },
  { label: 'Clomiphene Citrate', type: 'common', catId: 17, column: 2, isFertiTrace: true },
  { label: 'Diagnosis Master', type: 'common', catId: 20, column: 2, isFertiTrace: true },
  { label: 'Findings', type: 'common', catId: 26, column: 2, isFertiTrace: false },
  { label: 'Gas', type: 'common', catId: 31, column: 2, isFertiTrace: true },
  { label: 'IUI Media Master', type: 'common', catId: 34, column: 2, isFertiTrace: true },
  { label: 'Centrifugation Protocol', type: 'common', catId: 35, column: 2, isFertiTrace: true },
  { label: 'Lab Oper. Master', type: 'common', catId: 2, column: 2, isFertiTrace: true },
  { label: 'Media Series', type: 'common', catId: 29, column: 2, isFertiTrace: true },
  { label: 'Patient Management', type: 'patient', column: 2, isFertiTrace: true },
  { label: 'Satellite Master', type: 'satellite', column: 2, isFertiTrace: true },
  { label: 'User Master', type: 'user', column: 2, isFertiTrace: true },

  // Column 3
  { label: 'Appearance Master', type: 'common', catId: 4, column: 3, isFertiTrace: true },
  { label: 'Collection Problem', type: 'common', catId: 24, column: 3, isFertiTrace: true },
  { label: 'Doctor Master', type: 'doctor', column: 3, isFertiTrace: true },
  { label: 'Personnel Master', type: 'common', catId: 16, column: 3, isFertiTrace: false },
  { label: 'HMG Drug Master', type: 'common', catId: 15, column: 3, isFertiTrace: true },
  { label: 'Linearity', type: 'common', catId: 25, column: 3, isFertiTrace: true },
  { label: 'Method Master', type: 'common', catId: 3, column: 3, isFertiTrace: true },
  { label: 'Patient Selection', type: 'patient-selection', column: 3, isFertiTrace: true },
  { label: 'Sperm Id Master', type: 'common', catId: 22, column: 3, isFertiTrace: true },
  { label: 'Viscosity Master', type: 'common', catId: 6, column: 3, isFertiTrace: true },

  // Column 4
  { label: 'Appointment Scheduler', type: 'appointments', column: 4, isFertiTrace: true },
  { label: 'Colour Master', type: 'common', catId: 5, column: 4, isFertiTrace: true },
  { label: 'Done By Master', type: 'common', catId: 10, column: 4, isFertiTrace: false },
  { label: 'Fructose Master', type: 'common', catId: 8, column: 4, isFertiTrace: true },
  { label: 'Incubator Used', type: 'common', catId: 30, column: 4, isFertiTrace: true },
  { label: 'Liquefaction Master', type: 'common', catId: 7, column: 4, isFertiTrace: true },
  { label: 'Other Drug Master', type: 'common', catId: 19, column: 4, isFertiTrace: true },
  { label: 'Other Drug Master 2', type: 'common', catId: 32, column: 4, isFertiTrace: false },
  { label: 'Ovulation Induction', type: 'common', catId: 13, column: 4, isFertiTrace: true },
];

export interface QRTableDef {
  key: string;
  variableNo: number;
  name: string;
  badge: string;
  desc: string;
  route: string;
}

export const QR_CODE_13_TABLES: QRTableDef[] = [
  { key: 'system-code', variableNo: 1, name: 'System Code', badge: 'Core Identity', desc: 'FT, SMART, RFID system identity tag', route: '/masters/qr-code?table=system-code' },
  { key: 'qr-version', variableNo: 2, name: 'QR Version Code', badge: 'Format Structure', desc: 'V1 pipe-delimited, V2 compact schema', route: '/masters/qr-code?table=qr-version' },
  { key: 'clinic-id', variableNo: 3, name: 'Clinic ID', badge: 'Multi-Site / Branch', desc: 'Main hospital & satellite clinic identifiers', route: '/masters/qr-code?table=clinic-id' },
  { key: 'smart-id', variableNo: 4, name: 'SMART ID / FertiTrace ID', badge: 'Patient Identifier', desc: 'Pseudonymized barcode identifier schema', route: '/masters/qr-code?table=smart-id' },
  { key: 'cycle-id', variableNo: 5, name: 'Cycle ID', badge: 'Treatment Registry', desc: 'Active treatment cycle protocol identifiers', route: '/masters/qr-code?table=cycle-id' },
  { key: 'specimen-id', variableNo: 6, name: 'Specimen ID', badge: 'Cell Traceability', desc: 'Oocyte dishes, embryos & semen straw IDs', route: '/masters/qr-code?table=specimen-id' },
  { key: 'specimen-type', variableNo: 7, name: 'Specimen Type', badge: 'Biological Material', desc: 'EMBRYO, SEMEN, OOCYTES', route: '/masters/qr-code?table=specimen-type' },
  { key: 'process-datetime', variableNo: 8, name: 'Start Process Date / Time', badge: 'Timestamp Format', desc: 'Machine timestamp (DD MM YY HH mm)', route: '/masters/qr-code?table=process-datetime' },
  { key: 'consumable-type', variableNo: 9, name: 'Consumable Type', badge: 'Labware Catalog', desc: '13 Labware types (Dishes, Tubes, Straws, Vials)', route: '/masters/qr-code?table=consumable-type' },
  { key: 'procedure', variableNo: 10, name: 'Procedure', badge: 'Clinical Procedures', desc: '17 ART procedures (IVF, ICSI, Cryo, Thaw...)', route: '/masters/qr-code?table=procedure' },
  { key: 'consumable-unit', variableNo: 11, name: 'Consumable / Unit No.', badge: 'Unit Counters', desc: 'Unit numbering (01, 02, 03...) in cohort sequence', route: '/masters/qr-code?table=consumable-unit' },
  { key: 'label-size', variableNo: 12, name: 'Labels Size', badge: 'Thermal Roll Specs', desc: 'Roll sizes A to F for lab containers & tags', route: '/masters/qr-code?table=label-size' },
  { key: 'signature-checksum', variableNo: 13, name: 'Signature / Checksum', badge: 'Tamper Verification', desc: 'Cryptographic hash & supervisor electronic signature', route: '/masters/qr-code?table=signature-checksum' },
];

export const MASTER_REGISTRY: MasterMenuItem[] = RAW_REGISTRY.map((item) => ({
  ...item,
  route: routeFor(item),
}));

export const FERTITRACE_IN_USE_COUNT = MASTER_REGISTRY.filter((item) => item.isFertiTrace).length;
export const STANDARD_MASTER_COUNT = MASTER_REGISTRY.filter((item) => !item.isFertiTrace).length;
export const QR_CODE_MASTER_COUNT = QR_CODE_13_TABLES.length;

export function getMasterColumns(): MasterMenuItem[][] {
  return [1, 2, 3, 4].map((col) => MASTER_REGISTRY.filter((item) => item.column === col));
}

export function getQrCodeMasters(): MasterMenuItem[] {
  return MASTER_REGISTRY.filter((item) => item.isQrCode);
}

export function getCommonMasterLabel(catId: number): string {
  return MASTER_REGISTRY.find((item) => item.type === 'common' && item.catId === catId)?.label ?? 'Common Master';
}

export const REPORT_MENU_GROUPS: NavMenuGroup[] = [
  {
    label: 'Summary',
    items: [
      { label: 'ART Cycle', route: '/reports/art-cycle' },
    ],
  },
  {
    label: 'Passbook',
    items: [
      { label: 'Frozen Semen Self', route: '/reports/passbook/semen-self' },
      { label: 'Frozen Semen Donor', route: '/reports/passbook/semen-donor' },
      { label: 'Frozen Oocytes', route: '/reports/passbook/oocytes' },
      { label: 'Embryos – Self', route: '/reports/passbook/embryos-self' },
      { label: 'Embryos Recipient / Donation', route: '/reports/passbook/embryos-recipient' },
      { label: 'Oocytes Passbook', route: '/reports/passbook/oocytes-passbook' },
    ],
  },
  {
    label: 'Andrology',
    items: [
      { label: 'IUI', route: '/reports/andrology/iui' },
      { label: 'Semen Self Freeze', route: '/reports/andrology/semen-self-freeze' },
      { label: 'Semen Self – Valid Till', route: '/reports/andrology/semen-valid-till' },
    ],
  },
  {
    label: 'Statistics & Pictures',
    items: [
      { label: 'Fresh Cycles', route: '/reports/statistics/fresh-cycles' },
      { label: 'Frozen Cycles', route: '/reports/statistics/frozen-cycles' },
      { label: 'Clinical Ratios', route: '/reports/statistics/ratios' },
      { label: 'Pictures', route: '/reports/pictures' },
      { label: 'Manage Pictures (Media)', route: '/media' },
    ],
  },
];

/** Top navigation: Dashboard, Master, Barcode Label, Cryo, Reports (all SMART report modules). */
export const TOP_NAV_MENUS: TopNavMenu[] = [
  { label: 'Dashboard', route: '/dashboard', icon: 'dashboard' },
  { label: 'Master', icon: 'masters', columns: getMasterColumns() },
  { label: 'Barcode Label', route: '/label-printing', icon: 'label' },
  { label: 'Scan', route: '/scan-validate', icon: 'witness' },
  {
    label: 'Cryo',
    icon: 'cryo',
    items: [
      { label: 'Semen Self', route: '/sperm?mode=semen-self' },
      { label: 'Semen Donor', route: '/sperm?mode=semen-donor' },
      { label: 'Oocytes Cryopreservation', route: '/oocyte-embryo?tab=cryopreservation&type=oocyte' },
      { label: 'Embryos Cryopreservation', route: '/oocyte-embryo?tab=cryopreservation&type=embryo' },
    ],
  },
  {
    label: 'Reports',
    route: '/reports',
    icon: 'reports',
    groups: REPORT_MENU_GROUPS,
  },
];

export const SIDE_NAV_SECTIONS: SideNavSection[] = [
  {
    title: 'MAIN MENU',
    standalone: false,
    items: [
      { label: 'Dashboard', route: '/dashboard', icon: 'dashboard' },
      { label: 'Patient Management', route: '/masters/patient', icon: 'patient' },
      { label: 'Cycle Creation', route: '/cycle/creation', icon: 'cycle' },
      { label: 'Cycle Retrieval Screen', route: '/cycle/entry', icon: 'cycle' },
      { label: 'IUI Module', route: '/iui', icon: 'cycle' },
      { label: 'Sperm Management', route: '/sperm', icon: 'sperm' },
      { label: 'Oocyte & Embryo', route: '/oocyte-embryo', icon: 'oocyte' },
      { label: 'ET Module', route: '/et', icon: 'et' },
      { label: 'BT Module', route: '/bt', icon: 'bt' },
      { label: 'Consent Form', route: '/consent', icon: 'consent' },
      { label: 'Report', route: '/reports', icon: 'reports' },
      { label: 'Communication', route: '/communication', icon: 'communication' },
      { label: 'Internal Alarms', route: '/communication?tab=alarms', icon: 'communication' },
      { label: 'Media', route: '/media', icon: 'media' },
      { label: 'Witness System', route: '/witness', icon: 'witness' },
      { label: 'Lab Inventory', route: '/inventory', icon: 'inventory' },
      { label: 'Audit Trails', route: '/audit', icon: 'audit' },
      { label: 'Master', route: '/masters', icon: 'settings' },
      { label: 'Users & Roles', route: '/masters/user', icon: 'users' },
      { label: 'Smart Card / Access', route: '/smartcard', icon: 'smartcard' },
      { label: 'Label Printing', route: '/label-printing', icon: 'label' },
      { label: 'Scan & Validate', route: '/scan-validate', icon: 'witness' },
      { label: 'Help & Support', route: '/help', icon: 'help' },
      { label: 'Logout', route: '/login', icon: 'logout' },
    ],
  },
];

export interface LeftMenuSubItem {
  nodeId: number;
  nodeName: string;
  label: string;
  route: string;
  icon?: string;
  orderIndex: number;
  isActive: boolean;
}

export interface LeftMenuItem {
  nodeId: number;
  nodeName: string;
  label: string;
  route: string;
  icon?: string;
  orderIndex: number;
  isActive: boolean;
  badgeText?: string;
  subModules?: LeftMenuSubItem[];
}

export interface TopMenuItem {
  topMenuId: number;
  nodeName: string;
  label: string;
  route: string;
  icon?: string;
  orderIndex: number;
  isActive: boolean;
  requiresBarcode: boolean;
}

export const DEFAULT_LEFT_MENUS: LeftMenuItem[] = [
  { nodeId: 1, nodeName: 'dashboard', label: 'Dashboard', route: '/dashboard', icon: 'dashboard', orderIndex: 1, isActive: true },
  {
    nodeId: 2,
    nodeName: 'patient_management',
    label: 'Patient Management',
    route: '/masters/patient',
    icon: 'patient',
    orderIndex: 2,
    isActive: true,
  },
  {
    nodeId: 19,
    nodeName: 'cycle_creation',
    label: 'Cycle Creation',
    route: '/cycle/creation',
    icon: 'cycle',
    orderIndex: 3,
    isActive: true,
  },
  {
    nodeId: 3,
    nodeName: 'cycle_management',
    label: 'Cycle Retrieval Screen',
    route: '/cycle/entry',
    icon: 'cycle',
    orderIndex: 4,
    isActive: true,
  },
  {
    nodeId: 34,
    nodeName: 'iui_module',
    label: 'IUI Module',
    route: '/iui',
    icon: 'cycle',
    orderIndex: 4,
    isActive: true,
  },
  {
    nodeId: 4,
    nodeName: 'sperm_management',
    label: 'Sperm Management',
    route: '/sperm',
    icon: 'sperm',
    orderIndex: 5,
    isActive: true,
  },
  {
    nodeId: 5,
    nodeName: 'oocyte_management',
    label: 'Oocyte & Embryo',
    route: '/oocyte-embryo',
    icon: 'oocyte',
    orderIndex: 7,
    isActive: true,
  },
  {
    nodeId: 35,
    nodeName: 'et_module',
    label: 'ET Module',
    route: '/et',
    icon: 'et',
    orderIndex: 8,
    isActive: true,
  },
  {
    nodeId: 36,
    nodeName: 'bt_module',
    label: 'BT Module',
    route: '/bt',
    icon: 'bt',
    orderIndex: 9,
    isActive: true,
  },
  { nodeId: 20, nodeName: 'consent_forms', label: 'Consent Form', route: '/consent', icon: 'consent', orderIndex: 10, isActive: true },
  { nodeId: 10, nodeName: 'reports_analytics', label: 'Report', route: '/reports', icon: 'reports', orderIndex: 11, isActive: true },
  {
    nodeId: 11,
    nodeName: 'communication',
    label: 'Communication',
    route: '/communication',
    icon: 'communication',
    orderIndex: 12,
    isActive: true,
    subModules: [
      { nodeId: 111, nodeName: 'patient_messages', label: 'Patient Messages', route: '/communication', icon: 'communication', orderIndex: 1, isActive: true },
      { nodeId: 112, nodeName: 'internal_alarms', label: 'Internal Alarms', route: '/communication?tab=alarms', icon: 'communication', orderIndex: 2, isActive: true },
    ],
  },
  {
    nodeId: 33,
    nodeName: 'media',
    label: 'Media',
    route: '/media',
    icon: 'media',
    orderIndex: 13,
    isActive: true,
  },
  { nodeId: 8, nodeName: 'witness_system', label: 'Witness System', route: '/witness', icon: 'witness', orderIndex: 14, isActive: true },
  { nodeId: 9, nodeName: 'lab_inventory', label: 'Lab Inventory', route: '/inventory', icon: 'inventory', orderIndex: 15, isActive: true },
  { nodeId: 12, nodeName: 'audit_trails', label: 'Audit Trails', route: '/audit', icon: 'audit', orderIndex: 12, isActive: true },
  { nodeId: 13, nodeName: 'settings', label: 'Master', route: '/masters', icon: 'settings', orderIndex: 13, isActive: true },
  { nodeId: 14, nodeName: 'users_roles', label: 'Users & Roles', route: '/masters/user', icon: 'users', orderIndex: 14, isActive: true },
  { nodeId: 15, nodeName: 'smart_card_access', label: 'Smart Card / Access', route: '/smartcard', icon: 'smartcard', orderIndex: 15, isActive: true },
  { nodeId: 16, nodeName: 'label_printing', label: 'Label Printing', route: '/label-printing', icon: 'label', orderIndex: 16, isActive: true },
  { nodeId: 19, nodeName: 'scan_validate', label: 'Scan & Validate', route: '/scan-validate', icon: 'witness', orderIndex: 16, isActive: true },
  { nodeId: 17, nodeName: 'help_support', label: 'Help & Support', route: '/help', icon: 'help', orderIndex: 17, isActive: true },
  { nodeId: 18, nodeName: 'logout', label: 'Logout', route: '/login', icon: 'logout', orderIndex: 18, isActive: true },
];

export const DEFAULT_TOP_MENUS: TopMenuItem[] = [
  { topMenuId: 1, nodeName: 'barcode_printing', label: 'Barcode Labels', route: '/label-printing', icon: 'label', orderIndex: 1, isActive: true, requiresBarcode: true },
  { topMenuId: 2, nodeName: 'electronic_witness', label: 'Witnessing (RFID/Barcode)', route: '/witness', icon: 'witness', orderIndex: 2, isActive: true, requiresBarcode: true },
  { topMenuId: 3, nodeName: 'sperm_barcode', label: 'Sperm Witnessing', route: '/sperm', icon: 'sperm', orderIndex: 3, isActive: true, requiresBarcode: true },
  { topMenuId: 4, nodeName: 'oocyte_embryo_barcode', label: 'Oocyte & Embryo Tracking', route: '/oocyte-embryo', icon: 'embryo', orderIndex: 4, isActive: true, requiresBarcode: true },
  { topMenuId: 5, nodeName: 'cycle_barcode', label: 'Clinical Cycles', route: '/cycle/creation', icon: 'cycle', orderIndex: 5, isActive: true, requiresBarcode: true },
  { topMenuId: 6, nodeName: 'dashboard', label: 'Dashboard', route: '/dashboard', icon: 'dashboard', orderIndex: 6, isActive: false, requiresBarcode: false },
  { topMenuId: 7, nodeName: 'master_directory', label: 'Master Directory', route: '/masters', icon: 'masters', orderIndex: 7, isActive: false, requiresBarcode: false },
  { topMenuId: 8, nodeName: 'reports_summary', label: 'Report', route: '/reports', icon: 'reports', orderIndex: 8, isActive: false, requiresBarcode: false },
  { topMenuId: 9, nodeName: 'consent_forms', label: 'Consent Form', route: '/consent', icon: 'consent', orderIndex: 9, isActive: false, requiresBarcode: false },
];
