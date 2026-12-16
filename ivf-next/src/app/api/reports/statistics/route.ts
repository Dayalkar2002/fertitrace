import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import * as smartReports from '@/lib/services-server/smart-reports.service';
import type { StatisticsKind } from '@/lib/types/reports';

const VALID_STATS = new Set<StatisticsKind>(['fresh-cycles', 'frozen-cycles', 'ratios']);

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  try {
    const { searchParams } = new URL(req.url);
    const kind = (searchParams.get('kind') || 'fresh-cycles') as StatisticsKind;
    if (!VALID_STATS.has(kind)) {
      return NextResponse.json({ success: false, message: 'Invalid statistics kind.' }, { status: 400 });
    }
    const fromDate = searchParams.get('fromDate') || '';
    const toDate = searchParams.get('toDate') || '';
    const satId = Number(searchParams.get('satId') || 0);

    const data = await smartReports.loadStatisticsReport({
      kind,
      fromDate,
      toDate,
      satId,
    });
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Failed to load statistics report.' },
      { status: 500 }
    );
  }
}
