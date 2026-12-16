import { Suspense } from 'react';
import { AuthSplitShell } from '@/components/auth-split-shell';
import { ForgotPasswordForm } from '@/components/forgot-password-form';

export default function ForgotPasswordPage() {
  return (
    <AuthSplitShell>
      <Suspense fallback={<div className="py-8 text-center text-xs text-slate-500">Loading…</div>}>
        <ForgotPasswordForm />
      </Suspense>
    </AuthSplitShell>
  );
}
