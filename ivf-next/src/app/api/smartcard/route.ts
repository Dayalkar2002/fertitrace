import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, authUnauthorizedResponse } from '@/lib/auth/verify-auth';
import {
  bindWhiteCardRfid,
  listSmartCardsAndLogs,
  logTapOrStatus,
  lookupSmartCardByScan,
  saveSmartCard,
  verifyAndRecordPrint,
  type SmartCardDbRecord,
} from '@/lib/services-server/smartcard.service';

export async function GET(req: NextRequest) {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) return authUnauthorizedResponse();

    const { searchParams } = new URL(req.url);
    const scan = searchParams.get('scan');
    if (scan !== null) {
      const lookup = await lookupSmartCardByScan(scan);
      return NextResponse.json({
        success: lookup.found,
        ...lookup,
      });
    }

    const data = await listSmartCardsAndLogs();
    return NextResponse.json({ success: true, ...data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Smart Card records.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) return authUnauthorizedResponse();

    const body = await req.json();
    const action = String(body.action || '').trim();

    switch (action) {
      case 'upsert': {
        const card = body.card as SmartCardDbRecord | undefined;
        if (!card || !card.id || !card.holderName) {
          return NextResponse.json(
            { success: false, message: 'Valid card payload is required.' },
            { status: 400 }
          );
        }
        const res = await saveSmartCard(card);
        if (!res.ok) {
          return NextResponse.json({ success: false, message: res.message }, { status: 400 });
        }
        return NextResponse.json({ success: true, ...res });
      }

      case 'bind-rfid': {
        const cardId = String(body.cardId || '').trim();
        const rfidUid = String(body.rfidUid || '').trim();
        const fallbackCard = body.card as SmartCardDbRecord | undefined;
        if (!cardId || !rfidUid) {
          return NextResponse.json(
            { success: false, message: 'Both cardId and tapped rfidUid are required.' },
            { status: 400 }
          );
        }
        const res = await bindWhiteCardRfid({ cardId, rfidUid, fallbackCard });
        if (!res.ok) {
          return NextResponse.json({ success: false, message: res.message }, { status: 400 });
        }
        return NextResponse.json({ success: true, ...res });
      }

      case 'lookup': {
        const scanCode = String(body.scanCode || '').trim();
        const res = await lookupSmartCardByScan(scanCode);
        if (!res.found) {
          return NextResponse.json({ success: false, ...res }, { status: 404 });
        }
        return NextResponse.json({ success: true, ...res });
      }

      case 'verify-print': {
        const cardId = String(body.cardId || '').trim();
        if (!cardId) {
          return NextResponse.json(
            { success: false, allowed: false, message: 'Card ID is required.' },
            { status: 400 }
          );
        }
        const res = await verifyAndRecordPrint(cardId);
        if (!res.allowed) {
          return NextResponse.json({ success: false, ...res }, { status: 400 });
        }
        return NextResponse.json({ success: true, ...res });
      }

      case 'tap-log': {
        const res = await logTapOrStatus(body);
        return NextResponse.json({ success: true, ...res });
      }

      default:
        return NextResponse.json(
          { success: false, message: `Unsupported smartcard action: ${action}` },
          { status: 400 }
        );
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Smart Card API operation failed.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
