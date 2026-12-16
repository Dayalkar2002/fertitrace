import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import * as iuiService from '@/lib/services-server/iui.service';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ iuiId: string }> }
) {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) return authUnauthorizedResponse();

    const { iuiId } = await params;
    const { searchParams } = new URL(req.url);
    const patId = Number(searchParams.get('patId') || 0);
    const satId = Number(searchParams.get('satId') || 1);
    const iuiOId = Number(searchParams.get('iuiOId') || 0);

    const data = await iuiService.loadIuiFullRecord(patId, satId, decodeURIComponent(iuiId), iuiOId);
    if (!data) {
      return NextResponse.json({ success: false, message: 'IUI record not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Failed to load IUI record.' },
      { status: 500 }
    );
  }
}
