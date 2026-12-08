import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import { executeDRL } from '@/lib/db/spExecutor';
import { isDbConfigured } from '@/lib/db/pool';

/** Same lock SMART uses on ART and IUI summary: spUpdateCycle query 1, @Lock = 1. */
export async function POST(req: NextRequest) {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) return authUnauthorizedResponse();

    const body = await req.json();
    const patId = Number(body.patId || 0);
    const cycleId = String(body.cycleId || '').trim();
    const patName = String(body.patName || '').trim();

    if (!patId || !cycleId) {
      return NextResponse.json({ success: false, message: 'Select a record before locking.' }, { status: 400 });
    }

    if (isDbConfigured()) {
      await executeDRL('spUpdateCycle', [
        { name: '@QueryIndex', value: 1 },
        { name: '@Patid', value: patId },
        { name: '@CycleId', value: cycleId },
        { name: '@PatName', value: patName },
        { name: '@Lock', value: 1 },
        { name: '@Updatedby', value: user.userId || 0 },
      ]);
    }

    return NextResponse.json({
      success: true,
      message: isDbConfigured() ? 'Cycle locked.' : 'Cycle locked (demo — database is not configured).',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lock failed.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
