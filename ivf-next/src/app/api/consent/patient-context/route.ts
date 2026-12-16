import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import { getPatientConsentContext } from '@/lib/services-server/consent.service';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  const { searchParams } = new URL(req.url);
  const patId = Number(searchParams.get('patId') || '0');
  const satId = Number(searchParams.get('satId') || '1') || 1;

  if (!patId || patId <= 0) {
    return NextResponse.json(
      { success: false, message: 'patId is required.' },
      { status: 400 }
    );
  }

  try {
    const data = await getPatientConsentContext({ patId, satId });
    if (!data) {
      return NextResponse.json(
        { success: false, message: 'Patient not found.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, data });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to load patient consent context.',
      },
      { status: 500 }
    );
  }
}
