import { Suspense } from 'react';
import { IuiList } from '@/components/iui-list';

export default function IuiListPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading IUI list…</p>}>
      <IuiList />
    </Suspense>
  );
}
