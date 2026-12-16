import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import { isDbConfigured } from '@/lib/db/pool';
import { getEmbryoPicturesReportData } from '@/lib/services-server/media.service';
import { listPictureCycles } from '@/lib/services-server/smart-reports.service';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) return authUnauthorizedResponse();

  try {
    const { searchParams } = new URL(req.url);
    const patId = Number(searchParams.get('patId') || 0);
    const satId = Number(searchParams.get('satId') || 0);
    const cycId = (searchParams.get('cycId') || '').trim();

    if (!patId) {
      return NextResponse.json({ success: false, message: 'Patient is required.' }, { status: 400 });
    }

    if (cycId) {
      if (!isDbConfigured()) {
        return NextResponse.json({
          success: true,
          data: {
            patient: {
              patId,
              patName: 'Farah Mohammed Khan',
              uhid: 'PT-004',
              patAge: 37,
              husbandName: 'Mohammed Shaikh',
              satName: 'Mumbai Main Center',
            },
            cycle: { cycId },
            pictures: [
              {
                mediaId: 1,
                fileName: 'Day 5 Blastocyst 4AA',
                mediaFile: 'demo-blastocyst.png',
                catId: 7,
                catName: 'Blastocysts',
                dateOfCreation: '2026-09-13',
                url: '/images/hsa/default_semen_micrograph.png',
              },
            ],
          },
        });
      }
      const reportData = await getEmbryoPicturesReportData(cycId, patId, satId);
      return NextResponse.json({ success: true, data: reportData });
    }

    const cycles = await listPictureCycles(patId, satId);
    return NextResponse.json({ success: true, data: cycles });
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : 'Failed to load pictures report.' },
      { status: 500 }
    );
  }
}
