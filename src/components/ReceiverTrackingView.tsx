import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Package,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import {
  calculateDistanceKm,
  findShipmentForTracking,
  isTrackingLinkAvailable,
} from '../utils/verification';
import { DeliveryRouteGoogleMap } from './GoogleMapsRouteHelpers';
import { StatusBadge } from './StatusBadge';

export interface ReceiverTrackingViewProps {
  initialManifestId: string;
  initialSealNumber: string;
  onExitTracking: () => void;
}

const MILESTONE_STEPS = [
  { key: 'scheduled', label: 'Order Created' },
  { key: 'in-transit', label: 'In Transit' },
  { key: 'arrived', label: 'Arrived for Check' },
  { key: 'completed', label: 'Delivered & Verified' },
];

function getStepIndex(status: string): number {
  if (status === 'Verified & Completed') return 3;
  if (status === 'At Gate - Pending Verification') return 2;
  if (status === 'In Transit') return 1;
  return 0;
}

export function ReceiverTrackingView({
  initialManifestId,
  initialSealNumber,
  onExitTracking,
}: ReceiverTrackingViewProps) {
  const {
    shipments,
    personnel,
    checkpoints,
    setSelectedShipmentId,
    firebaseUser,
    signInWithGoogle,
  } = useVault();

  const [manifestQuery, setManifestQuery] = useState(initialManifestId);
  const [sealQuery, setSealQuery] = useState(initialSealNumber);
  const [activeQuery, setActiveQuery] = useState({
    manifestId: initialManifestId,
    sealNumber: initialSealNumber,
  });

  useEffect(() => {
    setManifestQuery(initialManifestId);
    setSealQuery(initialSealNumber);
    setActiveQuery({ manifestId: initialManifestId, sealNumber: initialSealNumber });
  }, [initialManifestId, initialSealNumber]);

  const matchedShipment = useMemo(
    () => findShipmentForTracking(shipments, activeQuery.manifestId, activeQuery.sealNumber),
    [shipments, activeQuery]
  );

  useEffect(() => {
    if (matchedShipment) {
      setSelectedShipmentId(matchedShipment.id);
    }
  }, [matchedShipment, setSelectedShipmentId]);

  const driver = useMemo(
    () => personnel.find((p) => p.id === matchedShipment?.driverId),
    [personnel, matchedShipment]
  );
  const receiver = useMemo(
    () => personnel.find((p) => p.id === matchedShipment?.receiverId),
    [personnel, matchedShipment]
  );

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery({
      manifestId: manifestQuery.trim().toUpperCase(),
      sealNumber: sealQuery.trim().toUpperCase(),
    });
  };

  const stepIndex = matchedShipment ? getStepIndex(matchedShipment.status) : 0;
  const remainingKm = matchedShipment
    ? calculateDistanceKm(
        { lat: matchedShipment.currentLat, lng: matchedShipment.currentLng },
        { lat: matchedShipment.destLat, lng: matchedShipment.destLng }
      )
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <span className="font-bold text-sm tracking-tight">CargoGuard Vault</span>
            <span className="hidden sm:inline text-xs text-slate-400 ml-2">
              Package Tracking
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onExitTracking}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-100 rounded hover:bg-slate-700"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Operations
        </button>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
        {/* J&T-Style Delivery ID + Seal Code Lookup Bar */}
        <section className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
          <div>
            <h1 className="text-base font-semibold text-slate-900">Track Your Package</h1>
            <p className="text-xs text-slate-600">
              Enter both the Delivery ID and Package Seal Code to verify seal authenticity and see live updates.
            </p>
          </div>

          <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              aria-label="Delivery ID"
              value={manifestQuery}
              onChange={(e) => setManifestQuery(e.target.value.toUpperCase())}
              placeholder="Delivery ID (e.g. CGV-8841-A)"
              className="px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded"
            />
            <input
              type="text"
              aria-label="Package Seal Code"
              value={sealQuery}
              onChange={(e) => setSealQuery(e.target.value.toUpperCase())}
              placeholder="Seal Code (e.g. SL-99120)"
              className="px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800"
            >
              <Search className="w-3.5 h-3.5" />
              Track Package
            </button>
          </form>
        </section>

        {!matchedShipment ? (
          <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
            <Package className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              No matching package found for {activeQuery.manifestId || '—'} /{' '}
              {activeQuery.sealNumber || '—'}
            </p>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Verify that both the Delivery ID and Package Seal Code match your link. If your team
              stores deliveries in Cloud Firestore, sign in to sync records.
            </p>
            {!firebaseUser && (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800"
              >
                Sign in with Google
              </button>
            )}
          </div>
        ) : !isTrackingLinkAvailable(matchedShipment.status) ? (
          <div className="bg-amber-50 border border-amber-200 rounded-md p-6 text-xs text-amber-950 space-y-2">
            <p className="font-semibold">
              Delivery {matchedShipment.manifestId} is still Scheduled.
            </p>
            <p>
              Live receiver tracking activates once the driver confirms departure (In Transit).
            </p>
          </div>
        ) : (
          <div className="space-y-6" data-testid="receiver-tracking-details">
            {/* Summary + J&T Milestone Stepper */}
            <section className="bg-white border border-slate-200 rounded-md p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-bold text-slate-900">
                      {matchedShipment.manifestId}
                    </span>
                    <StatusBadge status={matchedShipment.status} />
                  </div>
                  <p className="text-xs text-slate-600">{matchedShipment.cargoDescription}</p>
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-900">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Seal Matched: <strong className="font-mono">{matchedShipment.sealNumber}</strong>
                  </span>
                </div>
              </div>

              {matchedShipment.status === 'Security Alert' ? (
                <div className="p-4 bg-red-50 border border-red-200 rounded flex items-start gap-2.5 text-xs text-red-900">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Delivery Hold / Security Alert</p>
                    <p className="mt-0.5">
                      Handover was paused during verification. Contact your dispatcher or driver.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {MILESTONE_STEPS.map((step, idx) => {
                    const done = idx <= stepIndex;
                    return (
                      <div
                        key={step.key}
                        className={`p-3 rounded border text-xs ${
                          done
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <CheckCircle2
                            className={`w-3.5 h-3.5 ${
                              done ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          />
                          <span>{step.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs pt-1">
                <div>
                  <p className="text-slate-500">Pickup</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {matchedShipment.originFactory}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Drop-off</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {matchedShipment.destinationWarehouse}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Driver / Receiver</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {driver?.fullName || 'Assigned Driver'} →{' '}
                    {receiver?.fullName || 'Assigned Receiver'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Remaining Distance</p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5">
                    {remainingKm} km
                  </p>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-slate-700" />
                    Live Package Route (Google Maps)
                  </span>
                  <span className="font-mono text-slate-500">
                    {matchedShipment.currentLat.toFixed(4)}, {matchedShipment.currentLng.toFixed(4)}
                  </span>
                </div>
                <DeliveryRouteGoogleMap
                  originName={matchedShipment.originFactory}
                  originPoint={{
                    lat: matchedShipment.originLat,
                    lng: matchedShipment.originLng,
                  }}
                  destName={matchedShipment.destinationWarehouse}
                  destPoint={{ lat: matchedShipment.destLat, lng: matchedShipment.destLng }}
                  currentPoint={{
                    lat: matchedShipment.currentLat,
                    lng: matchedShipment.currentLng,
                  }}
                  driverLabel={driver?.employeeId || 'DRIVER'}
                  heightClassName="h-80"
                />
              </div>

              <div className="bg-white border border-slate-200 rounded-md flex flex-col">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h2 className="text-xs font-semibold text-slate-900">Tracking Timeline</h2>
                </div>
                <div className="p-4 space-y-3 overflow-y-auto max-h-[360px]">
                  {checkpoints.length === 0 ? (
                    <p className="text-xs text-slate-500">No tracking events logged yet.</p>
                  ) : (
                    checkpoints.map((cp) => (
                      <div
                        key={cp.id}
                        className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{cp.eventType}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {new Date(cp.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5">{cp.locationLabel}</p>
                        {cp.notes && <p className="text-slate-500 mt-1">{cp.notes}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
