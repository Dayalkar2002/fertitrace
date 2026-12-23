import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import * as smartReports from '@/lib/services-server/smart-reports.service';
import type { PassbookKind } from '@/lib/types/reports';

const VALID_KINDS = new Set<PassbookKind>([
  'semen-self',
  'semen-donor',
  'oocytes',
  'embryos-self',
  'embryos-recipient',
  'oocytes-passbook',
]);

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  try {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode') || 'report';
    const patId = Number(searchParams.get('patId') || -1);
    const satId = Number(searchParams.get('satId') || 0);

    if (mode === 'patients') {
      const patients = await smartReports.getQrPatientOptions(patId > 0 ? patId : 0, satId);
      return NextResponse.json({ success: true, data: patients });
    }

    if (mode === 'samples') {
      const scope = searchParams.get('scope') === 'all' ? 'all' : 'self';
      const samples = await smartReports.listSemenSelfSamples(
        patId > 0 ? patId : 0,
        satId,
        scope
      );
      return NextResponse.json({ success: true, data: samples });
    }

    if (mode === 'donor-lookups') {
      const lookups = await smartReports.getDonorPassbookLookups();
      return NextResponse.json({ success: true, data: lookups });
    }

    if (mode === 'donor-blood-groups') {
      const donorLabId = Number(searchParams.get('donorLabId') || -1);
      const groups = await smartReports.getDonorBloodGroupsForLab(donorLabId);
      return NextResponse.json({ success: true, data: groups });
    }

    const kind = (searchParams.get('kind') || 'semen-self') as PassbookKind;
    if (!VALID_KINDS.has(kind)) {
      return NextResponse.json({ success: false, message: 'Invalid passbook kind.' }, { status: 400 });
    }

    const fromDate = searchParams.get('fromDate') || undefined;
    const toDate = searchParams.get('toDate') || undefined;
    const donorLabId = Number(searchParams.get('donorLabId') || -1);
    const bloodGroup = searchParams.get('bloodGroup') || 'ALL';

    const rows = await smartReports.runPassbookReport({
      kind,
      patId,
      satId,
      fromDate,
      toDate,
      donorLabId,
      bloodGroup,
    });

    return NextResponse.json({ success: true, data: rows });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Failed to load passbook report.' },
      { status: 500 }
    );
  }
}
