-- ============================================================================
-- FERTITRACE Smart Card & Physical White RFID Card Binding Schema + SP
-- Links Blank White RFID Chip UID <-> PatID (IdentifierId) in SQL Server
-- before CR-80 Card Printing so RFID Tap & Printed QR/Barcode Sync 1:1
-- ============================================================================

IF OBJECT_ID(N'dbo.FT_SmartCard_Master', N'U') IS NULL
BEGIN
    CREATE TABLE FT_SmartCard_Master (
        CardId NVARCHAR(60) NOT NULL PRIMARY KEY,
        IdentifierId NVARCHAR(60) NOT NULL,                 -- PatID / UHID / EmpID (e.g. PT-004)
        CardUid NVARCHAR(80) NOT NULL DEFAULT '',           -- Physical White Card RFID UID
        RfidTapped BIT NOT NULL DEFAULT 0,                  -- 1 = White Card RFID physically tapped & bound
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
GO

IF OBJECT_ID(N'dbo.FT_SmartCard_Master', N'U') IS NOT NULL
   AND INDEXPROPERTY(OBJECT_ID(N'dbo.FT_SmartCard_Master'), N'IX_FT_SmartCard_IdentifierId', N'IndexID') IS NULL
    CREATE INDEX IX_FT_SmartCard_IdentifierId ON dbo.FT_SmartCard_Master (IdentifierId);
IF OBJECT_ID(N'dbo.FT_SmartCard_Master', N'U') IS NOT NULL
   AND INDEXPROPERTY(OBJECT_ID(N'dbo.FT_SmartCard_Master'), N'IX_FT_SmartCard_CardUid', N'IndexID') IS NULL
    CREATE INDEX IX_FT_SmartCard_CardUid ON dbo.FT_SmartCard_Master (CardUid);
GO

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
GO

IF OBJECT_ID(N'dbo.FT_SmartCard_AccessLog', N'U') IS NOT NULL
   AND INDEXPROPERTY(OBJECT_ID(N'dbo.FT_SmartCard_AccessLog'), N'IX_FT_SmartCard_Log_EventTime', N'IndexID') IS NULL
    CREATE INDEX IX_FT_SmartCard_Log_EventTime ON dbo.FT_SmartCard_AccessLog (EventTime DESC);
GO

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

    -- @QueryIndex = 1 : List all Smart Cards + Recent Access Logs
    IF @QueryIndex = 1
    BEGIN
        SELECT *
        FROM FT_SmartCard_Master
        ORDER BY CreatedAt DESC, CardId ASC;

        SELECT TOP 50 *
        FROM FT_SmartCard_AccessLog
        ORDER BY EventTime DESC, LogId DESC;
        RETURN;
    END

    -- @QueryIndex = 2 : Upsert Smart Card Record (Issue or Edit Card Details)
    IF @QueryIndex = 2
    BEGIN
        DECLARE @CleanUid NVARCHAR(80) = LTRIM(RTRIM(ISNULL(@CardUid, '')));
        IF @CleanUid <> ''
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM FT_SmartCard_Master
                WHERE CardUid = @CleanUid
                  AND CardId <> @CardId
                  AND RfidTapped = 1
            )
            BEGIN
                SELECT
                    CAST(0 AS BIT) AS Ok,
                    N'This physical RFID UID is already assigned to another patient card.' AS Message;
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

    -- @QueryIndex = 3 : Bind / Tap Blank White Card RFID UID to Patient Card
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
        SELECT TOP 1
            @ConflictHolder = HolderName,
            @ConflictPatId = IdentifierId
        FROM FT_SmartCard_Master
        WHERE CardUid = @TappedUid
          AND CardId <> @CardId
          AND RfidTapped = 1;

        IF @ConflictHolder IS NOT NULL
        BEGIN
            SELECT
                CAST(0 AS BIT) AS Ok,
                N'RFID chip already bound to ' + @ConflictHolder + N' (' + @ConflictPatId + N'). Use a fresh blank card.' AS Message;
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
        SELECT
            @TappedUid,
            IdentifierId,
            HolderName,
            HolderType,
            N'White Card Desk Binding',
            N'Desk USB RFID Reader',
            N'Granted'
        FROM FT_SmartCard_Master
        WHERE CardId = @CardId;

        SELECT CAST(1 AS BIT) AS Ok, N'White card RFID bound & synced in database.' AS Message;
        SELECT * FROM FT_SmartCard_Master WHERE CardId = @CardId;
        RETURN;
    END

    -- @QueryIndex = 4 : Lookup / Catch Patient Details by Scanned RFID UID, PatID, or QR Token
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

    -- @QueryIndex = 5 : Pre-Print RFID Gate Check + Record Card Print
    IF @QueryIndex = 5
    BEGIN
        DECLARE @IsTapped BIT = 0;
        DECLARE @UidOnCard NVARCHAR(80) = '';
        DECLARE @CardPatId NVARCHAR(60) = '';

        SELECT
            @IsTapped = RfidTapped,
            @UidOnCard = LTRIM(RTRIM(ISNULL(CardUid, ''))),
            @CardPatId = IdentifierId
        FROM FT_SmartCard_Master
        WHERE CardId = @CardId;

        IF @CardPatId = ''
        BEGIN
            SELECT CAST(0 AS BIT) AS Allowed, N'Card record not found in database.' AS Message;
            RETURN;
        END

        IF ISNULL(@IsTapped, 0) = 0 OR @UidOnCard = ''
        BEGIN
            SELECT
                CAST(0 AS BIT) AS Allowed,
                N'RFID not tapped yet. Please place & tap your blank white RFID card on the reader to bind PatID ' + @CardPatId + N' before printing.' AS Message;
            RETURN;
        END

        UPDATE FT_SmartCard_Master
        SET
            PrintedCount = ISNULL(PrintedCount, 0) + 1,
            LastPrintedAt = GETDATE(),
            UpdatedAt = GETDATE()
        WHERE CardId = @CardId;

        INSERT INTO FT_SmartCard_AccessLog (CardUid, IdentifierId, HolderName, HolderType, Zone, DoorName, Result)
        SELECT
            CardUid,
            IdentifierId,
            HolderName,
            HolderType,
            N'CR-80 Card Print Station',
            N'Zebra CR-80 Printer',
            N'Granted'
        FROM FT_SmartCard_Master
        WHERE CardId = @CardId;

        SELECT CAST(1 AS BIT) AS Allowed, N'RFID verified & print logged.' AS Message;
        SELECT * FROM FT_SmartCard_Master WHERE CardId = @CardId;
        RETURN;
    END

    -- @QueryIndex = 6 : Log Access Tap / Toggle Status
    IF @QueryIndex = 6
    BEGIN
        IF @Status IS NOT NULL AND @CardId IS NOT NULL
        BEGIN
            UPDATE FT_SmartCard_Master
            SET Status = @Status, UpdatedAt = GETDATE()
            WHERE CardId = @CardId;
        END

        IF @DoorName IS NOT NULL AND @Result IS NOT NULL
        BEGIN
            UPDATE FT_SmartCard_Master
            SET
                LastTapTime = ISNULL(@LastTapTime, N'Just now'),
                LastTapZone = ISNULL(@Zone, LastTapZone),
                UpdatedAt = GETDATE()
            WHERE CardId = @CardId;

            INSERT INTO FT_SmartCard_AccessLog (CardUid, IdentifierId, HolderName, HolderType, Zone, DoorName, Result)
            VALUES (
                ISNULL(@CardUid, ''),
                @IdentifierId,
                ISNULL(@HolderName, ''),
                ISNULL(@HolderType, 'Patient Couple'),
                ISNULL(@Zone, ''),
                @DoorName,
                @Result
            );
        END

        SELECT CAST(1 AS BIT) AS Ok, N'Updated.' AS Message;
        SELECT TOP 1 * FROM FT_SmartCard_Master WHERE CardId = @CardId;
        RETURN;
    END
END;
GO
