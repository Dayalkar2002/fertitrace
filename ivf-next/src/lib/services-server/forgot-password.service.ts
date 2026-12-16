import crypto from 'node:crypto';
import { getPool, isDbConfigured } from '@/lib/db/pool';
import { executeDML, executeDRL, type ProcedureParameter } from '@/lib/db/spExecutor';
import { sendTransactionalEmail } from '@/lib/services-server/communication.service';

const FORGOT_SP = 'DemoART22.spFT_ForgotPassword';
const USER_MASTER_SP = 'dbo.spUserMaster';

const PERMISSION_KEYS = [
  'AppointMentSchedule',
  'BT',
  'Cycle',
  'DoctorMaster',
  'ET',
  'ICSI',
  'IUI',
  'IVF',
  'Master',
  'Media',
  'OutComeDrugMaster',
  'PatientMaster',
  'RptConsentForms',
  'RptEmbryosPictures',
  'RptHSASummary',
  'RptIUISummary',
  'RptIVFSummary',
  'SatelliteMaster',
  'UserMaster',
] as const;

interface UserMasterDetails {
  userId: number;
  userName: string;
  userLoginName: string;
  userRitId: number;
  allowedRegion: string;
  permissions: Record<string, boolean>;
}

let schemaEnsured = false;

async function ensureForgotPasswordSchema(): Promise<void> {
  if (schemaEnsured || !isDbConfigured()) return;
  const pool = await getPool();
  await pool.request().query(`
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
  `);
  await pool.request().query(`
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

        SELECT CAST(SCOPE_IDENTITY() AS INT) AS TokenID, @UserID AS UserID, LTRIM(RTRIM(@UserLoginName)) AS UserLoginName, LTRIM(RTRIM(@UserName)) AS UserName, @Expires AS ExpiresAt;
        RETURN;
      END

      IF (@Action = 'VERIFY_TOKEN')
      BEGIN
        SELECT TOP 1 TokenID, UserID, UserLoginName, UserName, ExpiresAt, UsedAt
        FROM DemoART22.FT_PasswordResetTokens
        WHERE TokenHash = @TokenHash AND UsedAt IS NULL AND ExpiresAt > GETDATE()
        ORDER BY TokenID DESC;
        RETURN;
      END

      IF (@Action = 'MARK_USED')
      BEGIN
        UPDATE DemoART22.FT_PasswordResetTokens SET UsedAt = GETDATE() WHERE TokenHash = @TokenHash AND UsedAt IS NULL;
        SELECT @@ROWCOUNT AS UpdatedRows;
        RETURN;
      END
    END
  `);
  schemaEnsured = true;
}

function buildUserMasterParams(
  queryIndex: number,
  overrides: Partial<{
    userId: number;
    userName: string;
    userLoginName: string;
    userPassword: string;
    userRitId: number;
    allowedRegion: string;
    permissions: Record<string, boolean>;
  }> = {}
): ProcedureParameter[] {
  const perms = overrides.permissions ?? {};
  return [
    { name: '@UserID', value: overrides.userId ?? 0 },
    { name: '@UserName', value: overrides.userName ?? '' },
    { name: '@UserLoginName', value: overrides.userLoginName ?? '' },
    { name: '@UserPassword', value: overrides.userPassword ?? '' },
    { name: '@UserRitID', value: overrides.userRitId ?? 0 },
    ...PERMISSION_KEYS.map((key) => ({ name: `@${key}`, value: Boolean(perms[key]) })),
    { name: '@QueryIndex', value: queryIndex },
    { name: '@AllowedRegion', value: overrides.allowedRegion ?? 'IND' },
  ];
}

function parseUserMasterDetails(
  userRow: Record<string, unknown>,
  permRows: Record<string, unknown>[] = []
): UserMasterDetails {
  const permissions: Record<string, boolean> = {};
  for (const row of permRows) {
    const uiName = String(row.UIName ?? row.FormName ?? '').trim();
    if (uiName) {
      permissions[uiName] = Boolean(row.InsertOperation);
    }
  }
  return {
    userId: Number(userRow.UserID ?? userRow.UserId ?? 0),
    userName: String(userRow.UserName ?? '').trim(),
    userLoginName: String(userRow.UserLoginName ?? '').trim(),
    userRitId: Number(userRow.UserRitID ?? 1),
    allowedRegion: String(userRow.AllowedRegion ?? 'IND').trim() || 'IND',
    permissions,
  };
}

async function getUserDetailsById(userId: number): Promise<UserMasterDetails | null> {
  const res = await executeDRL<Record<string, unknown>>(
    USER_MASTER_SP,
    buildUserMasterParams(3, { userId })
  );
  const userRow = res.recordsets?.[0]?.[0];
  if (!userRow) return null;
  const permRows = res.recordsets?.[1] ?? [];
  return parseUserMasterDetails(userRow, permRows);
}

/**
 * Resolves a FERTITRACE user by login email using `dbo.spUserMaster`.
 * Checks non-admin list (`@QueryIndex=1`) first, then probes `@QueryIndex=3` for admin (`UserRitID = 1`) accounts.
 */
async function findUserByEmail(email: string): Promise<UserMasterDetails | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;

  const listRes = await executeDRL<Record<string, unknown>>(
    USER_MASTER_SP,
    buildUserMasterParams(1)
  );
  const matched = (listRes.recordset || []).find(
    (row) => String(row.UserLoginName ?? '').trim().toLowerCase() === target
  );
  if (matched) {
    return getUserDetailsById(Number(matched.UserID));
  }

  for (let start = 1; start <= 60; start += 10) {
    const batch = Array.from({ length: 10 }, (_, idx) => start + idx);
    const results = await Promise.all(batch.map((uid) => getUserDetailsById(uid).catch(() => null)));
    const hit = results.find((u) => u && u.userLoginName.toLowerCase() === target);
    if (hit) return hit;
  }

  return null;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export async function requestPasswordReset(
  emailInput: string,
  origin: string
): Promise<{ email: string; userName: string; expiresAt: string }> {
  if (!isDbConfigured()) {
    throw new Error('SQL Server database is not configured.');
  }

  const email = emailInput.trim();
  if (!email || !email.includes('@')) {
    throw new Error('Please enter a valid registered email address.');
  }

  await ensureForgotPasswordSchema();

  const user = await findUserByEmail(email);
  if (!user) {
    throw new Error(`No FERTITRACE account found for "${email}".`);
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);

  const spRes = await executeDML<Record<string, unknown>>(FORGOT_SP, [
    { name: '@Action', value: 'CREATE_TOKEN' },
    { name: '@UserID', value: user.userId },
    { name: '@UserLoginName', value: user.userLoginName },
    { name: '@UserName', value: user.userName || user.userLoginName },
    { name: '@TokenHash', value: tokenHash },
    { name: '@ExpiryMinutes', value: 30 },
  ]);

  const createdRow = spRes.recordset?.[0];
  const expiresAt = createdRow?.ExpiresAt
    ? new Date(String(createdRow.ExpiresAt)).toISOString()
    : new Date(Date.now() + 30 * 60 * 1000).toISOString();

  const base = origin.replace(/\/$/, '');
  const resetLink = `${base}/forgot-password?token=${encodeURIComponent(rawToken)}`;

  const subject = 'FERTITRACE — Password Reset Link';
  const text = [
    `Hello ${user.userName || user.userLoginName},`,
    '',
    'We received a request to reset your FERTITRACE password.',
    `Use this link to set a new password (valid for 30 minutes):`,
    resetLink,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; font-size: 14px; color: #1e293b; line-height: 1.6; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <div style="border-bottom: 2px solid #6345A6; padding-bottom: 12px; margin-bottom: 18px;">
        <h2 style="margin: 0; color: #6345A6; font-size: 20px;">FERTITRACE Password Reset</h2>
        <p style="margin: 4px 0 0 0; color: #64748b; font-size: 12px;">IVF Laboratory Management System</p>
      </div>
      <p style="margin: 0 0 12px 0;">Hello <strong>${user.userName || user.userLoginName}</strong>,</p>
      <p style="margin: 0 0 18px 0;">Click the button below to change your FERTITRACE login password for <strong>${user.userLoginName}</strong>. This link expires in 30 minutes.</p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${resetLink}" style="display: inline-block; background: linear-gradient(90deg, #6345A6, #7c3aed); color: #ffffff; text-decoration: none; font-weight: bold; font-size: 14px; padding: 12px 26px; border-radius: 8px;">
          Reset Password
        </a>
      </div>
      <p style="margin: 0 0 8px 0; font-size: 12px; color: #64748b;">Or copy and open this link in your browser:</p>
      <p style="margin: 0 0 18px 0; font-size: 12px; word-break: break-all; background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0;">
        <a href="${resetLink}" style="color: #6345A6;">${resetLink}</a>
      </p>
      <div style="font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 12px;">
        If you did not request a password reset, please ignore this message.
      </div>
    </div>
  `;

  const sent = await sendTransactionalEmail({
    to: user.userLoginName,
    subject,
    text,
    html,
  });

  if (!sent) {
    throw new Error('SMTP email transporter is not configured.');
  }

  return {
    email: user.userLoginName,
    userName: user.userName || user.userLoginName,
    expiresAt,
  };
}

export async function verifyResetToken(rawToken: string): Promise<{
  valid: boolean;
  userId?: number;
  email?: string;
  userName?: string;
  expiresAt?: string;
}> {
  if (!isDbConfigured() || !rawToken.trim()) {
    return { valid: false };
  }

  await ensureForgotPasswordSchema();

  const spRes = await executeDRL<Record<string, unknown>>(FORGOT_SP, [
    { name: '@Action', value: 'VERIFY_TOKEN' },
    { name: '@TokenHash', value: hashToken(rawToken) },
  ]);

  const row = spRes.recordset?.[0];
  if (!row) {
    return { valid: false };
  }

  return {
    valid: true,
    userId: Number(row.UserID),
    email: String(row.UserLoginName ?? '').trim(),
    userName: String(row.UserName ?? '').trim(),
    expiresAt: row.ExpiresAt ? new Date(String(row.ExpiresAt)).toISOString() : undefined,
  };
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string
): Promise<{ email: string; userName: string }> {
  if (!isDbConfigured()) {
    throw new Error('SQL Server database is not configured.');
  }

  const trimmed = newPassword.trim();
  if (trimmed.length < 4) {
    throw new Error('New password must be at least 4 characters long.');
  }
  if (trimmed.length > 50) {
    throw new Error('Password cannot exceed 50 characters.');
  }

  const verified = await verifyResetToken(rawToken);
  if (!verified.valid || !verified.userId) {
    throw new Error('This password reset link is invalid or has expired.');
  }

  const user = await getUserDetailsById(verified.userId);
  if (!user) {
    throw new Error('User record could not be loaded.');
  }

  await executeDML(
    USER_MASTER_SP,
    buildUserMasterParams(12, {
      userId: user.userId,
      userName: user.userName || user.userLoginName,
      userLoginName: user.userLoginName,
      userPassword: trimmed,
      userRitId: user.userRitId,
      allowedRegion: user.allowedRegion,
      permissions: user.permissions,
    })
  );

  await executeDML(FORGOT_SP, [
    { name: '@Action', value: 'MARK_USED' },
    { name: '@TokenHash', value: hashToken(rawToken) },
  ]);

  return {
    email: user.userLoginName,
    userName: user.userName || user.userLoginName,
  };
}
