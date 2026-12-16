import { getPool, isDbConfigured } from '@/lib/db/pool';
import { executeDRL, executeText } from '@/lib/db/spExecutor';
import { transliterateToHindi } from '@/lib/hindi-transliterate';

export interface SmartCardDbRecord {
  id: string;
  cardUid: string;
  rfidTapped: boolean;
  rfidTappedAt?: string;
  printedCount: number;
  lastPrintedAt?: string;
  holderName: string;
  holderNameHindi?: string;
  holderType: 'Patient Couple' | 'Embryologist' | 'Doctor' | 'Lab Technician' | 'Donor';
  identifierId: string;
  secondaryName?: string;
  secondaryNameHindi?: string;
  gender?: string;
  dob?: string;
  contactNo?: string;
  address?: string;
  age?: string;
  bloodGroup?: string;
  registeredDate?: string;
  doctorName?: string;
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

export interface SmartCardAccessLog {
  id: string;
  timestamp: string;
  cardUid: string;
  identifierId?: string;
  holderName: string;
  holderType: string;
  zone: string;
  result: 'Granted' | 'Denied - Unauthorized Zone' | 'Denied - Card Suspended' | 'Mismatch Alert';
  doorName: string;
}

export const DEFAULT_SEED_CARDS: SmartCardDbRecord[] = [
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
    lastTapTime: 'Awaiting White Card Tap',
    lastTapZone: 'Desk Reader',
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
    contactNo: '+91 98211 77402',
    address: 'FertiTrace IVF Lab Staff Quarters, Mumbai - 400018',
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
    contactNo: '+91 98200 11223',
    address: 'SMART Fertility Medical Suite, Bandra, Mumbai - 400050',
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
    contactNo: '+91 97654 22109',
    address: 'Andheri East, Mumbai - 400069',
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
    contactNo: 'Confidential Donor Desk',
    address: 'Verified Donor Bank Registry, Mumbai',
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

const DEFAULT_SEED_LOGS: SmartCardAccessLog[] = [
  {
    id: 'log-1',
    timestamp: 'Today, 10:45:12 AM',
    cardUid: 'FT-EMB-1001-A94F',
    identifierId: 'EMB-01',
    holderName: 'Dr. Sachin Kadam',
    holderType: 'Embryologist',
    zone: 'Class 10,000 IVF Cleanroom',
    doorName: 'Cleanroom Airlock Door #1',
    result: 'Granted',
  },
  {
    id: 'log-2',
    timestamp: 'Today, 09:14:03 AM',
    cardUid: 'FT-RFID-9102-3341',
    identifierId: 'PT-001',
    holderName: 'Anita Rajesh Patel',
    holderType: 'Patient Couple',
    zone: 'OPU & ET Operating Theaters',
    doorName: 'OT Bay 2 Patient Ingress',
    result: 'Granted',
  },
  {
    id: 'log-3',
    timestamp: 'Today, 08:52:19 AM',
    cardUid: 'FT-DNR-4091-889A',
    identifierId: 'OD-902',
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
    identifierId: 'DOC-03',
    holderName: 'Dr. Aarti Sharma',
    holderType: 'Doctor',
    zone: 'OPU & ET Operating Theaters',
    doorName: 'OT Doctors Scrub Entry',
    result: 'Granted',
  },
];

// In-memory fallback store (used only when SQL DB is not configured/offline)
const memCards = new Map<string, SmartCardDbRecord>(DEFAULT_SEED_CARDS.map((c) => [c.id, { ...c }]));
const memLogs: SmartCardAccessLog[] = [...DEFAULT_SEED_LOGS];

let schemaReadyPromise: Promise<boolean> | null = null;
let dbSchemaAvailable = true;

async function ensureSmartCardSchema(): Promise<boolean> {
  if (!isDbConfigured() || !dbSchemaAvailable) return false;
  if (schemaReadyPromise) return schemaReadyPromise;

  schemaReadyPromise = (async (): Promise<boolean> => {
    try {
      await getPool();

      // Fast path: if spSmartCard_Master already exists in DB (even for non-DDL users), use it directly.
      try {
        const probe = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
          { name: '@QueryIndex', value: 1 },
        ]);
        if (!probe.recordset || probe.recordset.length === 0) {
          for (const seed of DEFAULT_SEED_CARDS) {
            await upsertSmartCardToDb(seed, true);
          }
        }
        return true;
      } catch {
        // Not created yet — create tables, indexes, and stored procedure below
      }

      await executeText(`
        IF OBJECT_ID(N'dbo.FT_SmartCard_Master', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.FT_SmartCard_Master (
            CardId NVARCHAR(60) NOT NULL PRIMARY KEY,
            IdentifierId NVARCHAR(60) NOT NULL,
            CardUid NVARCHAR(80) NOT NULL DEFAULT '',
            RfidTapped BIT NOT NULL DEFAULT 0,
            RfidTappedAt DATETIME NULL,
            PrintedCount INT NOT NULL DEFAULT 0,
            LastPrintedAt DATETIME NULL,
            HolderType NVARCHAR(40) NOT NULL DEFAULT 'Patient Couple',
            HolderName NVARCHAR(160) NOT NULL,
            HolderNameHindi NVARCHAR(160) NULL,
            SecondaryName NVARCHAR(160) NULL,
            SecondaryNameHindi NVARCHAR(160) NULL,
            Gender NVARCHAR(30) NULL,
            Dob NVARCHAR(30) NULL,
            ContactNo NVARCHAR(50) NULL,
            Address NVARCHAR(400) NULL,
            Age NVARCHAR(20) NULL,
            BloodGroup NVARCHAR(20) NULL,
            RegisteredDate NVARCHAR(20) NULL,
            DoctorName NVARCHAR(120) NULL,
            ZonesJson NVARCHAR(MAX) NULL,
            IssueDate NVARCHAR(20) NOT NULL,
            ExpiryDate NVARCHAR(20) NOT NULL,
            Status NVARCHAR(30) NOT NULL DEFAULT 'Active',
            PhotoUrl NVARCHAR(MAX) NULL,
            PhotoGradient NVARCHAR(80) NOT NULL DEFAULT 'from-pink-500 to-purple-600',
            AvatarInitials NVARCHAR(10) NOT NULL DEFAULT 'FT',
            LastTapTime NVARCHAR(60) NULL,
            LastTapZone NVARCHAR(120) NULL,
            CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
            UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
          );
        END;
      `);

      await executeText(`
        IF OBJECT_ID(N'dbo.FT_SmartCard_Master', N'U') IS NOT NULL
          AND INDEXPROPERTY(OBJECT_ID(N'dbo.FT_SmartCard_Master'), N'IX_FT_SmartCard_IdentifierId', N'IndexID') IS NULL
          CREATE INDEX IX_FT_SmartCard_IdentifierId ON dbo.FT_SmartCard_Master (IdentifierId);

        IF OBJECT_ID(N'dbo.FT_SmartCard_Master', N'U') IS NOT NULL
          AND INDEXPROPERTY(OBJECT_ID(N'dbo.FT_SmartCard_Master'), N'IX_FT_SmartCard_CardUid', N'IndexID') IS NULL
          CREATE INDEX IX_FT_SmartCard_CardUid ON dbo.FT_SmartCard_Master (CardUid);
      `);

      await executeText(`
        IF OBJECT_ID(N'dbo.FT_SmartCard_AccessLog', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.FT_SmartCard_AccessLog (
            LogId BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            CardUid NVARCHAR(80) NOT NULL,
            IdentifierId NVARCHAR(60) NULL,
            HolderName NVARCHAR(160) NOT NULL,
            HolderType NVARCHAR(40) NOT NULL,
            Zone NVARCHAR(160) NOT NULL,
            DoorName NVARCHAR(160) NOT NULL,
            Result NVARCHAR(80) NOT NULL,
            EventTime DATETIME NOT NULL DEFAULT GETDATE()
          );
        END;
      `);

      await executeText(`
        IF OBJECT_ID(N'dbo.FT_SmartCard_AccessLog', N'U') IS NOT NULL
          AND INDEXPROPERTY(OBJECT_ID(N'dbo.FT_SmartCard_AccessLog'), N'IX_FT_SmartCard_Log_EventTime', N'IndexID') IS NULL
          CREATE INDEX IX_FT_SmartCard_Log_EventTime ON dbo.FT_SmartCard_AccessLog (EventTime DESC);
      `);

    await executeText(`
      CREATE OR ALTER PROCEDURE dbo.spSmartCard_Master
        @QueryIndex INT,
        @CardId NVARCHAR(60) = NULL,
        @IdentifierId NVARCHAR(60) = NULL,
        @CardUid NVARCHAR(80) = NULL,
        @RfidTapped BIT = NULL,
        @HolderType NVARCHAR(40) = NULL,
        @HolderName NVARCHAR(160) = NULL,
        @HolderNameHindi NVARCHAR(160) = NULL,
        @SecondaryName NVARCHAR(160) = NULL,
        @SecondaryNameHindi NVARCHAR(160) = NULL,
        @Gender NVARCHAR(30) = NULL,
        @Dob NVARCHAR(30) = NULL,
        @ContactNo NVARCHAR(50) = NULL,
        @Address NVARCHAR(400) = NULL,
        @Age NVARCHAR(20) = NULL,
        @BloodGroup NVARCHAR(20) = NULL,
        @RegisteredDate NVARCHAR(20) = NULL,
        @DoctorName NVARCHAR(120) = NULL,
        @ZonesJson NVARCHAR(MAX) = NULL,
        @IssueDate NVARCHAR(20) = NULL,
        @ExpiryDate NVARCHAR(20) = NULL,
        @Status NVARCHAR(30) = NULL,
        @PhotoUrl NVARCHAR(MAX) = NULL,
        @PhotoGradient NVARCHAR(80) = NULL,
        @AvatarInitials NVARCHAR(10) = NULL,
        @LastTapTime NVARCHAR(60) = NULL,
        @LastTapZone NVARCHAR(120) = NULL,
        @ScanCode NVARCHAR(500) = NULL,
        @DoorName NVARCHAR(160) = NULL,
        @Zone NVARCHAR(160) = NULL,
        @Result NVARCHAR(80) = NULL
      AS
      BEGIN
        SET NOCOUNT ON;

        IF @QueryIndex = 1
        BEGIN
          SELECT * FROM FT_SmartCard_Master ORDER BY CreatedAt DESC, CardId ASC;
          SELECT TOP 50 * FROM FT_SmartCard_AccessLog ORDER BY EventTime DESC, LogId DESC;
          RETURN;
        END

        IF @QueryIndex = 2
        BEGIN
          DECLARE @CleanUid NVARCHAR(80) = LTRIM(RTRIM(ISNULL(@CardUid, '')));
          IF @CleanUid <> ''
          BEGIN
            IF EXISTS (
              SELECT 1 FROM FT_SmartCard_Master
              WHERE CardUid = @CleanUid AND CardId <> @CardId AND RfidTapped = 1
            )
            BEGIN
              SELECT CAST(0 AS BIT) AS Ok, N'This physical RFID UID is already bound to another patient card.' AS Message;
              RETURN;
            END
          END

          IF EXISTS (SELECT 1 FROM FT_SmartCard_Master WHERE CardId = @CardId)
          BEGIN
            UPDATE FT_SmartCard_Master
            SET
              IdentifierId = ISNULL(@IdentifierId, IdentifierId),
              CardUid = CASE WHEN @CardUid IS NOT NULL THEN @CleanUid ELSE CardUid END,
              RfidTapped = CASE WHEN @RfidTapped IS NOT NULL THEN @RfidTapped ELSE RfidTapped END,
              RfidTappedAt = CASE WHEN @RfidTapped = 1 THEN ISNULL(RfidTappedAt, GETDATE()) ELSE RfidTappedAt END,
              HolderType = ISNULL(@HolderType, HolderType),
              HolderName = ISNULL(@HolderName, HolderName),
              HolderNameHindi = @HolderNameHindi,
              SecondaryName = @SecondaryName,
              SecondaryNameHindi = @SecondaryNameHindi,
              Gender = @Gender,
              Dob = @Dob,
              ContactNo = @ContactNo,
              Address = @Address,
              Age = @Age,
              BloodGroup = @BloodGroup,
              DoctorName = @DoctorName,
              ZonesJson = ISNULL(@ZonesJson, ZonesJson),
              Status = ISNULL(@Status, Status),
              PhotoUrl = @PhotoUrl,
              AvatarInitials = ISNULL(@AvatarInitials, AvatarInitials),
              UpdatedAt = GETDATE()
            WHERE CardId = @CardId;
          END
          ELSE
          BEGIN
            INSERT INTO FT_SmartCard_Master (
              CardId, IdentifierId, CardUid, RfidTapped, RfidTappedAt,
              HolderType, HolderName, HolderNameHindi, SecondaryName, SecondaryNameHindi,
              Gender, Dob, ContactNo, Address, Age, BloodGroup, RegisteredDate, DoctorName,
              ZonesJson, IssueDate, ExpiryDate, Status, PhotoUrl, PhotoGradient, AvatarInitials,
              LastTapTime, LastTapZone
            )
            VALUES (
              @CardId, @IdentifierId, @CleanUid, ISNULL(@RfidTapped, CASE WHEN @CleanUid <> '' THEN 1 ELSE 0 END),
              CASE WHEN ISNULL(@RfidTapped, CASE WHEN @CleanUid <> '' THEN 1 ELSE 0 END) = 1 THEN GETDATE() ELSE NULL END,
              ISNULL(@HolderType, 'Patient Couple'), @HolderName, @HolderNameHindi, @SecondaryName, @SecondaryNameHindi,
              @Gender, @Dob, @ContactNo, @Address, @Age, @BloodGroup, @RegisteredDate, @DoctorName,
              @ZonesJson, ISNULL(@IssueDate, CONVERT(VARCHAR(10), GETDATE(), 23)),
              ISNULL(@ExpiryDate, CONVERT(VARCHAR(10), DATEADD(YEAR, 1, GETDATE()), 23)),
              ISNULL(@Status, 'Active'), @PhotoUrl, ISNULL(@PhotoGradient, 'from-pink-500 to-purple-600'),
              ISNULL(@AvatarInitials, 'FT'), @LastTapTime, @LastTapZone
            );
          END

          SELECT CAST(1 AS BIT) AS Ok, N'Smart card saved.' AS Message;
          SELECT * FROM FT_SmartCard_Master WHERE CardId = @CardId;
          RETURN;
        END

        IF @QueryIndex = 3
        BEGIN
          DECLARE @TappedUid NVARCHAR(80) = LTRIM(RTRIM(ISNULL(@CardUid, '')));
          IF @TappedUid = ''
          BEGIN
            SELECT CAST(0 AS BIT) AS Ok, N'Please tap or scan a valid RFID chip UID.' AS Message;
            RETURN;
          END

          DECLARE @ConflictHolder NVARCHAR(160) = NULL;
          DECLARE @ConflictPatId NVARCHAR(60) = NULL;
          SELECT TOP 1 @ConflictHolder = HolderName, @ConflictPatId = IdentifierId
          FROM FT_SmartCard_Master
          WHERE CardUid = @TappedUid AND CardId <> @CardId AND RfidTapped = 1;

          IF @ConflictHolder IS NOT NULL
          BEGIN
            SELECT CAST(0 AS BIT) AS Ok,
              N'RFID chip already bound to ' + @ConflictHolder + N' (' + @ConflictPatId + N'). Please use a blank white card.' AS Message;
            RETURN;
          END

          UPDATE FT_SmartCard_Master
          SET
            CardUid = @TappedUid,
            RfidTapped = 1,
            RfidTappedAt = GETDATE(),
            LastTapTime = N'RFID Bound',
            LastTapZone = N'White Card Desk Reader',
            UpdatedAt = GETDATE()
          WHERE CardId = @CardId;

          INSERT INTO FT_SmartCard_AccessLog (CardUid, IdentifierId, HolderName, HolderType, Zone, DoorName, Result)
          SELECT @TappedUid, IdentifierId, HolderName, HolderType, N'White Card Desk Binding', N'Desk USB RFID Reader', N'Granted'
          FROM FT_SmartCard_Master WHERE CardId = @CardId;

          SELECT CAST(1 AS BIT) AS Ok, N'White card RFID bound & synced in database.' AS Message;
          SELECT * FROM FT_SmartCard_Master WHERE CardId = @CardId;
          RETURN;
        END

        IF @QueryIndex = 4
        BEGIN
          DECLARE @QueryToken NVARCHAR(500) = LTRIM(RTRIM(ISNULL(@ScanCode, '')));
          SELECT TOP 1 *
          FROM FT_SmartCard_Master
          WHERE
            (CardUid <> '' AND LOWER(CardUid) = LOWER(@QueryToken))
            OR LOWER(IdentifierId) = LOWER(@QueryToken)
            OR (@IdentifierId IS NOT NULL AND LOWER(IdentifierId) = LOWER(@IdentifierId))
            OR (@CardUid IS NOT NULL AND @CardUid <> '' AND LOWER(CardUid) = LOWER(@CardUid))
          ORDER BY RfidTapped DESC, UpdatedAt DESC;
          RETURN;
        END

        IF @QueryIndex = 5
        BEGIN
          DECLARE @IsTapped BIT = 0;
          DECLARE @UidOnCard NVARCHAR(80) = '';
          DECLARE @CardPatId NVARCHAR(60) = '';

          SELECT @IsTapped = RfidTapped, @UidOnCard = LTRIM(RTRIM(ISNULL(CardUid, ''))), @CardPatId = IdentifierId
          FROM FT_SmartCard_Master WHERE CardId = @CardId;

          IF @CardPatId = ''
          BEGIN
            SELECT CAST(0 AS BIT) AS Allowed, N'Card record not found in database.' AS Message;
            RETURN;
          END

          IF ISNULL(@IsTapped, 0) = 0 OR @UidOnCard = ''
          BEGIN
            SELECT CAST(0 AS BIT) AS Allowed,
              N'RFID not tapped yet. Tap your blank white RFID card on the reader first to bind PatID ' + @CardPatId + N' before printing.' AS Message;
            RETURN;
          END

          UPDATE FT_SmartCard_Master
          SET PrintedCount = ISNULL(PrintedCount, 0) + 1, LastPrintedAt = GETDATE(), UpdatedAt = GETDATE()
          WHERE CardId = @CardId;

          INSERT INTO FT_SmartCard_AccessLog (CardUid, IdentifierId, HolderName, HolderType, Zone, DoorName, Result)
          SELECT CardUid, IdentifierId, HolderName, HolderType, N'CR-80 Card Print Station', N'Zebra CR-80 Printer', N'Granted'
          FROM FT_SmartCard_Master WHERE CardId = @CardId;

          SELECT CAST(1 AS BIT) AS Allowed, N'RFID verified & print recorded.' AS Message;
          SELECT * FROM FT_SmartCard_Master WHERE CardId = @CardId;
          RETURN;
        END

        IF @QueryIndex = 6
        BEGIN
          IF @Status IS NOT NULL AND @CardId IS NOT NULL
          BEGIN
            UPDATE FT_SmartCard_Master SET Status = @Status, UpdatedAt = GETDATE() WHERE CardId = @CardId;
          END

          IF @DoorName IS NOT NULL AND @Result IS NOT NULL
          BEGIN
            UPDATE FT_SmartCard_Master
            SET LastTapTime = ISNULL(@LastTapTime, N'Just now'), LastTapZone = ISNULL(@Zone, LastTapZone), UpdatedAt = GETDATE()
            WHERE CardId = @CardId;

            INSERT INTO FT_SmartCard_AccessLog (CardUid, IdentifierId, HolderName, HolderType, Zone, DoorName, Result)
            VALUES (
              ISNULL(@CardUid, ''), @IdentifierId, ISNULL(@HolderName, ''),
              ISNULL(@HolderType, 'Patient Couple'), ISNULL(@Zone, ''), @DoorName, @Result
            );
          END

          SELECT CAST(1 AS BIT) AS Ok, N'Updated.' AS Message;
          SELECT TOP 1 * FROM FT_SmartCard_Master WHERE CardId = @CardId;
          RETURN;
        END
      END
    `);

      // Seed initial records if table is completely empty
      const existingRes = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
        { name: '@QueryIndex', value: 1 },
      ]);
      if (!existingRes.recordset || existingRes.recordset.length === 0) {
        for (const seed of DEFAULT_SEED_CARDS) {
          await upsertSmartCardToDb(seed, true);
        }
        for (const log of DEFAULT_SEED_LOGS) {
          await executeDRL('spSmartCard_Master', [
            { name: '@QueryIndex', value: 6 },
            { name: '@CardId', value: null },
            { name: '@CardUid', value: log.cardUid },
            { name: '@IdentifierId', value: log.identifierId || null },
            { name: '@HolderName', value: log.holderName },
            { name: '@HolderType', value: log.holderType },
            { name: '@Zone', value: log.zone },
            { name: '@DoorName', value: log.doorName },
            { name: '@Result', value: log.result },
          ]);
        }
      }
      return true;
    } catch (err) {
      console.warn('[smartcard] SQL schema auto-init unavailable, using resilient in-memory store:', err instanceof Error ? err.message : err);
      dbSchemaAvailable = false;
      return false;
    }
  })();

  return schemaReadyPromise;
}

function mapDbRowToCard(row: Record<string, unknown>): SmartCardDbRecord {
  let zones: string[] = [];
  const rawZones = row.ZonesJson ? String(row.ZonesJson) : '';
  if (rawZones) {
    try {
      const parsed = JSON.parse(rawZones);
      if (Array.isArray(parsed)) zones = parsed.map(String);
    } catch {
      zones = [];
    }
  }
  const holderName = String(row.HolderName ?? '');
  const secondaryName = row.SecondaryName ? String(row.SecondaryName) : undefined;
  return {
    id: String(row.CardId ?? ''),
    cardUid: String(row.CardUid ?? ''),
    rfidTapped: Boolean(row.RfidTapped === true || row.RfidTapped === 1),
    rfidTappedAt: row.RfidTappedAt ? new Date(String(row.RfidTappedAt)).toISOString() : undefined,
    printedCount: Number(row.PrintedCount ?? 0),
    lastPrintedAt: row.LastPrintedAt ? new Date(String(row.LastPrintedAt)).toISOString() : undefined,
    holderName,
    holderNameHindi: row.HolderNameHindi ? String(row.HolderNameHindi) : transliterateToHindi(holderName),
    holderType: (String(row.HolderType ?? 'Patient Couple') as SmartCardDbRecord['holderType']),
    identifierId: String(row.IdentifierId ?? ''),
    secondaryName,
    secondaryNameHindi: row.SecondaryNameHindi
      ? String(row.SecondaryNameHindi)
      : secondaryName
      ? transliterateToHindi(secondaryName)
      : undefined,
    gender: row.Gender ? String(row.Gender) : undefined,
    dob: row.Dob ? String(row.Dob) : undefined,
    contactNo: row.ContactNo ? String(row.ContactNo) : undefined,
    address: row.Address ? String(row.Address) : undefined,
    age: row.Age ? String(row.Age) : undefined,
    bloodGroup: row.BloodGroup ? String(row.BloodGroup) : undefined,
    registeredDate: row.RegisteredDate ? String(row.RegisteredDate) : undefined,
    doctorName: row.DoctorName ? String(row.DoctorName) : undefined,
    zones,
    issueDate: String(row.IssueDate ?? new Date().toISOString().slice(0, 10)),
    expiryDate: String(row.ExpiryDate ?? new Date().toISOString().slice(0, 10)),
    status: (String(row.Status ?? 'Active') as SmartCardDbRecord['status']),
    photoUrl: row.PhotoUrl ? String(row.PhotoUrl) : undefined,
    photoGradient: String(row.PhotoGradient ?? 'from-pink-500 to-purple-600'),
    avatarInitials: String(row.AvatarInitials ?? 'FT'),
    lastTapTime: row.LastTapTime ? String(row.LastTapTime) : undefined,
    lastTapZone: row.LastTapZone ? String(row.LastTapZone) : undefined,
  };
}

function mapDbRowToLog(row: Record<string, unknown>): SmartCardAccessLog {
  const dt = row.EventTime ? new Date(String(row.EventTime)) : null;
  const formattedTime =
    dt && !Number.isNaN(dt.getTime())
      ? dt.toLocaleString('en-IN', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Just now';

  return {
    id: `log-${String(row.LogId ?? Date.now())}`,
    timestamp: formattedTime,
    cardUid: String(row.CardUid ?? ''),
    identifierId: row.IdentifierId ? String(row.IdentifierId) : undefined,
    holderName: String(row.HolderName ?? ''),
    holderType: String(row.HolderType ?? ''),
    zone: String(row.Zone ?? ''),
    doorName: String(row.DoorName ?? ''),
    result: (String(row.Result ?? 'Granted') as SmartCardAccessLog['result']),
  };
}

function parseScanToken(rawInput: string): { scanCode: string; uhidHint: string | null; uidHint: string | null } {
  const trimmed = rawInput.trim();
  if (trimmed.includes('UHID:') || trimmed.includes('UID:')) {
    const uhidMatch = trimmed.match(/UHID:([^|]+)/i);
    const uidMatch = trimmed.match(/UID:([^|]+)/i);
    return {
      scanCode: trimmed,
      uhidHint: uhidMatch?.[1]?.trim() || null,
      uidHint: uidMatch?.[1]?.trim() || null,
    };
  }
  return { scanCode: trimmed, uhidHint: null, uidHint: null };
}

async function upsertSmartCardToDb(card: SmartCardDbRecord, skipEnsure = false) {
  if (!skipEnsure) await ensureSmartCardSchema();
  return executeDRL<Record<string, unknown>>('spSmartCard_Master', [
    { name: '@QueryIndex', value: 2 },
    { name: '@CardId', value: card.id },
    { name: '@IdentifierId', value: card.identifierId },
    { name: '@CardUid', value: card.cardUid },
    { name: '@RfidTapped', value: card.rfidTapped ? 1 : 0 },
    { name: '@HolderType', value: card.holderType },
    { name: '@HolderName', value: card.holderName },
    { name: '@HolderNameHindi', value: card.holderNameHindi || null },
    { name: '@SecondaryName', value: card.secondaryName || null },
    { name: '@SecondaryNameHindi', value: card.secondaryNameHindi || null },
    { name: '@Gender', value: card.gender || null },
    { name: '@Dob', value: card.dob || null },
    { name: '@ContactNo', value: card.contactNo || null },
    { name: '@Address', value: card.address || null },
    { name: '@Age', value: card.age || null },
    { name: '@BloodGroup', value: card.bloodGroup || null },
    { name: '@RegisteredDate', value: card.registeredDate || null },
    { name: '@DoctorName', value: card.doctorName || null },
    { name: '@ZonesJson', value: JSON.stringify(card.zones || []) },
    { name: '@IssueDate', value: card.issueDate },
    { name: '@ExpiryDate', value: card.expiryDate },
    { name: '@Status', value: card.status },
    { name: '@PhotoUrl', value: card.photoUrl || null },
    { name: '@PhotoGradient', value: card.photoGradient },
    { name: '@AvatarInitials', value: card.avatarInitials },
    { name: '@LastTapTime', value: card.lastTapTime || null },
    { name: '@LastTapZone', value: card.lastTapZone || null },
  ]);
}

export async function listSmartCardsAndLogs(): Promise<{
  cards: SmartCardDbRecord[];
  logs: SmartCardAccessLog[];
  dbConnected: boolean;
}> {
  if (!(await ensureSmartCardSchema())) {
    return {
      cards: Array.from(memCards.values()),
      logs: [...memLogs],
      dbConnected: false,
    };
  }

  const res = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
    { name: '@QueryIndex', value: 1 },
  ]);
  const cards = (res.recordsets[0] || []).map(mapDbRowToCard);
  const logs = (res.recordsets[1] || []).map(mapDbRowToLog);
  return { cards, logs, dbConnected: true };
}

export async function saveSmartCard(
  card: SmartCardDbRecord
): Promise<{ ok: boolean; message: string; card?: SmartCardDbRecord }> {
  if (!(await ensureSmartCardSchema())) {
    const cleanUid = (card.cardUid || '').trim();
    if (cleanUid && card.rfidTapped) {
      const clash = Array.from(memCards.values()).find(
        (c) => c.id !== card.id && c.rfidTapped && c.cardUid.toLowerCase() === cleanUid.toLowerCase()
      );
      if (clash) {
        return {
          ok: false,
          message: `This RFID UID is already bound to ${clash.holderName} (${clash.identifierId}).`,
        };
      }
    }
    memCards.set(card.id, { ...card });
    return { ok: true, message: 'Smart card saved.', card };
  }

  const res = await upsertSmartCardToDb(card);
  const statusRow = res.recordsets[0]?.[0];
  const ok = Boolean(statusRow?.Ok === true || statusRow?.Ok === 1);
  const message = String(statusRow?.Message || 'Saved.');
  const updatedRow = res.recordsets[1]?.[0];
  return {
    ok,
    message,
    card: updatedRow ? mapDbRowToCard(updatedRow) : card,
  };
}

export async function bindWhiteCardRfid(params: {
  cardId: string;
  rfidUid: string;
  fallbackCard?: SmartCardDbRecord;
}): Promise<{ ok: boolean; message: string; card?: SmartCardDbRecord }> {
  const tappedUid = params.rfidUid.trim();
  if (!tappedUid) {
    return { ok: false, message: 'Please tap or scan a valid white card RFID UID.' };
  }

  if (!(await ensureSmartCardSchema())) {
    const target = memCards.get(params.cardId) || params.fallbackCard;
    if (!target) {
      return { ok: false, message: 'Selected patient card record was not found.' };
    }
    const clash = Array.from(memCards.values()).find(
      (c) => c.id !== target.id && c.rfidTapped && c.cardUid.toLowerCase() === tappedUid.toLowerCase()
    );
    if (clash) {
      return {
        ok: false,
        message: `RFID chip already bound to ${clash.holderName} (${clash.identifierId}). Use a blank white card.`,
      };
    }
    const updated: SmartCardDbRecord = {
      ...target,
      cardUid: tappedUid,
      rfidTapped: true,
      rfidTappedAt: new Date().toISOString(),
      lastTapTime: 'RFID Bound',
      lastTapZone: 'White Card Desk Reader',
    };
    memCards.set(updated.id, updated);
    memLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: 'Just now',
      cardUid: tappedUid,
      identifierId: updated.identifierId,
      holderName: updated.holderName,
      holderType: updated.holderType,
      zone: 'White Card Desk Binding',
      doorName: 'Desk USB RFID Reader',
      result: 'Granted',
    });
    return { ok: true, message: 'White card RFID bound & synced in database.', card: updated };
  }

  // Ensure card exists in DB first if synthesized dynamically (e.g. from Patient Master URL params)
  if (params.fallbackCard) {
    const check = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
      { name: '@QueryIndex', value: 4 },
      { name: '@ScanCode', value: params.cardId },
      { name: '@IdentifierId', value: params.fallbackCard.identifierId },
    ]);
    if (!check.recordset || check.recordset.length === 0) {
      await upsertSmartCardToDb(params.fallbackCard, true);
    }
  }

  const res = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
    { name: '@QueryIndex', value: 3 },
    { name: '@CardId', value: params.cardId },
    { name: '@CardUid', value: tappedUid },
  ]);

  const statusRow = res.recordsets[0]?.[0];
  const ok = Boolean(statusRow?.Ok === true || statusRow?.Ok === 1);
  const message = String(statusRow?.Message || 'Failed to bind RFID.');
  const updatedRow = res.recordsets[1]?.[0];
  return {
    ok,
    message,
    card: updatedRow ? mapDbRowToCard(updatedRow) : undefined,
  };
}

export async function lookupSmartCardByScan(
  rawScan: string
): Promise<{ found: boolean; card?: SmartCardDbRecord; message: string }> {
  const { scanCode, uhidHint, uidHint } = parseScanToken(rawScan);
  if (!scanCode) {
    return { found: false, message: 'Enter or scan an RFID UID, PatID, or QR code.' };
  }

  if (!(await ensureSmartCardSchema())) {
    const q = scanCode.toLowerCase();
    const match = Array.from(memCards.values()).find(
      (c) =>
        (c.cardUid && c.cardUid.toLowerCase() === q) ||
        c.identifierId.toLowerCase() === q ||
        (uidHint && c.cardUid.toLowerCase() === uidHint.toLowerCase()) ||
        (uhidHint && c.identifierId.toLowerCase() === uhidHint.toLowerCase())
    );
    if (!match) {
      return { found: false, message: `No patient card bound to scan "${scanCode}".` };
    }
    return { found: true, card: match, message: `Matched ${match.holderName} (${match.identifierId})` };
  }

  const res = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
    { name: '@QueryIndex', value: 4 },
    { name: '@ScanCode', value: scanCode },
    { name: '@IdentifierId', value: uhidHint },
    { name: '@CardUid', value: uidHint },
  ]);

  const row = res.recordset?.[0];
  if (!row) {
    return {
      found: false,
      message: `No patient card found for scanned code "${uhidHint || uidHint || scanCode}".`,
    };
  }

  const card = mapDbRowToCard(row);
  return {
    found: true,
    card,
    message: `Matched ${card.holderName} (${card.identifierId})`,
  };
}

export async function verifyAndRecordPrint(
  cardId: string
): Promise<{ allowed: boolean; message: string; card?: SmartCardDbRecord }> {
  if (!(await ensureSmartCardSchema())) {
    const card = memCards.get(cardId);
    if (!card) {
      return { allowed: false, message: 'Card record not found in store.' };
    }
    if (!card.rfidTapped || !card.cardUid.trim()) {
      return {
        allowed: false,
        message: `RFID not tapped yet. Tap your blank white RFID card first to bind PatID ${card.identifierId} before printing.`,
      };
    }
    const updated: SmartCardDbRecord = {
      ...card,
      printedCount: (card.printedCount || 0) + 1,
      lastPrintedAt: new Date().toISOString(),
    };
    memCards.set(cardId, updated);
    memLogs.unshift({
      id: `log-${Date.now()}`,
      timestamp: 'Just now',
      cardUid: card.cardUid,
      identifierId: card.identifierId,
      holderName: card.holderName,
      holderType: card.holderType,
      zone: 'CR-80 Card Print Station',
      doorName: 'Zebra CR-80 Printer',
      result: 'Granted',
    });
    return { allowed: true, message: 'RFID verified & print logged.', card: updated };
  }

  const res = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
    { name: '@QueryIndex', value: 5 },
    { name: '@CardId', value: cardId },
  ]);

  const statusRow = res.recordsets[0]?.[0];
  const allowed = Boolean(statusRow?.Allowed === true || statusRow?.Allowed === 1);
  const message = String(statusRow?.Message || 'Print check failed.');
  const updatedRow = res.recordsets[1]?.[0];
  return {
    allowed,
    message,
    card: updatedRow ? mapDbRowToCard(updatedRow) : undefined,
  };
}

export async function logTapOrStatus(params: {
  cardId: string;
  cardUid?: string;
  identifierId?: string;
  holderName?: string;
  holderType?: string;
  zone?: string;
  doorName?: string;
  result?: SmartCardAccessLog['result'];
  status?: SmartCardDbRecord['status'];
  lastTapTime?: string;
}): Promise<{ ok: boolean; card?: SmartCardDbRecord }> {
  if (!(await ensureSmartCardSchema())) {
    const card = memCards.get(params.cardId);
    if (card) {
      if (params.status) card.status = params.status;
      if (params.lastTapTime) card.lastTapTime = params.lastTapTime;
      if (params.zone) card.lastTapZone = params.zone;
      memCards.set(card.id, card);
    }
    if (params.doorName && params.result) {
      memLogs.unshift({
        id: `log-${Date.now()}`,
        timestamp: 'Just now',
        cardUid: params.cardUid || card?.cardUid || '',
        identifierId: params.identifierId || card?.identifierId,
        holderName: params.holderName || card?.holderName || '',
        holderType: params.holderType || card?.holderType || '',
        zone: params.zone || '',
        doorName: params.doorName,
        result: params.result,
      });
    }
    return { ok: true, card };
  }

  const res = await executeDRL<Record<string, unknown>>('spSmartCard_Master', [
    { name: '@QueryIndex', value: 6 },
    { name: '@CardId', value: params.cardId },
    { name: '@CardUid', value: params.cardUid || null },
    { name: '@IdentifierId', value: params.identifierId || null },
    { name: '@HolderName', value: params.holderName || null },
    { name: '@HolderType', value: params.holderType || null },
    { name: '@Zone', value: params.zone || null },
    { name: '@DoorName', value: params.doorName || null },
    { name: '@Result', value: params.result || null },
    { name: '@Status', value: params.status || null },
    { name: '@LastTapTime', value: params.lastTapTime || null },
  ]);

  const row = res.recordsets[1]?.[0];
  return { ok: true, card: row ? mapDbRowToCard(row) : undefined };
}
