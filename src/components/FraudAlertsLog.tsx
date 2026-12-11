import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { StatusBadge } from './StatusBadge';

export function FraudAlertsLog() {
  const { fraudAlerts, resolveFraudAlert } = useVault();
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Security Alerts</h2>
        <p className="text-sm text-slate-600">
          Saved alerts from failed face checks, blocked accounts, or reported delivery problems.
        </p>
      </div>

      {fraudAlerts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-md p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900">No security alerts yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Any failed face check, blocked account, or reported delivery issue will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {fraudAlerts.map((alert) => (
            <article
              key={alert.id}
              className="bg-white border border-slate-200 rounded-md p-5 flex flex-col md:flex-row gap-5"
            >
              <div className="w-32 h-32 shrink-0 bg-slate-100 border border-slate-300 rounded overflow-hidden">
                {alert.snapshotDataUrl ? (
                  <img
                    src={alert.snapshotDataUrl}
                    alt={`Photo for alert ${alert.manifestId}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {alert.manifestId}
                    </span>
                    <StatusBadge status={alert.severity} />
                    <StatusBadge status={alert.resolved ? 'Resolved' : 'Open'} />
                  </div>
                  <span className="font-mono text-xs text-slate-500">
                    {new Date(alert.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Person</p>
                    <p className="font-semibold text-slate-900">{alert.expectedPersonName}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Issue Type &amp; Score</p>
                    <p className="font-semibold text-red-800">
                      {alert.failureStage}{' '}
                      <span className="font-mono">({alert.confidenceScore}%)</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Checked By &amp; Location</p>
                    <p className="font-mono text-slate-700">
                      {alert.officerId} · {alert.lat.toFixed(4)}, {alert.lng.toFixed(4)}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded p-2.5">
                  {alert.discrepancyNotes}
                </p>

                {alert.resolved ? (
                  <p className="text-xs text-emerald-800 font-medium">
                    Resolution Note: {alert.resolutionNotes}
                  </p>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      aria-label={`Resolution note for ${alert.manifestId}`}
                      value={notesById[alert.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [alert.id]: e.target.value }))
                      }
                      placeholder="Add a note about how this issue was handled..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void resolveFraudAlert(alert.id, notesById[alert.id] || '')
                      }
                      className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 whitespace-nowrap"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
