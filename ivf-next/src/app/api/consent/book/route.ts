import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import {
  clinicProfile,
  consentBooksDir,
  getPatientConsentContext,
  listRecentConsentBooks,
  logConsentDownloadAudit,
  recordConsentBookHistory,
  saveClinicOverrides,
  savePatientParentGuardian,
} from '@/lib/services-server/consent.service';
import { buildConsentBookFromWord, type ConsentFillFields } from '@/lib/consent/word-book';
import { populateConsentCycleData } from '@/lib/services-server/consent-cycle-loader.service';

export const runtime = 'nodejs';
export const maxDuration = 60;

function safePdfFilePath(file: string): { safeName: string; fullPath: string } | null {
  const safeName = path.basename((file || '').trim());
  if (!safeName || safeName !== (file || '').trim() || !safeName.toLowerCase().endsWith('.pdf')) {
    return null;
  }
  const candidates = [
    path.resolve(consentBooksDir()),
    path.resolve(path.join(process.cwd(), 'data', 'consent-books')),
  ];
  for (const dir of candidates) {
    const fullPath = path.resolve(dir, safeName);
    if (fullPath.startsWith(dir + path.sep) && fs.existsSync(fullPath)) {
      return { safeName, fullPath };
    }
  }
  return null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  const { searchParams } = new URL(req.url);
  const action = (searchParams.get('action') || '').trim().toLowerCase();

  if (action === 'recent') {
    return NextResponse.json({ success: true, data: listRecentConsentBooks() });
  }

  const file = searchParams.get('file') || '';
  const resolved = safePdfFilePath(file);
  if (!resolved) {
    return NextResponse.json(
      { success: false, message: 'Consent PDF file not found or invalid.' },
      { status: 404 }
    );
  }

  const isPrint = searchParams.get('print') === '1';
  const isPreview = searchParams.get('preview') === '1' || searchParams.get('inline') === '1';
  const isRaw = searchParams.get('raw') === '1';

  const recent = listRecentConsentBooks().find((b) => b.fileName === resolved.safeName);

  if (!isRaw && isPrint) {
    await logConsentDownloadAudit({
      actionType: 'Print',
      patientId: recent?.patientId || 0,
      uhid: recent?.uhid || '',
      pdfName: resolved.safeName,
      pdfPath: resolved.fullPath,
      consentIds: '',
      formCount: recent?.forms || 0,
      pageCount: recent?.pages || 0,
      userId: user.userId,
      userName: user.userName,
      roleName: user.roleName,
    });

    const rawUrl = `/api/consent/book?file=${encodeURIComponent(resolved.safeName)}&inline=1&raw=1`;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Print Consent Book - ${escapeHtml(resolved.safeName)}</title>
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
    <span><strong>${escapeHtml(recent?.patientName || resolved.safeName)}</strong>${recent?.uhid ? ` · ${escapeHtml(recent.uhid)}` : ''} (${recent?.pages || 0} pages)</span>
    <div class="actions">
      <a class="sec" href="${rawUrl}" download="${escapeHtml(resolved.safeName)}">Download PDF</a>
      <button type="button" onclick="triggerPrint()">Print PDF</button>
    </div>
  </div>
  <iframe id="pdfFrame" src="${rawUrl}"></iframe>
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
</html>`;
    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (!isRaw) {
    await logConsentDownloadAudit({
      actionType: isPreview ? 'Preview' : 'Download',
      patientId: recent?.patientId || 0,
      uhid: recent?.uhid || '',
      pdfName: resolved.safeName,
      pdfPath: resolved.fullPath,
      consentIds: '',
      formCount: recent?.forms || 0,
      pageCount: recent?.pages || 0,
      userId: user.userId,
      userName: user.userName,
      roleName: user.roleName,
    });
  }

  const pdfBuffer = fs.readFileSync(resolved.fullPath);
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${isPreview ? 'inline' : 'attachment'}; filename="${resolved.safeName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  try {
    const body = (await req.json()) as {
      patId?: number;
      satId?: number;
      paths?: string[];
      patientName?: string;
      cycleId?: string;
      patientType?: string;
      strictCycleSelection?: boolean;
      parentGuardian?: string;
      independentCounsellor?: string;
      stampHeader?: boolean;
      returnJson?: boolean;
      consentDate?: string;
    };

    const paths = Array.isArray(body.paths) ? body.paths.map((p) => String(p || '').trim()).filter(Boolean) : [];
    if (!paths.length) {
      return NextResponse.json(
        { success: false, message: 'Select at least one consent form.' },
        { status: 400 }
      );
    }

    const patId = Number(body.patId || 0);
    const satId = Number(body.satId || 0);

    if (patId > 0 && typeof body.parentGuardian === 'string' && body.parentGuardian.trim()) {
      await savePatientParentGuardian(patId, body.parentGuardian.trim());
    }
    if (typeof body.independentCounsellor === 'string' && body.independentCounsellor.trim()) {
      saveClinicOverrides({ independentCounsellor: body.independentCounsellor.trim() });
    }

    const ctx = patId > 0 ? await getPatientConsentContext({ patId, satId }) : null;
    const clinic = ctx?.clinic || clinicProfile();
    const p = ctx?.patient;

    const todayDdMmmYyyy = (() => {
      if (body.consentDate && String(body.consentDate).trim()) return String(body.consentDate).trim();
      const d = new Date();
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${String(d.getDate()).padStart(2, '0')}-${months[d.getMonth()]}-${d.getFullYear()}`;
    })();

    const patientName = (p?.name || body.patientName || 'Patient').trim();
    const uhid = (p?.uhid || (patId > 0 ? `IVF${patId}` : 'UNASSIGNED')).trim();
    const resolvedSatId = Number(p?.satelliteId || satId || 1);
    const cycleNo = String(body.cycleId || '').trim();
    const strictCycleSelection = Boolean(body.strictCycleSelection && cycleNo);
    const rawPatientType = String(body.patientType || '').trim();
    const resolvedPatientType =
      rawPatientType && !/^(ivf|iui|self)$/i.test(rawPatientType)
        ? rawPatientType
        : p?.category || rawPatientType;

    const cycleData =
      patId > 0
        ? await populateConsentCycleData({
            patId,
            satId: resolvedSatId,
            cycleNo,
            strictCycleSelection,
          })
        : null;

    const fields: ConsentFillFields = {
      patientName,
      partnerName: p?.partner || '',
      uhid,
      age: p?.age ? String(p.age) : '',
      dob: p?.dob || '',
      femaleAadhar: p?.aadhar || '',
      maleAadhar: p?.maleAadhar || '',
      mobile: p?.mobile || '',
      email: p?.email || '',
      address: p?.address || '',
      registrationNo: p?.registrationNo || uhid,
      diagnosis: p?.diagnosis || '',
      cycleNo,
      consentDate: todayDdMmmYyyy,
      referredBy: p?.referredBy || clinic.consultant1 || '',
      parentGuardian:
        typeof body.parentGuardian === 'string' && body.parentGuardian.trim()
          ? body.parentGuardian.trim()
          : p?.parentGuardian || '',
      independentCounsellor:
        typeof body.independentCounsellor === 'string' && body.independentCounsellor.trim()
          ? body.independentCounsellor.trim()
          : clinic.independentCounsellor || '',
      doctor: p?.doctor || clinic.doctorConsentForms || clinic.consultant1 || clinic.consultant2 || '',
      partnerAge: p?.partnerAge || '',
      partnerDob: p?.partnerDob || '',
      category: resolvedPatientType,
      patientType: resolvedPatientType,
      strictCycleSelection,
      cycleData,
    };

    const { buffer, pageCount, convertedCount } = await buildConsentBookFromWord(paths, fields, {
      stampHeader: body.stampHeader === true,
    });

    const dir = consentBooksDir();
    const safeUhid = uhid.replace(/[^A-Za-z0-9_-]/g, '') || 'Patient';
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const fileName = `ConsentBook_${safeUhid}_${stamp}.pdf`;
    const fullPath = path.join(dir, fileName);
    try {
      fs.writeFileSync(fullPath, buffer);
    } catch {
      // Non-fatal on ephemeral/read-only environments; PDF is still returned inline
    }

    const bookEntry = {
      id: `${safeUhid}-${stamp}`,
      bookName: fileName,
      patientId: patId,
      patientName,
      uhid,
      fileName,
      generatedOn: new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      forms: convertedCount,
      pages: pageCount,
      createdBy: user.userName || 'Dr. Admin',
    };

    const recentBooks = recordConsentBookHistory(bookEntry);

    await logConsentDownloadAudit({
      actionType: 'Generate',
      patientId: patId,
      uhid,
      pdfName: fileName,
      pdfPath: fullPath,
      consentIds: paths.map((x) => path.basename(x, path.extname(x))).join('; ').slice(0, 500),
      formCount: convertedCount,
      pageCount,
      userId: user.userId,
      userName: user.userName,
      roleName: user.roleName,
    });

    if (body.returnJson) {
      const pdfBase64 = buffer.length <= 3 * 1024 * 1024 ? buffer.toString('base64') : undefined;
      return NextResponse.json({
        success: true,
        data: {
          fileName,
          patientName,
          uhid,
          formsCount: convertedCount,
          pageCount,
          downloadUrl: `/api/consent/book?file=${encodeURIComponent(fileName)}`,
          previewUrl: `/api/consent/book?file=${encodeURIComponent(fileName)}&preview=1`,
          printUrl: `/api/consent/book?file=${encodeURIComponent(fileName)}&print=1`,
          pdfBase64,
          recentBooks,
        },
      });
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Consent-File': fileName,
        'X-Consent-Forms': String(convertedCount),
        'X-Consent-Pages': String(pageCount),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Consent book generation failed.',
      },
      { status: 500 }
    );
  }
}
