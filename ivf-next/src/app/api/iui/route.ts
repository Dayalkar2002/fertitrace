import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import * as iuiService from '@/lib/services-server/iui.service';
import { saveUploadedFile } from '@/lib/services-server/media.service';
import { getSpermLocationDetails } from '@/lib/services-server/sperm-id-location.service';

export async function GET(req: NextRequest) {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) return authUnauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || '';
    const patId = Number(searchParams.get('patId') || 0);
    const satId = Number(searchParams.get('satId') || 1);

    if (action === 'lookups') {
      const data = await iuiService.getIuiLookups();
      return NextResponse.json({ success: true, data });
    }

    if (action === 'next-number') {
      const nextNo = await iuiService.getNextIuiCycleNo(patId, satId);
      return NextResponse.json({ success: true, data: { nextNo } });
    }

    if (action === 'blank') {
      const data = await iuiService.createBlankIuiRecord(patId, satId);
      return NextResponse.json({ success: true, data });
    }

    if (action === 'sperm-locations') {
      const spermIdText = searchParams.get('spermIdText') || '';
      const semenType = searchParams.get('semenType') || 'Fresh';
      const currentIuiId = searchParams.get('currentIuiId') || '';
      const excludeFreezingId = searchParams.get('excludeFreezingId') || '';
      const data = await iuiService.getIuiSpermLocations({
        spermIdText,
        semenType,
        patId,
        satId,
        currentIuiId,
        excludeFreezingId,
      });
      return NextResponse.json({ success: true, data });
    }

    if (action === 'location-details') {
      const id = searchParams.get('id') || '';
      const spermType = searchParams.get('spermType') || '';
      const [details, frozenDate] = await Promise.all([
        getSpermLocationDetails(id, spermType),
        iuiService.getIuiSampleFrozenDate(id, spermType),
      ]);
      return NextResponse.json({ success: true, data: { details, frozenDate } });
    }

    if (action === 'hsa-sources') {
      const excludeIuiId = searchParams.get('excludeIuiId') || '';
      const data = await iuiService.getPatientHsaAnalyses(patId, satId, excludeIuiId);
      return NextResponse.json({ success: true, data });
    }

    if (action === 'drugs') {
      const data = await iuiService.listOutcomeDrugs();
      return NextResponse.json({ success: true, data });
    }

    const data = await iuiService.listIuiCycles(patId, satId, user.userId || 0);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) return authUnauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || '';
    const contentType = req.headers.get('content-type') || '';

    if (action === 'upload-micro' || contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file || file.size === 0) {
        return NextResponse.json({ success: false, message: 'No image file provided.' }, { status: 400 });
      }
      const prefix = String(formData.get('prefix') || 'HSA_Micro').replace(/[^a-zA-Z0-9_]/g, '');
      const patId = String(formData.get('patId') || '0').replace(/\D/g, '');
      const iuiId = String(formData.get('iuiId') || 'new').replace(/[^a-zA-Z0-9_-]/g, '');
      const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
      const ext = extMatch ? extMatch[0].toLowerCase() : '.png';
      const named = `${prefix}_${patId}_${iuiId}_${Date.now()}${ext}`;
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await saveUploadedFile(buffer, named);
      return NextResponse.json({ success: true, data: saved });
    }

    const body = await req.json();

    if (action === 'unlock' || body.action === 'unlock' || action === 'lock' || body.action === 'lock') {
      const lock = action === 'lock' || body.action === 'lock';
      await iuiService.unlockOrLockIuiCycle(
        Number(body.patId || 0),
        String(body.cycleId || ''),
        String(body.patName || ''),
        lock,
        user.userId || 0
      );
      return NextResponse.json({
        success: true,
        message: lock ? 'IUI cycle locked successfully.' : 'IUI cycle unlocked successfully.',
      });
    }

    if (action === 'save-analysis') {
      await iuiService.saveIuiAnalysisOnly(body);
      return NextResponse.json({
        success: true,
        message: `${body.isSecond ? '2nd' : '1st'} IUI analysis saved.`,
      });
    }

    if (action === 'delete-follicle') {
      await iuiService.deleteIuiFollicularRow(
        Number(body.patId || 0),
        Number(body.satId || 1),
        String(body.iuiId || ''),
        String(body.iuiIdOff || ''),
        body.row
      );
      return NextResponse.json({ success: true, message: 'Follicular row deleted.' });
    }

    if (action === 'save-drug') {
      const data = await iuiService.saveOutcomeDrug(body.drugAction || 'insert', body.item || {});
      return NextResponse.json({ success: true, data });
    }

    const mode = (body.mode === 'update' || body.mode === 'delete' ? body.mode : 'insert') as
      | 'insert'
      | 'update'
      | 'delete';
    const res = await iuiService.saveIuiFullRecord(mode, body.record);
    return NextResponse.json({
      success: true,
      message: res.message,
      data: { iuiId: res.iuiId },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Failed to save IUI record.' },
      { status: 500 }
    );
  }
}
