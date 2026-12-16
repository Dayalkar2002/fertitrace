import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import * as smartReports from '@/lib/services-server/smart-reports.service';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  try {
    const { searchParams } = new URL(req.url);
    const patId = Number(searchParams.get('patId') || 0);
    const satId = Number(searchParams.get('satId') || 0);
    const freezingId = (searchParams.get('freezingId') || '').trim();

    if (!patId) {
      return NextResponse.json({ success: false, message: 'Patient is required.' }, { status: 400 });
    }

    if (freezingId && freezingId !== '0') {
      const data = await smartReports.loadSemenSelfFreezeReport(patId, satId, freezingId);
      return NextResponse.json({ success: true, data });
    }

    const options = await smartReports.listSemenSelfFreezeOptions(patId, satId);
    return NextResponse.json({ success: true, data: options });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Failed to load Semen Self Freeze report.' },
      { status: 500 }
    );
  }
}
