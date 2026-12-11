import React from 'react';
import { ArrowRight, ShieldAlert, Truck, UserPlus, FileText, ScanFace } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { StatusBadge } from './StatusBadge';

export function OperationsOverview() {
  const {
    personnel,
    shipments,
    fraudAlerts,
    setActiveTab,
    setSelectedShipmentId,
    activeRole,
  } = useVault();

  const openAlerts = fraudAlerts.filter((a) => !a.resolved);
  const pendingAtGate = shipments.filter((s) => s.status === 'At Gate - Pending Verification');
  const inTransit = shipments.filter((s) => s.status === 'In Transit');
  const verifiedCompleted = shipments.filter((s) => s.status === 'Verified & Completed');

  return (
    <div className="space-y-6">
      {openAlerts.length > 0 && (
        <div
          role="alert"
          data-testid="admin-fraud-banner"
          className="bg-red-700 text-white border border-red-800 rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">
                Security Alert: {openAlerts.length} open delivery check issue
                {openAlerts.length > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-red-100 mt-0.5">
                Latest: Delivery{' '}
                <span className="font-mono font-semibold">{openAlerts[0].manifestId}</span> —{' '}
                {openAlerts[0].failureStage} ({openAlerts[0].expectedPersonName})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('fraud-alerts')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white text-red-800 text-xs font-semibold rounded hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
          >
            View Security Alerts
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-column metric strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4">
          <p className="text-xs font-medium text-slate-500">Saved People</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {personnel.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {personnel.filter((p) => p.status === 'Active').length} active accounts
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <p className="text-xs font-medium text-slate-500">On the Way</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
            {inTransit.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">{shipments.length} total deliveries</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <p className="text-xs font-medium text-slate-500">Waiting for Check</p>
          <p className="text-2xl font-semibold text-amber-700 font-mono tabular-nums mt-1">
            {pendingAtGate.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {verifiedCompleted.length} completed deliveries
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <p className="text-xs font-medium text-slate-500">Security Alerts</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              openAlerts.length > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {openAlerts.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">{fraudAlerts.length} total logged</p>
        </div>
      </div>

      {/* Role-focused quick actions */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {activeRole === 'admin'
                ? 'Delivery Overview'
                : activeRole === 'driver'
                  ? 'Driver Delivery View'
                  : 'Delivery Verification View'}
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Add drivers and receivers, create deliveries, track live locations, and verify the
              person before handover.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('personnel')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              Add Person
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manifests')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              New Delivery
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gate-scanner')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <ScanFace className="w-4 h-4" />
              Verify Delivery
            </button>
          </div>
        </div>
      </div>

      {/* Active Deliveries Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Deliveries</h3>
          <button
            type="button"
            onClick={() => setActiveTab('manifests')}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4"
          >
            View all deliveries
          </button>
        </div>

        {shipments.length === 0 ? (
          <div className="p-8 text-center">
            <Truck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-900">No deliveries yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Start by adding your drivers and receivers under People &amp; Drivers, then create a
              delivery to track and verify it.
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('personnel')}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 transition-colors"
              >
                Go to People &amp; Drivers
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4">Delivery ID</th>
                  <th className="py-2.5 px-4">Item &amp; Seal Code</th>
                  <th className="py-2.5 px-4">Route</th>
                  <th className="py-2.5 px-4">Live Location</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {s.manifestId}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-900">{s.cargoDescription}</p>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">Seal {s.sealNumber}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      <span>{s.originFactory}</span>
                      <span className="mx-1.5 text-slate-400">→</span>
                      <span>{s.destinationWarehouse}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {s.currentLat.toFixed(4)}, {s.currentLng.toFixed(4)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedShipmentId(s.id);
                            setActiveTab('fleet-tracker');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-100 transition-colors"
                        >
                          Track
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedShipmentId(s.id);
                            setActiveTab('gate-scanner');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 transition-colors"
                        >
                          Verify
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
