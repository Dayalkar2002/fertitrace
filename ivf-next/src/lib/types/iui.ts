export interface IuiLookupItem {
  id: number;
  name: string;
}

export interface IuiLookups {
  indication: IuiLookupItem[]; // CatID 23 (filtered for IUI)
  spermId: IuiLookupItem[]; // CatID 22 (filtered to Husband / Donor)
  collProb: IuiLookupItem[]; // CatID 24
  contamination: IuiLookupItem[]; // CatID 27
  labOperator: IuiLookupItem[]; // CatID 2
  method: IuiLookupItem[]; // CatID 3
  appearance: IuiLookupItem[]; // CatID 4
  colour: IuiLookupItem[]; // CatID 5
  viscosity: IuiLookupItem[]; // CatID 6
  liquefaction: IuiLookupItem[]; // CatID 7
  fructose: IuiLookupItem[]; // CatID 8
  linearity: IuiLookupItem[]; // CatID 25
  catheter: IuiLookupItem[]; // CatID 9
  doneBy: IuiLookupItem[]; // CatID 10
  finding: IuiLookupItem[]; // CatID 26
  termination: IuiLookupItem[]; // CatID 11
  iuiMedia: IuiLookupItem[]; // CatID 34
  centrifugation: IuiLookupItem[]; // CatID 35
}

export interface IuiUterusOvariesData {
  iuiUoId: number;
  // Uterus checkboxes
  uterusNotSeen: boolean; // IUIUNS
  uterusNormal: boolean; // IUIUN
  uterusEnlargedAvaf: boolean; // IUIUEA
  uterusRf: boolean; // IUIURf
  uterusRv: boolean; // IUIURv
  uterineMeasurement: string; // IUIUMeasurement
  echoHomogeneous: boolean; // IUIUEPHomo
  echoHeterogeneous: boolean; // IUIUEPHetro
  focalLesion: string; // IUIUFocalLesion
  endometrialEcho: string; // IUIUEchoEndo
  indicationId: number; // IUIIndication
  indicationName?: string;
  // Ovaries
  ovarySizeRt: number; // IUIOSizeRt
  ovarySizeLt: number; // IUIOSizeLt
  ovaryEchoPattern: string; // IUIOEchoPattern
  // Type Of Stimulation (0..5 radio)
  stimulationType: number; // -1 if none, 0: CC+HCG, 1: GnRha+HMG+HCG, 2: Natural Cycle, 3: CC+HMG+HCG, 4: Rfsh+HCG, 5: Natural Cycle+HCG
  lmp: string; // IUISLMP (YYYY-MM-DD)
  stimRemarks: string; // IUISIndication
  noOfDays: number; // NoOfDays
  medication: string; // Remarks
  // Findings
  findingIdiopathic: boolean; // IUIFIdeo
  findingEjaculatoryFailure: boolean; // IUIFEF
  findingCervicalMucus: boolean; // IUIFCMH
  findingEndometriosis: boolean; // IUIFEM
  findingOvulatoryDysfunction: boolean; // IUIFOD
  findingImmunological: boolean; // IUIFIL
  findingMaleSubfertility: boolean; // IUIFMS
  maleSubfertilityOpt: number; // IUIFMSOpt (0..5)
  associatedFindings: string; // IUIFAF
  findingsIndications: string; // IUIFIndication
}

export interface IuiFollicleReading {
  ltRd1: string;
  ltRd2: string;
  ltAvg: number;
  rtRd1: string;
  rtRd2: string;
  rtAvg: number;
}

export interface IuiFollicularStudyRow {
  iuifsId: number;
  date: string; // IUIFSDate (YYYY-MM-DD)
  day: number; // IUIFSDay
  endoThickness: number; // IUIFSEndoThickness
  cxMucus: string; // IUIFSCXMucus
  ltRd: string; // IUIFSLtRd ("14X12,16X15")
  rtRd: string; // IUIFSRtRd
  ltOvaryFollicle: number; // IUIFSLtOveryFollicle
  rtOvaryFollicle: number; // IUIFSRtOveryFollicle
  remark: string; // IUIFSRemark
  flag: string; // '1' saved, '0' new
}

export interface IuiFollicularMeta {
  terminated: boolean;
  termId: number;
  note: string;
}

export interface IuiAnalysisData {
  iuiaId: number;
  indicationId: number;
  indicationName: string;
  collProbId: number;
  collProbName: string;
  contaminationId: number;
  contaminationName: string;
  spermId: number;
  spermName: string;
  semenType: 'Fresh' | 'Frozen';
  freezingId: string; // IUIAFreezingId
  frozenDate: string; // YYYY-MM-DD or ''
  abstinence: number; // IUIAAbstinence
  labOptId: number;
  labOptName: string;
  mtdId: number;
  mtdName: string;
  date: string; // IUIADate (YYYY-MM-DD)
  validTillDate: string; // IUIVDate (YYYY-MM-DD)
  // Basic Details / Sample Characteristics
  appId: number;
  colId: number;
  viscoId: number;
  normomorphs1: number; // IUIANMPH1
  normomorphs2: number; // IUIANMPH2
  liqId: number;
  timeOfLiq: string; // IUIATimeOfLiq
  agglutination: string; // IUIAAgglut
  antibodies: string; // IUIAAntibodies
  frucId: number;
  linId: number; // IUIALin
  linName: string;
  velocity: number; // IUIAVelocity
  ph: number; // IUIApH
  // Before Processing / Pre freezing
  bVol: number; // IUIABVol
  bSperms: number; // IUIABSperms
  bMotility: number; // IUIABMotility
  bProgMotility: number; // IUIABProgMotility
  bGrade1: string;
  bGrade2: string;
  bGrade3: string;
  bGrade4: string;
  bWbc: number;
  bRbc: number;
  bECell: number;
  bRCell: number;
  bRecovery: string; // Trial Swim Up
  bHams: boolean;
  // After Processing / Post Thaw
  aVol: number; // IUIAAVol
  aSperms: number; // IUIAASperms
  aMotility: number; // IUIAAMotility
  aProgMotility: number; // IUIAAProgMotility
  aGrade1: string;
  aGrade2: string;
  aGrade3: string;
  aGrade4: string;
  aLinearityId: string; // IUIALinearity
  // SQA Survival
  s24Hr: number; // IUIAAS24Hr
  s48Hr: number; // IUIAAS12Hr (SMART stores 48hr in IUIAAS12Hr)
  // Type & Where to Use
  type: number; // IUIAType: 0=SQA, 1=HSA, 2=IUI
  whereToUse: string; // IUIAWTU ('IUI')
  // HSA/SQA Morphology & Impression & Images
  abnormalForms: string; // IUIAAbnormalForms
  abnormalHeads: string; // IUIAAbnormalHeads
  abnormalMidpieces: string; // IUIAAbnormalMidpieces
  abnormalTails: string; // IUIAAbnormalTails
  excessCytoplasm: string; // IUIAExcessCytoplasm
  tzi: string; // IUIATZI
  impression: string; // IUIAImpression
  microscopicImage: string; // IUIAMicroscopicImage
  microscopicImage24: string; // IUIAMicroscopicImage24
  microscopicImage48: string; // IUIAMicroscopicImage48
  // Section 7 Prep Details
  mediaUsed: string; // IUIAMediaUsed
  mediaLotNo: string; // IUIAMediaLotNo
  washes: string; // IUIAWashes
  centrifugation: string; // IUIACentrifugation
  finalSuitable: string; // IUIAFinalSuitable ('Yes' | 'No')
  finalDecidedBy: string; // IUIAFinalDecidedBy
  remarks: string; // IUIARemarks
}

export interface IuiProcedureDetailsData {
  iuipdId: number;
  bleeding: boolean; // IUIPDBleeding
  cathId: number; // CathID
  procedure: number; // IUIPDProcedure: 0=Easy, 1=Difficult
  finding: string; // IUIPDFinding (CommonMaster CatID 26 ID as string)
  doneId: number; // DoneID
  remark: string; // IUIPDRemark
}

export interface IuiOutcomeData {
  iuiOId: number;
  bhcgDate: string; // IUIODate (YYYY-MM-DD)
  value: number; // IUIOValue
  noOfSac: number; // IUIONoSac
  postIuiDay: number; // IUIOPostIUIDay
  outcome: number; // IUIOOutcome: 0=Pregnant, 1=Not Pregnant, 2=Not Known
  pregOpt: number; // IUIOPregOpt: 0=Aborted, 1=Ectopic, 2=On Going, 3=Delivered
  pregDelOpt: number; // IUIOPregDelOpt: 0=Singleton, 2=Twin, 3=Triplet, 4=Quadruplets
  postTreat: string; // IUIOPostTreat
  advice: string; // IUIOAdvice
}

export interface IuiHsaSourceOption {
  iuiId: string;
  date: string;
  label: string;
  analysis: Partial<IuiAnalysisData>;
}

export interface IuiFullRecord {
  iuiId: string;
  iuiIdOff: string;
  iuiDate: string; // YYYY-MM-DD (IUIODateOfCreation)
  patId: number;
  satId: number;
  patName: string;
  patHusbName: string;
  isLock: boolean;
  summaryMode: 'SQA' | 'HSA' | '0' | '1'; // '0'=Single IUI, '1'=Double IUI
  uterusOvaries: IuiUterusOvariesData;
  follicularRows: IuiFollicularStudyRow[];
  follicularMeta: IuiFollicularMeta;
  analysis1: IuiAnalysisData;
  analysis2: IuiAnalysisData;
  procedureDetails: IuiProcedureDetailsData;
  outcome: IuiOutcomeData;
  hsaSources: IuiHsaSourceOption[];
}

export interface OutcomeDrugItem {
  id: number;
  drugForm: string;
  tradeName: string;
  stdDose: string;
  stdDays: number;
}
