/**
 * Typed cycle, monitoring, retrieval, ART lab, transfer, freezing, and thaw data
 * loaded from SQL Server for populating cycle-related Miscellaneous consent forms.
 * Mirrors smart App_Code/ConsentCycleData.cs.
 */

export interface MonitoringDayEntry {
  day: number;
  date: string;
  fsh: string;
  hmg: string;
  antagonist: string;
  clo: string;
  estrogen: string;
  progesterone: string;
  gnRha: string;
  e2: string;
  lh: string;
  hormoneFsh: string;
  prolactin: string;
  p4: string;
  hcg: string;
  ultrasoundRL: string;
  endometrium: string;
}

export interface MonitoringChartData {
  cycleId: string;
  category: string;
  chartDate: string;
  height: string;
  weight: string;
  bmi: string;
  allergies: string;
  medSurg: string;
  attemptsClinic: string;
  attemptsElsewhere: string;
  g: string;
  p: string;
  ab: string;
  ect: string;
  duration: string;
  lmp: string;
  diagnosis: string;

  semenAppearance: string;
  semenVolume: string;
  semenViscosity: string;
  semenPh: string;
  semenLiqTime: string;
  semenFructose: string;
  semenTotalCount: string;
  semenTm: string;
  semenPm: string;
  semenLinearity: string;
  semenVelocity: string;
  semenWbc: string;
  semenRbc: string;

  brandFsh: string;
  brandHmg: string;
  brandGnrh: string;
  brandAntagonist: string;
  brandHcg: string;

  days: MonitoringDayEntry[];
}

export interface FollicleVisitEntry {
  date: string;
  dayOfStim: string;
  rightOvary: string;
  leftOvary: string;
  totalFollicles: string;
  endo: string;
}

export interface FollicleMonitoringData {
  cycleId: string;
  category: string;
  visits: FollicleVisitEntry[];
}

export interface ArtLabEmbryoRow {
  source: string;
  col1: string; // D3 Cellar OR D5 Expansion
  col2: string; // D3 Grade  OR D5 ICM Grade
  col3: string; // D3 Fate   OR D5 TE Grade
  col4: string; // D3 Location OR D5 Fate
  col5: string; // D3 Remarks  OR D5 Location
  col6: string; // (D5 Remarks)
}

export interface ArtLabReportData {
  cycleId: string;
  category: string;
  retrievalDate: string;
  retrievedBy: string;
  screenedBy: string;
  oocytesRetrievedSelf: string;
  totalOocytesAllotted: string;
  procedureDone: string;

  // IVF stage counts: MII, MI, GV, DEG
  ivfMiiTotal: string;
  ivfMiiDeg: string;
  ivfMii0Pb: string;
  ivfMii0Pn: string;
  ivfMii1Pn: string;
  ivfMii2Pn: string;
  ivfMii3Pn: string;
  ivfMiiCleaved: string;

  ivfMiTotal: string;
  ivfMiDeg: string;
  ivfMi0Pb: string;
  ivfMi0Pn: string;
  ivfMi1Pn: string;
  ivfMi2Pn: string;
  ivfMi3Pn: string;
  ivfMiCleaved: string;

  ivfGvTotal: string;
  ivfGvDeg: string;
  ivfGv0Pb: string;
  ivfGv0Pn: string;
  ivfGv1Pn: string;
  ivfGv2Pn: string;
  ivfGv3Pn: string;
  ivfGvCleaved: string;
  ivfDegCount: string;

  // ICSI stage counts
  icsiMiiTotal: string;
  icsiMiiDeg: string;
  icsiMii0Pb: string;
  icsiMii0Pn: string;
  icsiMii1Pn: string;
  icsiMii2Pn: string;
  icsiMii3Pn: string;
  icsiMiiCleaved: string;

  icsiMiTotal: string;
  icsiMiDeg: string;
  icsiMi0Pb: string;
  icsiMi0Pn: string;
  icsiMi1Pn: string;
  icsiMi2Pn: string;
  icsiMi3Pn: string;
  icsiMiCleaved: string;

  icsiGvTotal: string;
  icsiGvDeg: string;
  icsiGv0Pb: string;
  icsiGv0Pn: string;
  icsiGv1Pn: string;
  icsiGv2Pn: string;
  icsiGv3Pn: string;
  icsiGvCleaved: string;
  icsiDegCount: string;

  ivfEmbryos: string;
  icsiEmbryos: string;
  totalEmbryos: string;
  mediaBrand: string;
  mediaSeries: string;
  incubatorUsed: string;
  gas: string;

  d3Date: string;
  d5Date: string;
  d3Rows: ArtLabEmbryoRow[];
  d5Rows: ArtLabEmbryoRow[];

  d3Transferred: string;
  d3Freeze: string;
  d3Stuck: string;
  d3KeptForBlast: string;
  d3Discard: string;
  d3Donated: string;
  d3DonatedResearch: string;

  d5Transferred: string;
  d5Freeze: string;
  d5Stuck: string;
  d5Discard: string;
  d5Donated: string;

  semenFreezeId: string;
  semenVol: string;
  semenCount: string;
  semenTm: string;
  semenPm: string;
  semenThawDate: string;
  semenCycleId: string;
}

export interface EtNoteData {
  cycleId: string;
  category: string;
  transferDate: string;
  surgeon: string;
  embryologist: string;
  anaesthesia: string;
  complications: string;
  bimanual: string;
  uterusPosition: string;
  tenaculum: string;
  mockTransfer: string;
  dilator: string;
  ultrasound: string;
  catheter: string;
  difficulty: string;
  depthCms: string;
  bloodOnCatheter: string;
  embryoRemaining: string;
  transferredCount: string;
  frozenCount: string;
  comments: string;
  d3Rows: ArtLabEmbryoRow[];
  d5Rows: ArtLabEmbryoRow[];
}

export interface OocyteFreezeRow {
  location: string;
  cellStage: string;
  cellGrade: string;
  remarks: string;
}

export interface OocyteFreezingData {
  cycleId: string;
  category: string;
  freezeDate: string;
  media: string;
  protocol: string;
  doneBy: string;
  totalMii: number;
  totalMi: number;
  totalGv: number;
  rows: OocyteFreezeRow[];
}

export interface ThawDetailRow {
  location: string;
  freezingStageGrade: string;
  postThaw: string;
  fate: string;
  patientId: string;
  cycleId: string;
}

export interface OocyteAllotmentRow {
  label: string;
  total: number;
  mii: number;
  mi: number;
  gv: number;
  patientId: string;
  cycleId: string;
}

export interface OocyteThawData {
  sourceCycleId: string;
  thawCycleId: string;
  category: string;
  freezeDate: string;
  thawDate: string;
  media: string;
  protocol: string;
  doneBy: string;
  totalThawed: number;
  survived: number;
  notSurvived: number;
  donated: number;
  usedForSelf: number;
  remaining: number;
  rows: ThawDetailRow[];
  allotments: OocyteAllotmentRow[];
}

export interface EmbryoThawData {
  sourceCycleId: string;
  thawCycleId: string;
  category: string;
  freezeDate: string;
  thawDate: string;
  media: string;
  protocol: string;
  doneBy: string;
  totalThawed: number;
  survived: number;
  notSurvived: number;
  donated: number;
  transferred: number;
  remaining: number;
  rows: ThawDetailRow[];
}

export interface ScheduleSheetData {
  lmpDate: string;
  proc: string;
  stimuStartDate: string;
  stimuStopDate: string;
  hcgDateTime: string;
  opDate: string;
  etDate: string;
  bhcgDate: string;
}

export interface ConsentCycleData {
  monitoringChart: MonitoringChartData | null;
  follicleMonitoring: FollicleMonitoringData | null;
  artLabReport: ArtLabReportData | null;
  etNote: EtNoteData | null;
  oocyteFreezing: OocyteFreezingData | null;
  oocyteThaw1: OocyteThawData | null;
  oocyteThaw2: OocyteThawData | null;
  embryoThaw1: EmbryoThawData | null;
  embryoThaw2: EmbryoThawData | null;
  scheduleSheet: ScheduleSheetData | null;
  blastomereEmbryosCount: string;
}
