import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import {
  clinicProfile,
  saveClinicOverrides,
  savePatientParentGuardian,
} from '@/lib/services-server/consent.service';
import { findGotenbergUrl, findSoffice } from '@/lib/consent/word-book';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  const sofficePath = process.env.FORCE_GOTENBERG === 'true' ? '' : findSoffice();

  return NextResponse.json({
    success: true,
    data: {
      ...clinicProfile(),
      sofficePath,
      gotenbergConfigured: Boolean(findGotenbergUrl()),
    },
  });
}

export async function POST(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  try {
    const body = (await req.json()) as {
      action?: string;
      patId?: number;
      parentGuardian?: string;
      independentCounsellor?: string;
      overrides?: Record<string, string>;
      [key: string]: unknown;
    };

    const action = String(body.action || 'saveclinic').toLowerCase();

    if (action === 'saveparentguardian') {
      const patId = Number(body.patId || 0);
      if (patId <= 0) {
        return NextResponse.json(
          { success: false, message: 'Valid patient ID is required.' },
          { status: 400 }
        );
      }
      const ok = await savePatientParentGuardian(patId, String(body.parentGuardian || '').trim());
      return NextResponse.json({
        success: ok,
        message: ok
          ? 'Parent / Guardian saved to patient record.'
          : 'Could not persist Parent / Guardian to SQL column (using current form value).',
      });
    }

    if (action === 'saveindependentcounsellor') {
      const clinic = saveClinicOverrides({
        independentCounsellor: String(body.independentCounsellor || '').trim(),
      });
      return NextResponse.json({
        success: true,
        data: clinic,
        message: 'Independent Counsellor saved.',
      });
    }

    // Default: saveclinic
    const payload = (body.overrides && typeof body.overrides === 'object' ? body.overrides : body) as Record<
      string,
      unknown
    >;
    const normalized: Record<string, string> = {};
    const keys = [
      'name',
      'address',
      'consultant1',
      'consultant2',
      'consultant1Reg',
      'consultant2Reg',
      'consultantAddress',
      'consultantReg',
      'facilityType',
      'artRegNo',
      'pcpndtRegNo',
      'witnessName',
      'witnessAddress',
      'doctorConsentForms',
      'independentCounsellor',
    ];
    for (const k of keys) {
      if (typeof payload[k] === 'string') {
        normalized[k] = payload[k] as string;
      }
    }

    const updated = saveClinicOverrides(normalized);
    return NextResponse.json({
      success: true,
      data: updated,
      message: 'Clinic & merge overrides saved.',
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to save clinic settings.',
      },
      { status: 500 }
    );
  }
}
