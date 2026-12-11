import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  RefreshCw,
  ScanFace,
  Search,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { FaceVerificationResult } from '../types';
import { parseApiJsonResponse } from '../utils/api';
import { compressCanvasToDataUrl } from '../utils/image';
import {
  evaluateFaceVerification,
  evaluateGateRelease,
  FACE_PASS_THRESHOLD,
  verifyDeliveryTwoFactorDetails,
} from '../utils/verification';
import { GateLockIndicator, StatusBadge } from './StatusBadge';

type CameraPermissionState = 'prompt' | 'granted' | 'denied' | 'unknown';
type CameraFacing = 'environment' | 'user';

export function GateScanner() {
  const {
    shipments,
    personnel,
    selectedShipmentId,
    setSelectedShipmentId,
    completeGateRelease,
    logFraudAlert,
    firebaseUser,
    setActiveTab,
  } = useVault();

  const [lookupInput, setLookupInput] = useState('');
  const [targetSide, setTargetSide] = useState<'Receiver' | 'Driver'>('Receiver');
  const [verifierName, setVerifierName] = useState(
    firebaseUser?.displayName || 'Delivery Driver'
  );

  // Step 2: Device Camera + Face Check
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('environment');
  const [cameraPermission, setCameraPermission] = useState<CameraPermissionState>('unknown');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState('');
  const [verifyingFace, setVerifyingFace] = useState(false);
  const [faceError, setFaceError] = useState<string | null>(null);
  const [faceResult, setFaceResult] = useState<FaceVerificationResult | null>(null);

  // Step 3: 2FA Delivery Details Form
  const [twoFactorName, setTwoFactorName] = useState('');
  const [twoFactorId, setTwoFactorId] = useState('');
  const [twoFactorSeal, setTwoFactorSeal] = useState('');
  const [twoFactorConfirmed, setTwoFactorConfirmed] = useState(false);
  const [twoFactorVerified, setTwoFactorVerified] = useState(false);
  const [twoFactorStatus, setTwoFactorStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'alert';
    message: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const activeShipment = useMemo(() => {
    const queryCode = lookupInput.trim().toUpperCase();
    if (queryCode) {
      const byCode = shipments.find((s) => s.manifestId.toUpperCase() === queryCode);
      if (byCode) return byCode;
    }
    return shipments.find((s) => s.id === selectedShipmentId) || shipments[0] || null;
  }, [lookupInput, shipments, selectedShipmentId]);

  const expectedPerson = useMemo(() => {
    if (!activeShipment) return null;
    const targetId = targetSide === 'Driver' ? activeShipment.driverId : activeShipment.receiverId;
    return personnel.find((p) => p.id === targetId) || null;
  }, [activeShipment, targetSide, personnel]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    let cancelled = false;
    let permStatus: PermissionStatus | null = null;

    const checkPermission = async () => {
      if (!navigator.permissions?.query) return;
      try {
        permStatus = await navigator.permissions.query({
          name: 'camera' as PermissionName,
        });
        if (!cancelled) {
          setCameraPermission(permStatus.state as CameraPermissionState);
          permStatus.onchange = () => {
            if (!cancelled && permStatus) {
              setCameraPermission(permStatus.state as CameraPermissionState);
            }
          };
        }
      } catch {
        // Browsers like Safari do not support permissions.query({ name: 'camera' })
      }
    };

    void checkPermission();

    return () => {
      cancelled = true;
      if (permStatus) permStatus.onchange = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const resetVerificationSteps = (nextSide?: 'Receiver' | 'Driver') => {
    stopCamera();
    if (nextSide) {
      setCameraFacing(nextSide === 'Receiver' ? 'environment' : 'user');
    }
    setCameraError(null);
    setLiveSnapshot('');
    setFaceResult(null);
    setFaceError(null);
    setTwoFactorName('');
    setTwoFactorId('');
    setTwoFactorSeal('');
    setTwoFactorConfirmed(false);
    setTwoFactorVerified(false);
    setTwoFactorStatus(null);
    setActionBanner(null);
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const match = shipments.find(
      (s) => s.manifestId.toUpperCase() === lookupInput.trim().toUpperCase()
    );
    if (match) {
      setSelectedShipmentId(match.id);
      resetVerificationSteps();
    }
  };

  const startDeviceCamera = async (overrideFacing?: CameraFacing) => {
    setCameraError(null);
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is not supported in this browser or requires a secure HTTPS connection.'
      );
      return;
    }

    const desiredFacing = overrideFacing ?? cameraFacing;

    const acquireStream = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: desiredFacing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch (firstErr) {
        const errName = firstErr instanceof DOMException ? firstErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          throw firstErr;
        }
        // Fallback to any available camera on laptops/desktops/devices without front/back distinction
        return navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
    };

    try {
      const stream = await acquireStream();
      streamRef.current = stream;
      setCameraPermission('granted');
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraPermission('denied');
        setCameraError(
          'Camera permission was denied. Please allow camera access in your browser settings and try again.'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError(
          'No camera was found on this device. Connect or enable your phone or computer camera, then try again.'
        );
      } else {
        setCameraError(
          err instanceof Error
            ? `Could not open your device camera (${err.message}). Check camera permissions and try again.`
            : 'Could not open your device camera. Check camera permissions and try again.'
        );
      }
    }
  };

  const handleSwitchCamera = () => {
    const nextFacing: CameraFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    if (cameraActive) {
      void startDeviceCamera(nextFacing);
    }
  };

  const captureDeviceSnapshot = () => {
    if (!videoRef.current) return;
    try {
      const dataUrl = compressCanvasToDataUrl(videoRef.current, 320, 0.78);
      setLiveSnapshot(dataUrl);
      setFaceResult(null);
      setFaceError(null);
      stopCamera();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to take photo from camera.');
    }
  };

  const getCurrentDeviceCoords = (): Promise<{ lat: number; lng: number }> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve({
          lat: activeShipment?.destLat ?? 37.7955,
          lng: activeShipment?.destLng ?? -122.2792,
        });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
          }),
        () =>
          resolve({
            lat: activeShipment?.destLat ?? 37.7955,
            lng: activeShipment?.destLng ?? -122.2792,
          }),
        { timeout: 2500 }
      );
    });
  };

  const runFaceVerification = async () => {
    if (!activeShipment || !expectedPerson || !liveSnapshot) return;
    setVerifyingFace(true);
    setFaceError(null);
    setFaceResult(null);

    try {
      const isReceiverCheck = targetSide === 'Receiver' || expectedPerson.role === 'Receiver';
      const resp = await fetch('/api/verify-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceImage: expectedPerson.portraitDataUrl,
          liveImage: liveSnapshot,
          expectedName: expectedPerson.fullName,
          expectedRole: expectedPerson.role,
          useLuxand: isReceiverCheck,
        }),
      });

      const payload = await parseApiJsonResponse<Partial<FaceVerificationResult> & { error?: string }>(
        resp
      );
      if (!resp.ok) {
        throw new Error(payload.error || `Face check returned HTTP ${resp.status}.`);
      }

      const result: FaceVerificationResult = {
        match: Boolean(payload.match),
        confidenceScore: Number(payload.confidenceScore || 0),
        livenessChecks: String(payload.livenessChecks || ''),
        discrepancyNotes: String(payload.discrepancyNotes || 'None'),
        passed: evaluateFaceVerification({
          match: Boolean(payload.match),
          confidenceScore: Number(payload.confidenceScore || 0),
        }),
        provider: payload.provider,
        referenceVision: payload.referenceVision,
        liveVision: payload.liveVision,
        luxandSimilarityScore: payload.luxandSimilarityScore,
      };

      setFaceResult(result);

      if (!result.passed) {
        const coords = await getCurrentDeviceCoords();
        await logFraudAlert({
          shipmentId: activeShipment.id,
          manifestId: activeShipment.manifestId,
          expectedPersonName: expectedPerson.fullName,
          failureStage: 'Facial Biometric Mismatch',
          confidenceScore: result.confidenceScore,
          discrepancyNotes: `${result.discrepancyNotes} | Check: ${result.livenessChecks}`,
          snapshotDataUrl: liveSnapshot,
          lat: coords.lat,
          lng: coords.lng,
          officerId: verifierName.trim() || 'Delivery Driver',
        });
        setActionBanner({
          type: 'alert',
          message: `Delivery blocked: Face match scored ${result.confidenceScore}% (needs ${FACE_PASS_THRESHOLD}%+). A security alert was saved.`,
        });
      }
    } catch (err) {
      setFaceError(
        err instanceof Error ? err.message : 'Unable to reach face verification service.'
      );
    } finally {
      setVerifyingFace(false);
    }
  };

  const handleTwoFactorCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShipment || !expectedPerson) return;

    const result = verifyDeliveryTwoFactorDetails(
      {
        enteredName: twoFactorName,
        enteredEmployeeId: twoFactorId,
        enteredSealNumber: twoFactorSeal,
        confirmed: twoFactorConfirmed,
      },
      {
        fullName: expectedPerson.fullName,
        employeeId: expectedPerson.employeeId,
        sealNumber: activeShipment.sealNumber,
      }
    );

    if (!result.verified) {
      setTwoFactorVerified(false);
      setTwoFactorStatus({
        type: 'error',
        message: result.error || 'Details do not match the delivery record.',
      });
      return;
    }

    setTwoFactorVerified(true);
    setTwoFactorStatus({
      type: 'success',
      message: '2-step details confirmed. You can complete this delivery now.',
    });
  };

  const clearTwoFactorVerification = () => {
    if (twoFactorVerified) {
      setTwoFactorVerified(false);
      setTwoFactorStatus(null);
    }
  };

  const handleLogAlert = async (stage: 'Status Lockout' | 'Manual Security Hold') => {
    if (!activeShipment || !expectedPerson) return;
    const coords = await getCurrentDeviceCoords();
    await logFraudAlert({
      shipmentId: activeShipment.id,
      manifestId: activeShipment.manifestId,
      expectedPersonName: expectedPerson.fullName,
      failureStage: stage,
      confidenceScore: faceResult?.confidenceScore ?? 0,
      discrepancyNotes:
        stage === 'Status Lockout'
          ? `Blocked delivery attempt for ${expectedPerson.status} account (${expectedPerson.employeeId}).`
          : 'Driver reported a problem during delivery verification.',
      snapshotDataUrl: liveSnapshot || expectedPerson.portraitDataUrl,
      lat: coords.lat,
      lng: coords.lng,
      officerId: verifierName.trim() || 'Delivery Driver',
    });
    setActionBanner({
      type: 'alert',
      message: `Security alert recorded for delivery ${activeShipment.manifestId}. Delivery stays locked.`,
    });
  };

  const handleCompleteDelivery = async () => {
    if (!activeShipment || !expectedPerson) return;
    const coords = await getCurrentDeviceCoords();
    const note = `Face match verified (${faceResult?.confidenceScore}%) + 2-step delivery details confirmed by ${verifierName.trim() || 'Delivery Driver'}.`;

    await completeGateRelease({
      shipmentId: activeShipment.id,
      actorName: `${verifierName.trim() || 'Delivery Driver'} · ${expectedPerson.fullName}`,
      notes: note,
      lat: coords.lat,
      lng: coords.lng,
    });
    setActionBanner({
      type: 'success',
      message: `Delivery ${activeShipment.manifestId} verified and marked complete.`,
    });
  };

  const gateEval = expectedPerson
    ? evaluateGateRelease({
        personnelStatus: expectedPerson.status,
        faceVerified: Boolean(faceResult?.passed),
        twoFactorVerified,
      })
    : {
        unlocked: false,
        gateLockState: 'HANDOFF BLOCKED' as const,
        reason: 'Select a valid delivery and saved person.',
      };

  const effectiveLockBanner =
    activeShipment?.status === 'Verified & Completed'
      ? 'VERIFIED RELEASED'
      : gateEval.unlocked
        ? 'VERIFIED RELEASED'
        : 'HANDOFF BLOCKED';

  const statusBlocked = expectedPerson ? expectedPerson.status !== 'Active' : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Delivery Verification</h2>
          <p className="text-sm text-slate-600">
            Scan the person&apos;s face using your device camera and fill in 2-step confirmation details before handover.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="verifier-name-input" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Checked By:
          </label>
          <input
            id="verifier-name-input"
            type="text"
            value={verifierName}
            onChange={(e) => setVerifierName(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white w-44"
          />
        </div>
      </div>

      <GateLockIndicator lockState={effectiveLockBanner} />

      {actionBanner && (
        <div
          role="status"
          className={`p-4 rounded-md border text-xs font-medium flex items-center gap-2.5 ${
            actionBanner.type === 'alert'
              ? 'bg-red-50 border-red-300 text-red-900'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}
        >
          {actionBanner.type === 'alert' ? (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{actionBanner.message}</span>
        </div>
      )}

      {/* Step 1: Find Delivery & Person */}
      <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Step 1: Find Delivery &amp; Person
            </h3>
            <p className="text-xs text-slate-500">
              Enter a Delivery ID and choose whether you are scanning the Receiver or the Driver.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => {
                setTargetSide('Receiver');
                resetVerificationSteps('Receiver');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                targetSide === 'Receiver'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Check Receiver
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetSide('Driver');
                resetVerificationSteps('Driver');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                targetSide === 'Driver'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Check Driver
            </button>
          </div>
        </div>

        <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1">
            <label htmlFor="delivery-lookup" className="sr-only">
              Delivery ID Lookup
            </label>
            <input
              id="delivery-lookup"
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value.toUpperCase())}
              placeholder="Enter Delivery ID (e.g. CGV-8841-A)"
              className="w-full px-3.5 py-2.5 text-sm font-mono uppercase placeholder:normal-case border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            Find Delivery
          </button>
        </form>

        {shipments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Quick select:</span>
            {shipments.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setLookupInput(s.manifestId);
                  setSelectedShipmentId(s.id);
                  resetVerificationSteps();
                }}
                className={`px-2.5 py-1.5 text-xs font-mono border rounded transition-colors ${
                  activeShipment?.id === s.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {s.manifestId}
              </button>
            ))}
          </div>
        )}

        {!activeShipment || !expectedPerson ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded text-center text-xs text-slate-600">
            No delivery loaded yet. Create a delivery or load sample data first.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2 items-center">
            <div className="flex justify-center md:justify-start">
              <img
                src={expectedPerson.portraitDataUrl}
                alt={`Saved photo of ${expectedPerson.fullName}`}
                referrerPolicy="no-referrer"
                className="w-28 h-28 rounded object-cover border border-slate-300 bg-slate-100"
              />
            </div>

            <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Expected {targetSide}</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {expectedPerson.fullName}
                </p>
                <p className="font-mono text-slate-600">{expectedPerson.employeeId}</p>
              </div>
              <div>
                <p className="text-slate-500">Company &amp; Seal Code</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {expectedPerson.companyName}
                </p>
                <p className="font-mono text-slate-600">Seal {activeShipment.sealNumber}</p>
              </div>
              <div>
                <p className="text-slate-500">Account &amp; Delivery Status</p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  <StatusBadge status={expectedPerson.status} />
                  <StatusBadge status={activeShipment.status} />
                </div>
              </div>
            </div>
          </div>
        )}

        {statusBlocked && expectedPerson && (
          <div className="p-4 bg-red-50 border border-red-300 rounded flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-red-900">
              <AlertOctagon className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold">
                  Blocked: This person&apos;s account is {expectedPerson.status}
                </p>
                <p className="mt-0.5">
                  This delivery cannot be completed unless the person&apos;s status is Active.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogAlert('Status Lockout')}
              className="px-3.5 py-2 bg-red-700 text-white text-xs font-semibold rounded hover:bg-red-800 whitespace-nowrap shrink-0"
            >
              Report Problem
            </button>
          </div>
        )}
      </section>

      {/* Step 2 & Step 3 Grid */}
      {activeShipment &&
        expectedPerson &&
        !statusBlocked &&
        activeShipment.status !== 'Verified & Completed' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Step 2: Device Camera Face Check */}
            <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4 flex flex-col">
              <div className="border-b border-slate-200 pb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Step 2: Device Camera Face Check
                  </h3>
                  <p className="text-xs text-slate-500">
                    {targetSide === 'Receiver' || expectedPerson.role === 'Receiver'
                      ? `Allow camera access on your phone or device to scan the receiver's face and compare it with their saved photo (${FACE_PASS_THRESHOLD}%+ match).`
                      : `Allow camera access on your device to take a live photo and confirm it matches (${FACE_PASS_THRESHOLD}%+ match).`}
                  </p>
                </div>
                {faceResult && (
                  <StatusBadge
                    status={faceResult.passed ? 'Active' : 'Security Alert'}
                    label={faceResult.passed ? 'Passed' : 'Mismatch'}
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 mb-1">Saved Photo</p>
                  <div className="h-44 w-full bg-slate-100 border border-slate-300 rounded overflow-hidden">
                    <img
                      src={expectedPerson.portraitDataUrl}
                      alt="Saved person photo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-slate-500 mb-1">
                    Device Camera ({cameraFacing === 'environment' ? 'Back' : 'Front'})
                  </p>
                  <div className="h-44 w-full bg-slate-900 border border-slate-300 rounded overflow-hidden flex items-center justify-center">
                    {cameraActive ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                    ) : liveSnapshot ? (
                      <img
                        src={liveSnapshot}
                        alt="Live camera photo"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-3 text-slate-400">
                        <Camera className="w-7 h-7 mx-auto mb-1" />
                        <p className="text-[11px]">Tap below to allow camera</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {!cameraActive && !cameraError && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600">
                  {cameraPermission === 'denied'
                    ? 'Camera permission is currently blocked in your browser settings. Enable camera access, then tap Allow & Open Camera.'
                    : cameraPermission === 'granted'
                      ? 'Camera permission is ready. Open your device camera to take a live photo.'
                      : 'Your browser will ask for permission to use your device camera when you tap Allow & Open Camera.'}
                </div>
              )}

              {cameraError && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900">
                  {cameraError}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => void startDeviceCamera()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800"
                  >
                    <Camera className="w-4 h-4" />
                    {liveSnapshot ? 'Retake Photo' : 'Allow & Open Camera'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={captureDeviceSnapshot}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded hover:bg-emerald-800"
                    >
                      Take Photo
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border border-slate-300 text-slate-700 bg-white rounded hover:bg-slate-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Switch Camera
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-3 py-2.5 text-xs font-medium border border-slate-300 text-slate-700 bg-white rounded hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={!liveSnapshot || verifyingFace}
                  onClick={() => void runFaceVerification()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-slate-800 text-white rounded hover:bg-slate-700 disabled:opacity-50"
                >
                  <ScanFace className="w-4 h-4" />
                  {verifyingFace ? 'Checking Face...' : 'Check Face Match'}
                </button>
              </div>

              {faceError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900">
                  {faceError}
                </div>
              )}

              {faceResult && (
                <div
                  data-testid="face-check-result"
                  className={`p-3.5 rounded border text-xs space-y-2 ${
                    faceResult.passed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>Result: {faceResult.match ? 'FACE MATCHED' : 'NO MATCH'}</span>
                    <span className="font-mono">Score: {faceResult.confidenceScore}%</span>
                  </div>
                  {faceResult.referenceVision && faceResult.liveVision && (
                    <div className="p-2 bg-white/70 border border-current/15 rounded font-mono text-[11px] space-y-1">
                      <p>Saved Photo Check: {faceResult.referenceVision.summary}</p>
                      <p>Live Photo Check: {faceResult.liveVision.summary}</p>
                      {typeof faceResult.luxandSimilarityScore === 'number' && (
                        <p>Face Similarity Score: {faceResult.luxandSimilarityScore}%</p>
                      )}
                    </div>
                  )}
                  <p>
                    <span className="font-semibold">Photo Check:</span> {faceResult.livenessChecks}
                  </p>
                  <p>
                    <span className="font-semibold">Notes:</span> {faceResult.discrepancyNotes}
                  </p>
                  {faceResult.referenceVision && !faceResult.referenceVision.qualityPassed && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setActiveTab('personnel')}
                        className="px-3 py-1.5 bg-white text-slate-900 border border-slate-300 rounded font-semibold hover:bg-slate-50"
                      >
                        Update Saved Photo in People &amp; Drivers
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Step 3: 2-Step Delivery Confirmation (2FA Form) */}
            <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-3 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Step 3: 2-Step Delivery Confirmation (2FA)
                    </h3>
                    <p className="text-xs text-slate-500">
                      The driver fills in the person&apos;s details and package seal code to confirm handover.
                    </p>
                  </div>
                  {twoFactorVerified ? (
                    <StatusBadge status="Active" label="Confirmed" />
                  ) : (
                    <StatusBadge status="LOCKED" label="Pending" />
                  )}
                </div>

                <form onSubmit={handleTwoFactorCheck} className="space-y-3">
                  <div>
                    <label
                      htmlFor="twofa-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Person&apos;s Full Name *
                    </label>
                    <input
                      id="twofa-name"
                      type="text"
                      value={twoFactorName}
                      onChange={(e) => {
                        setTwoFactorName(e.target.value);
                        clearTwoFactorVerification();
                      }}
                      placeholder={`Enter full name (${expectedPerson.fullName})`}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="twofa-id"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        ID Number *
                      </label>
                      <input
                        id="twofa-id"
                        type="text"
                        value={twoFactorId}
                        onChange={(e) => {
                          setTwoFactorId(e.target.value);
                          clearTwoFactorVerification();
                        }}
                        placeholder={`e.g. ${expectedPerson.employeeId}`}
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded bg-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="twofa-seal"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Package Seal Code *
                      </label>
                      <input
                        id="twofa-seal"
                        type="text"
                        value={twoFactorSeal}
                        onChange={(e) => {
                          setTwoFactorSeal(e.target.value.toUpperCase());
                          clearTwoFactorVerification();
                        }}
                        placeholder={`e.g. ${activeShipment.sealNumber}`}
                        className="w-full px-3 py-2 text-xs font-mono uppercase placeholder:normal-case border border-slate-300 rounded bg-white"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={twoFactorConfirmed}
                      onChange={(e) => {
                        setTwoFactorConfirmed(e.target.checked);
                        clearTwoFactorVerification();
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
                    />
                    <span className="text-xs text-slate-700">
                      I checked this person&apos;s ID and confirmed the package seal matches before handover.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={!faceResult?.passed}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-45"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    Confirm 2-Step Details
                  </button>
                </form>

                {twoFactorStatus && (
                  <div
                    className={`p-3 rounded border text-xs ${
                      twoFactorStatus.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {twoFactorStatus.message}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <p className="text-xs text-slate-600">{gateEval.reason}</p>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={!gateEval.unlocked}
                    onClick={() => void handleCompleteDelivery()}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold bg-emerald-700 text-white rounded hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors"
                  >
                    {gateEval.unlocked ? (
                      <Unlock className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                    Complete Delivery
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleLogAlert('Manual Security Hold')}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 text-xs font-semibold bg-red-700 text-white rounded hover:bg-red-800 whitespace-nowrap"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    Report Problem
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
    </div>
  );
}
