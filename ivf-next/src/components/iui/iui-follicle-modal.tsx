'use client';

import { useEffect, useState } from 'react';
import { composeFollicleSizes, parseFollicleReadingsFromRow } from '@/lib/iui-flow';
import type { IuiFollicleReading, IuiFollicularStudyRow } from '@/lib/types/iui';

interface IuiFollicleModalProps {
  isOpen: boolean;
  editingRow: IuiFollicularStudyRow | null;
  onClose: () => void;
  onSubmit: (row: IuiFollicularStudyRow) => void;
}

const today = () => new Date().toISOString().slice(0, 10);

export function IuiFollicleModal({
  isOpen,
  editingRow,
  onClose,
  onSubmit,
}: IuiFollicleModalProps) {
  const [date, setDate] = useState(today());
  const [day, setDay] = useState('0');
  const [endoThickness, setEndoThickness] = useState('0');
  const [cxMucus, setCxMucus] = useState('');
  const [ltOvaryFollicle, setLtOvaryFollicle] = useState('0');
  const [rtOvaryFollicle, setRtOvaryFollicle] = useState('0');
  const [remark, setRemark] = useState('');
  const [readings, setReadings] = useState<IuiFollicleReading[]>([]);
  const [newLt1, setNewLt1] = useState('');
  const [newLt2, setNewLt2] = useState('');
  const [newRt1, setNewRt1] = useState('');
  const [newRt2, setNewRt2] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingRow) {
      setDate(editingRow.date || today());
      setDay(String(editingRow.day ?? 0));
      setEndoThickness(String(editingRow.endoThickness ?? 0));
      setCxMucus(editingRow.cxMucus || '');
      setLtOvaryFollicle(String(editingRow.ltOvaryFollicle ?? 0));
      setRtOvaryFollicle(String(editingRow.rtOvaryFollicle ?? 0));
      setRemark(editingRow.remark || '');
      setReadings(parseFollicleReadingsFromRow(editingRow.ltRd, editingRow.rtRd));
    } else {
      setDate(today());
      setDay('0');
      setEndoThickness('0');
      setCxMucus('');
      setLtOvaryFollicle('0');
      setRtOvaryFollicle('0');
      setRemark('');
      setReadings([]);
    }
    setNewLt1('');
    setNewLt2('');
    setNewRt1('');
    setNewRt2('');
  }, [isOpen, editingRow]);

  if (!isOpen) return null;

  function parseMeasure(raw: string): number | null {
    const t = raw.trim();
    if (!t) return 0;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  function handleAddReading() {
    const lt1 = parseMeasure(newLt1);
    const lt2 = parseMeasure(newLt2);
    const rt1 = parseMeasure(newRt1);
    const rt2 = parseMeasure(newRt2);
    if (lt1 === null || lt2 === null || rt1 === null || rt2 === null) {
      setError('Enter numeric values for left and right follicle readings. Leave a box blank for 0.');
      return;
    }
    setError('');
    setReadings((prev) => [
      ...prev,
      {
        ltRd1: String(lt1),
        ltRd2: String(lt2),
        ltAvg: (lt1 + lt2) / 2,
        rtRd1: String(rt1),
        rtRd2: String(rt2),
        rtAvg: (rt1 + rt2) / 2,
      },
    ]);
    setNewLt1('');
    setNewLt2('');
    setNewRt1('');
    setNewRt2('');
  }

  function handleSave() {
    let finalReadings = [...readings];
    // Auto-harvest pending reading inputs if user clicked Submit directly (matches AutoHarvestFollicleReadings)
    if (finalReadings.length === 0) {
      const l1 = parseFloat(newLt1.trim()) || 0;
      const l2 = parseFloat(newLt2.trim()) || 0;
      const r1 = parseFloat(newRt1.trim()) || 0;
      const r2 = parseFloat(newRt2.trim()) || 0;
      if (l1 > 0 || l2 > 0 || r1 > 0 || r2 > 0) {
        finalReadings = [
          {
            ltRd1: String(l1),
            ltRd2: String(l2),
            ltAvg: (l1 + l2) / 2,
            rtRd1: String(r1),
            rtRd2: String(r2),
            rtAvg: (r1 + r2) / 2,
          },
        ];
      }
    }

    onSubmit({
      iuifsId: editingRow?.iuifsId ?? 0,
      date: date || today(),
      day: Number(day) || 0,
      endoThickness: Number(endoThickness) || 0,
      cxMucus: cxMucus.trim(),
      ltRd: composeFollicleSizes(finalReadings, 'lt'),
      rtRd: composeFollicleSizes(finalReadings, 'rt'),
      ltOvaryFollicle: Number(ltOvaryFollicle) || 0,
      rtOvaryFollicle: Number(rtOvaryFollicle) || 0,
      remark: remark.trim(),
      flag: editingRow ? editingRow.flag : '0',
    });
  }

  const inputCls = 'mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800';
  const cellInputCls = 'h-8 w-20 rounded border border-slate-300 bg-white px-2 text-center text-xs text-slate-800';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-slate-900 to-indigo-950 px-5 py-3 text-white">
          <h3 className="text-sm font-bold uppercase tracking-wide">
            Follicular Study With Stimulation {editingRow ? '(Edit Entry)' : '(Add New)'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/25"
          >
            ✕ Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="text-xs font-semibold text-slate-600">
              Date
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Day
              <input type="number" value={day} onChange={(e) => setDay(e.target.value)} className={inputCls} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Endometrial Thickness (mm)
              <input
                type="number"
                step="0.1"
                value={endoThickness}
                onChange={(e) => setEndoThickness(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              CX Mucus
              <input value={cxMucus} onChange={(e) => setCxMucus(e.target.value)} className={inputCls} />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              (Lt.) Ovary Follicle
              <input
                type="number"
                step="0.1"
                value={ltOvaryFollicle}
                onChange={(e) => setLtOvaryFollicle(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              (Rt.) Ovary Follicle
              <input
                type="number"
                step="0.1"
                value={rtOvaryFollicle}
                onChange={(e) => setRtOvaryFollicle(e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="col-span-2 text-xs font-semibold text-slate-600">
              Remark
              <textarea
                rows={2}
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="e.g. Inj. HCG 10000 IU..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
              />
            </label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-left font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Lt Rd 1</th>
                  <th className="px-3 py-2">Lt Rd 2</th>
                  <th className="px-3 py-2">Lt Avg</th>
                  <th className="px-3 py-2">Rt Rd 1</th>
                  <th className="px-3 py-2">Rt Rd 2</th>
                  <th className="px-3 py-2">Rt Avg</th>
                  <th className="px-3 py-2 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {readings.map((r, idx) => (
                  <tr key={idx} className="border-t border-slate-100">
                    <td className="px-3 py-2">{r.ltRd1}</td>
                    <td className="px-3 py-2">{r.ltRd2}</td>
                    <td className="px-3 py-2 font-semibold text-slate-700">{r.ltAvg}</td>
                    <td className="px-3 py-2">{r.rtRd1}</td>
                    <td className="px-3 py-2">{r.rtRd2}</td>
                    <td className="px-3 py-2 font-semibold text-slate-700">{r.rtAvg}</td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setReadings((prev) => prev.filter((_, i) => i !== idx))}
                        className="font-semibold text-red-600 hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
                {readings.length === 0 && (
                  <tr className="border-t border-slate-100">
                    <td colSpan={7} className="px-3 py-3 text-center text-slate-400">
                      No follicle reading pairs added yet. Enter values below and click Add.
                    </td>
                  </tr>
                )}
                <tr className="border-t border-slate-200 bg-slate-50">
                  <td className="px-2 py-2">
                    <input
                      value={newLt1}
                      onChange={(e) => setNewLt1(e.target.value)}
                      placeholder="0"
                      className={cellInputCls}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={newLt2}
                      onChange={(e) => setNewLt2(e.target.value)}
                      placeholder="0"
                      className={cellInputCls}
                    />
                  </td>
                  <td className="px-3 py-2 text-slate-500">
                    {(((parseFloat(newLt1) || 0) + (parseFloat(newLt2) || 0)) / 2).toFixed(1)}
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={newRt1}
                      onChange={(e) => setNewRt1(e.target.value)}
                      placeholder="0"
                      className={cellInputCls}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      value={newRt2}
                      onChange={(e) => setNewRt2(e.target.value)}
                      placeholder="0"
                      className={cellInputCls}
                    />
                  </td>
                  <td className="px-3 py-2 text-slate-500">
                    {(((parseFloat(newRt1) || 0) + (parseFloat(newRt2) || 0)) / 2).toFixed(1)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={handleAddReading}
                      className="rounded-lg bg-indigo-600 px-3 py-1 font-bold text-white hover:bg-indigo-700"
                    >
                      + Add
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-brand-primary px-5 py-1.5 text-xs font-bold text-white hover:bg-brand-dark"
          >
            {editingRow ? 'Update Row' : 'Submit Row'}
          </button>
        </div>
      </div>
    </div>
  );
}
