import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import { searchConsentPatients } from '@/lib/services-server/consent.service';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  const { searchParams } = new URL(req.url);
  const search = searchParams.get('search') || searchParams.get('term') || '';
  const rawMode = (searchParams.get('mode') || 'name').toLowerCase();
  const mode =
    rawMode === 'uhid' || rawMode === 'mobile' || rawMode === 'registration' || rawMode === 'name'
      ? rawMode
      : 'name';
  const satelliteId = Number(searchParams.get('satelliteId') || '0');

  try {
    const patients = await searchConsentPatients({ search, mode, satelliteId });
    return NextResponse.json({ success: true, data: patients });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to search patients.',
      },
      { status: 500 }
    );
  }
}
