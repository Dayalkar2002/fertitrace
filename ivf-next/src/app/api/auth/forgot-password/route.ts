import { NextRequest, NextResponse } from 'next/server';
import { requestPasswordReset } from '@/lib/services-server/forgot-password.service';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { email?: string };
    const email = String(body.email || '').trim();

    if (!email) {
      return NextResponse.json(
        { success: false, message: 'Email ID is required.' },
        { status: 400 }
      );
    }

    const hostHeader = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const protoHeader = req.headers.get('x-forwarded-proto') || 'http';
    const origin = hostHeader ? `${protoHeader}://${hostHeader}` : req.nextUrl.origin;

    const result = await requestPasswordReset(email, origin);
    return NextResponse.json({
      success: true,
      message: `Password reset link sent to ${result.email}. Please check your inbox.`,
      data: result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to process forgot password request.';
    const status = message.includes('No FERTITRACE account') || message.includes('valid') ? 404 : 500;
    return NextResponse.json({ success: false, message }, { status });
  }
}
