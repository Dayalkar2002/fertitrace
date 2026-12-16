import { NextRequest, NextResponse } from 'next/server';
import {
  completePasswordReset,
  verifyResetToken,
} from '@/lib/services-server/forgot-password.service';

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token') || '';
    if (!token.trim()) {
      return NextResponse.json(
        { success: false, valid: false, message: 'Reset token is missing.' },
        { status: 400 }
      );
    }

    const result = await verifyResetToken(token);
    if (!result.valid) {
      return NextResponse.json(
        { success: false, valid: false, message: 'This password reset link is invalid or has expired.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      valid: true,
      email: result.email,
      userName: result.userName,
      expiresAt: result.expiresAt,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        valid: false,
        message: error instanceof Error ? error.message : 'Failed to verify reset token.',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      newPassword?: string;
    };
    const token = String(body.token || '').trim();
    const newPassword = String(body.newPassword || '');

    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Reset token is required.' },
        { status: 400 }
      );
    }
    if (!newPassword.trim()) {
      return NextResponse.json(
        { success: false, message: 'New password is required.' },
        { status: 400 }
      );
    }

    const result = await completePasswordReset(token, newPassword);
    return NextResponse.json({
      success: true,
      message: `Password updated for ${result.email}. You can now sign in with your new password.`,
      data: result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to reset password.';
    const status =
      message.includes('expired') || message.includes('invalid') || message.includes('at least') || message.includes('exceed')
        ? 400
        : 500;
    return NextResponse.json({ success: false, message }, { status });
  }
}
