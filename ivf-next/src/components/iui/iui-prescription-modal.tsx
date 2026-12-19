'use client';

import { useEffect, useState } from 'react';
import { listOutcomeDrugs, saveOutcomeDrug } from '@/lib/services/iui';
import type { OutcomeDrugItem } from '@/lib/types/iui';

interface IuiPrescriptionModalProps {
  isOpen: boolean;
  token: string | null;
  onClose: () => void;
  onSelect: (line: string) => void;
}

export function IuiPrescriptionModal({
  isOpen,
  token,
  onClose,
  onSelect,
}: IuiPrescriptionModalProps) {
  const [drugs, setDrugs] = useState<OutcomeDrugItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [newForm, setNewForm] = useState('Tab');
  const [newTrade, setNewTrade] = useState('');
  const [newDose, setNewDose] = useState('');
  const [newDays, setNewDays] = useState('14');

  const [editId, setEditId] = useState<number | null>(null);
  const [editItem, setEditItem] = useState<OutcomeDrugItem | null>(null);

  useEffect(() => {
    if (!isOpen || !token) return;
    setLoading(true);
    setError('');
    listOutcomeDrugs(token)
      .then(setDrugs)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load drug master.'))
      .finally(() => setLoading(false));
  }, [isOpen, token]);

  if (!isOpen) return null;

  function formatDrugLine(item: OutcomeDrugItem): string {
    return `${item.drugForm}  ${item.stdDose}  ${item.tradeName}  ${item.stdDays} Days`;
  }

  async function handleAddDrug() {
    if (!token || !newTrade.trim()) return;
    setSaving(true);
    setError('');
    try {
      const updated = await saveOutcomeDrug(token, 'insert', {
        drugForm: newForm.trim() || 'Tab',
        tradeName: newTrade.trim(),
        stdDose: newDose.trim(),
        stdDays: Number(newDays) || 0,
      });
      setDrugs(updated);
      setNewTrade('');
      setNewDose('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add drug.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateDrug() {
    if (!token || !editItem) return;
    setSaving(true);
    setError('');
    try {
      const updated = await saveOutcomeDrug(token, 'update', editItem);
      setDrugs(updated);
      setEditId(null);
      setEditItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update drug.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDrug(id: number) {
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const updated = await saveOutcomeDrug(token, 'delete', { id });
      setDrugs(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete drug.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-slate-900 to-indigo-950 px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <span className="rounded bg-white/20 px-2 py-0.5 text-xs font-bold">Rx</span>
            <h3 className="text-sm font-bold">Drug Master - Add Prescription</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold hover:bg-white/25"
          >
            ✕ Close
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          )}

          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Select</th>
                  <th className="px-3 py-2">Drug Form</th>
                  <th className="px-3 py-2">Trade Name</th>
                  <th className="px-3 py-2">Std Dose</th>
                  <th className="px-3 py-2">Std Days</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-400">
                      Loading drugs…
                    </td>
                  </tr>
                )}
                {!loading && drugs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-400">
                      No drugs found in OutCome Drug Master. Add one below.
                    </td>
                  </tr>
                )}
                {drugs.map((drug) => {
                  const isEditing = editId === drug.id && editItem;
                  return (
                    <tr key={drug.id} className="hover:bg-blue-50/40">
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => onSelect(formatDrugLine(drug))}
                          className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                        >
                          Select
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input
                            value={editItem.drugForm}
                            onChange={(e) => setEditItem({ ...editItem, drugForm: e.target.value })}
                            className="h-7 w-20 rounded border border-slate-300 px-1.5 text-xs"
                          />
                        ) : (
                          drug.drugForm
                        )}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {isEditing ? (
                          <input
                            value={editItem.tradeName}
                            onChange={(e) => setEditItem({ ...editItem, tradeName: e.target.value })}
                            className="h-7 w-36 rounded border border-slate-300 px-1.5 text-xs"
                          />
                        ) : (
                          drug.tradeName
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input
                            value={editItem.stdDose}
                            onChange={(e) => setEditItem({ ...editItem, stdDose: e.target.value })}
                            className="h-7 w-20 rounded border border-slate-300 px-1.5 text-xs"
                          />
                        ) : (
                          drug.stdDose
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input
                            type="number"
                            value={editItem.stdDays}
                            onChange={(e) => setEditItem({ ...editItem, stdDays: Number(e.target.value) || 0 })}
                            className="h-7 w-16 rounded border border-slate-300 px-1.5 text-xs"
                          />
                        ) : (
                          `${drug.stdDays} Days`
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex gap-2">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleUpdateDrug()}
                                className="font-semibold text-emerald-700 hover:underline"
                              >
                                Update
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditId(null);
                                  setEditItem(null);
                                }}
                                className="text-slate-500 hover:underline"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditId(drug.id);
                                  setEditItem({ ...drug });
                                }}
                                className="text-brand-primary hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleDeleteDrug(drug.id)}
                                className="text-red-600 hover:underline"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Add New Drug to Master
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <input
                value={newForm}
                onChange={(e) => setNewForm(e.target.value)}
                placeholder="Drug Form (Tab)"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              />
              <input
                value={newTrade}
                onChange={(e) => setNewTrade(e.target.value)}
                placeholder="Trade Name"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs sm:col-span-2"
              />
              <input
                value={newDose}
                onChange={(e) => setNewDose(e.target.value)}
                placeholder="Std Dose (10mg)"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              />
              <div className="flex gap-1">
                <input
                  type="number"
                  value={newDays}
                  onChange={(e) => setNewDays(e.target.value)}
                  placeholder="Days"
                  className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
                />
                <button
                  type="button"
                  disabled={saving || !newTrade.trim()}
                  onClick={() => void handleAddDrug()}
                  className="rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
