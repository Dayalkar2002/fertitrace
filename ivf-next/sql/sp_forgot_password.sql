-- Password Reset Token Table & Stored Procedure for FERTITRACE
-- Uses schema DemoART22 (current DB user default schema)

IF OBJECT_ID('DemoART22.FT_PasswordResetTokens', 'U') IS NULL
BEGIN
  CREATE TABLE DemoART22.FT_PasswordResetTokens (
    TokenID INT IDENTITY(1,1) PRIMARY KEY,
    UserID INT NOT NULL,
    UserLoginName VARCHAR(100) NOT NULL,
    UserName VARCHAR(100) NULL,
    TokenHash VARCHAR(128) NOT NULL,
    ExpiresAt DATETIME2 NOT NULL,
    UsedAt DATETIME2 NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT GETDATE()
  );

  CREATE INDEX IX_FT_PasswordResetTokens_Hash ON DemoART22.FT_PasswordResetTokens (TokenHash);
  CREATE INDEX IX_FT_PasswordResetTokens_Login ON DemoART22.FT_PasswordResetTokens (UserLoginName);
END
GO

CREATE OR ALTER PROCEDURE DemoART22.spFT_ForgotPassword
  @Action VARCHAR(30),
  @UserID INT = 0,
  @UserLoginName VARCHAR(100) = '',
  @UserName VARCHAR(100) = '',
  @TokenHash VARCHAR(128) = '',
  @ExpiryMinutes INT = 30
AS
BEGIN
  SET NOCOUNT ON;

  IF (@Action = 'CREATE_TOKEN')
  BEGIN
    UPDATE DemoART22.FT_PasswordResetTokens
    SET UsedAt = GETDATE()
    WHERE LOWER(LTRIM(RTRIM(UserLoginName))) = LOWER(LTRIM(RTRIM(@UserLoginName)))
      AND UsedAt IS NULL;

    DECLARE @Expires DATETIME2 = DATEADD(MINUTE, CASE WHEN ISNULL(@ExpiryMinutes, 0) > 0 THEN @ExpiryMinutes ELSE 30 END, GETDATE());

    INSERT INTO DemoART22.FT_PasswordResetTokens (UserID, UserLoginName, UserName, TokenHash, ExpiresAt)
    VALUES (@UserID, LTRIM(RTRIM(@UserLoginName)), LTRIM(RTRIM(@UserName)), @TokenHash, @Expires);

    SELECT
      CAST(SCOPE_IDENTITY() AS INT) AS TokenID,
      @UserID AS UserID,
      LTRIM(RTRIM(@UserLoginName)) AS UserLoginName,
      LTRIM(RTRIM(@UserName)) AS UserName,
      @Expires AS ExpiresAt;
    RETURN;
  END

  IF (@Action = 'VERIFY_TOKEN')
  BEGIN
    SELECT TOP 1
      TokenID,
      UserID,
      UserLoginName,
      UserName,
      ExpiresAt,
      UsedAt
    FROM DemoART22.FT_PasswordResetTokens
    WHERE TokenHash = @TokenHash
      AND UsedAt IS NULL
      AND ExpiresAt > GETDATE()
    ORDER BY TokenID DESC;
    RETURN;
  END

  IF (@Action = 'MARK_USED')
  BEGIN
    UPDATE DemoART22.FT_PasswordResetTokens
    SET UsedAt = GETDATE()
    WHERE TokenHash = @TokenHash
      AND UsedAt IS NULL;

    SELECT @@ROWCOUNT AS UpdatedRows;
    RETURN;
  END
END
GO
