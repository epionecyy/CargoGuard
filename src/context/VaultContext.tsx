import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type {
  AuthorizedPersonnel,
  Checkpoint,
  CheckpointEventType,
  FailureStage,
  FraudAlert,
  NavTab,
  PersonnelStatus,
  Shipment,
  ShipmentStatus,
  UserRole,
  WebAuthnType,
} from '../types';
import { createSamplePortraitBadge } from '../utils/image';
import {
  createSafeId,
  type ManifestFormInput,
  type PersonnelFormInput,
  validateManifestInput,
  validatePersonnelInput,
} from '../utils/verification';

const PREVIEW_STORAGE_KEY = 'cargoguard_vault_preview_v2';
const ADMIN_EMAIL = 'jmappupsrc.ctcansanay@gmail.com';

interface PreviewStoreState {
  activeRole: UserRole;
  personnel: AuthorizedPersonnel[];
  shipments: Shipment[];
  checkpoints: Checkpoint[];
  fraudAlerts: FraudAlert[];
}

function buildDefaultPersonnel(ownerId: string, nowIso: string): AuthorizedPersonnel[] {
  return [
    {
      id: 'pers_juan_dela_cruz',
      ownerId,
      fullName: 'Juan Dela Cruz',
      employeeId: 'DRV-101',
      companyName: 'Manila Rapid Freight Corp.',
      role: 'Driver',
      status: 'Active',
      portraitDataUrl:
        typeof document !== 'undefined' ? createSamplePortraitBadge('JD', '#1E293B') : '',
      webauthnCredentialId: 'sw_DRV-101_default',
      webauthnType: 'software-token',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'pers_claudette_cansanay',
      ownerId,
      fullName: 'Claudette Cansanay',
      employeeId: 'RCV-202',
      companyName: 'Vault Receiving Operations',
      role: 'Receiver',
      status: 'Active',
      portraitDataUrl:
        typeof document !== 'undefined' ? createSamplePortraitBadge('CC', '#334155') : '',
      webauthnCredentialId: 'sw_RCV-202_default',
      webauthnType: 'software-token',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

function createInitialPreviewState(): PreviewStoreState {
  const nowIso = new Date().toISOString();
  return {
    activeRole: 'admin',
    personnel: buildDefaultPersonnel('preview_operator', nowIso),
    shipments: [],
    checkpoints: [],
    fraudAlerts: [],
  };
}

function readPreviewState(): PreviewStoreState {
  try {
    const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return createInitialPreviewState();
    const parsed = JSON.parse(raw) as Partial<PreviewStoreState>;
    const normalizedPersonnel: AuthorizedPersonnel[] = Array.isArray(parsed.personnel)
      ? parsed.personnel.map((p) => ({
          id: String(p.id || ''),
          ownerId: String(p.ownerId || 'preview_operator'),
          fullName: String(p.fullName || ''),
          employeeId: String(p.employeeId || ''),
          companyName: String(p.companyName || ''),
          role: p.role === 'Receiver' ? 'Receiver' : 'Driver',
          status: (p.status as PersonnelStatus) || 'Active',
          portraitDataUrl: String(p.portraitDataUrl || ''),
          webauthnCredentialId: String(p.webauthnCredentialId || ''),
          webauthnType: (p.webauthnType as WebAuthnType) || 'none',
          createdAt: String(p.createdAt || new Date().toISOString()),
          updatedAt: String(p.updatedAt || new Date().toISOString()),
        }))
      : buildDefaultPersonnel('preview_operator', new Date().toISOString());
    return {
      activeRole:
        parsed.activeRole === 'driver' || parsed.activeRole === 'officer'
          ? parsed.activeRole
          : 'admin',
      personnel: normalizedPersonnel,
      shipments: Array.isArray(parsed.shipments) ? parsed.shipments : [],
      checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
      fraudAlerts: Array.isArray(parsed.fraudAlerts) ? parsed.fraudAlerts : [],
    };
  } catch {
    return createInitialPreviewState();
  }
}

function writePreviewState(next: PreviewStoreState) {
  try {
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors in sandbox mode
  }
}

function formatFirestoreTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export type PersonnelEditablePatch = Partial<
  Pick<
    AuthorizedPersonnel,
    | 'fullName'
    | 'employeeId'
    | 'companyName'
    | 'role'
    | 'status'
    | 'webauthnCredentialId'
    | 'webauthnType'
    | 'portraitDataUrl'
  >
>;

export interface VaultContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  storageMode: 'cloud' | 'preview';
  activeRole: UserRole;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  setActiveRole: (role: UserRole) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutAccount: () => Promise<void>;
  authError: string | null;
  personnel: AuthorizedPersonnel[];
  shipments: Shipment[];
  fraudAlerts: FraudAlert[];
  selectedShipmentId: string | null;
  setSelectedShipmentId: (id: string | null) => void;
  checkpoints: Checkpoint[];
  addPersonnel: (
    input: PersonnelFormInput,
    webauthn?: { credentialId: string; type: WebAuthnType }
  ) => Promise<AuthorizedPersonnel>;
  updatePersonnel: (id: string, patch: PersonnelEditablePatch) => Promise<void>;
  removePersonnel: (id: string) => Promise<void>;
  createManifest: (input: ManifestFormInput) => Promise<Shipment>;
  updateShipmentProgress: (params: {
    shipmentId: string;
    lat: number;
    lng: number;
    status?: ShipmentStatus;
    eventType: CheckpointEventType;
    locationLabel: string;
    actorName: string;
    notes: string;
  }) => Promise<void>;
  completeGateRelease: (params: {
    shipmentId: string;
    actorName: string;
    notes: string;
    lat: number;
    lng: number;
  }) => Promise<void>;
  logFraudAlert: (params: {
    shipmentId: string;
    manifestId: string;
    expectedPersonName: string;
    failureStage: FailureStage;
    confidenceScore: number;
    discrepancyNotes: string;
    snapshotDataUrl: string;
    lat: number;
    lng: number;
    officerId: string;
  }) => Promise<FraudAlert>;
  resolveFraudAlert: (alertId: string, resolutionNotes: string) => Promise<void>;
  seedSampleFactoryData: () => Promise<string>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [previewState, setPreviewState] = useState<PreviewStoreState>(() => readPreviewState());

  const [cloudRole, setCloudRole] = useState<UserRole>('admin');
  const [cloudPersonnel, setCloudPersonnel] = useState<AuthorizedPersonnel[]>([]);
  const [cloudShipments, setCloudShipments] = useState<Shipment[]>([]);
  const [cloudAlerts, setCloudAlerts] = useState<FraudAlert[]>([]);
  const [cloudCheckpoints, setCloudCheckpoints] = useState<Checkpoint[]>([]);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);

  const storageMode: 'cloud' | 'preview' = firebaseUser ? 'cloud' : 'preview';
  const activeRole = firebaseUser ? cloudRole : previewState.activeRole;

  useEffect(() => {
    if (storageMode === 'preview') {
      writePreviewState(previewState);
    }
  }, [previewState, storageMode]);

  // Firebase Auth listener & one-time user profile + initial personnel bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (user) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            const batch = writeBatch(db);
            batch.set(userRef, {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || 'Facility Operator',
              activeRole: 'admin',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            // Seed default personnel once on initial account creation
            const defaults = buildDefaultPersonnel(user.uid, new Date().toISOString());
            for (const person of defaults) {
              const pId = createSafeId('pers');
              batch.set(doc(db, 'authorized_personnel', pId), {
                ...person,
                id: pId,
                ownerId: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }

            await batch.commit();
            setCloudRole('admin');
          } else {
            const data = snap.data();
            const role = data.activeRole;
            if (role === 'admin' || role === 'driver' || role === 'officer') {
              setCloudRole(role);
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
        }
      }
    });
    return unsub;
  }, []);

  // Firestore real-time listeners (strictly gated on authReady && firebaseUser)
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setCloudPersonnel([]);
      setCloudShipments([]);
      setCloudAlerts([]);
      return;
    }

    const uid = firebaseUser.uid;
    const isAdminEmail =
      firebaseUser.email === ADMIN_EMAIL && firebaseUser.emailVerified === true;

    const personnelQuery = isAdminEmail
      ? query(collection(db, 'authorized_personnel'), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, 'authorized_personnel'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );

    const shipmentsQuery = isAdminEmail
      ? query(collection(db, 'shipments'), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, 'shipments'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );

    const alertsQuery = isAdminEmail
      ? query(collection(db, 'fraud_alerts'), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, 'fraud_alerts'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );

    const unsubPersonnel = onSnapshot(
      personnelQuery,
      (snap) => {
        const rows = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            fullName: String(data.fullName || ''),
            employeeId: String(data.employeeId || ''),
            companyName: String(data.companyName || ''),
            role: data.role === 'Receiver' ? 'Receiver' : 'Driver',
            status: (data.status as PersonnelStatus) || 'Active',
            portraitDataUrl: String(data.portraitDataUrl || ''),
            webauthnCredentialId: String(data.webauthnCredentialId || ''),
            webauthnType: (data.webauthnType as WebAuthnType) || 'none',
            createdAt: formatFirestoreTimestamp(data.createdAt),
            updatedAt: formatFirestoreTimestamp(data.updatedAt),
          } satisfies AuthorizedPersonnel;
        });
        setCloudPersonnel(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'authorized_personnel')
    );

    const unsubShipments = onSnapshot(
      shipmentsQuery,
      (snap) => {
        const rows = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            manifestId: String(data.manifestId || ''),
            cargoDescription: String(data.cargoDescription || ''),
            sealNumber: String(data.sealNumber || ''),
            originFactory: String(data.originFactory || ''),
            destinationWarehouse: String(data.destinationWarehouse || ''),
            originLat: Number(data.originLat || 0),
            originLng: Number(data.originLng || 0),
            destLat: Number(data.destLat || 0),
            destLng: Number(data.destLng || 0),
            currentLat: Number(data.currentLat || 0),
            currentLng: Number(data.currentLng || 0),
            driverId: String(data.driverId || ''),
            receiverId: String(data.receiverId || ''),
            status: (data.status as ShipmentStatus) || 'Scheduled',
            gateLockState: (data.gateLockState as Shipment['gateLockState']) || 'LOCKED',
            createdAt: formatFirestoreTimestamp(data.createdAt),
            updatedAt: formatFirestoreTimestamp(data.updatedAt),
          } satisfies Shipment;
        });
        setCloudShipments(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shipments')
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        const rows = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            shipmentId: String(data.shipmentId || ''),
            manifestId: String(data.manifestId || ''),
            expectedPersonName: String(data.expectedPersonName || ''),
            failureStage: (data.failureStage as FailureStage) || 'Facial Biometric Mismatch',
            severity: data.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
            confidenceScore: Number(data.confidenceScore || 0),
            discrepancyNotes: String(data.discrepancyNotes || ''),
            snapshotDataUrl: String(data.snapshotDataUrl || ''),
            lat: Number(data.lat || 0),
            lng: Number(data.lng || 0),
            officerId: String(data.officerId || ''),
            resolved: Boolean(data.resolved),
            resolutionNotes: String(data.resolutionNotes || ''),
            createdAt: formatFirestoreTimestamp(data.createdAt),
            updatedAt: formatFirestoreTimestamp(data.updatedAt),
          } satisfies FraudAlert;
        });
        setCloudAlerts(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'fraud_alerts')
    );

    return () => {
      unsubPersonnel();
      unsubShipments();
      unsubAlerts();
    };
  }, [authReady, firebaseUser]);

  // Checkpoints listener for selected shipment
  useEffect(() => {
    if (!authReady || !firebaseUser || !selectedShipmentId) {
      setCloudCheckpoints([]);
      return;
    }

    const uid = firebaseUser.uid;
    const isAdminEmail =
      firebaseUser.email === ADMIN_EMAIL && firebaseUser.emailVerified === true;

    const cpPath = `shipments/${selectedShipmentId}/checkpoints`;
    const cpQuery = isAdminEmail
      ? query(collection(db, cpPath), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, cpPath),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );

    const unsub = onSnapshot(
      cpQuery,
      (snap) => {
        const rows = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            shipmentId: String(data.shipmentId || selectedShipmentId),
            eventType: (data.eventType as CheckpointEventType) || 'GPS Telemetry Ping',
            locationLabel: String(data.locationLabel || ''),
            lat: Number(data.lat || 0),
            lng: Number(data.lng || 0),
            actorName: String(data.actorName || ''),
            notes: String(data.notes || ''),
            createdAt: formatFirestoreTimestamp(data.createdAt),
          } satisfies Checkpoint;
        });
        setCloudCheckpoints(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, cpPath)
    );

    return unsub;
  }, [authReady, firebaseUser, selectedShipmentId]);

  const personnel = firebaseUser ? cloudPersonnel : previewState.personnel;
  const shipments = firebaseUser ? cloudShipments : previewState.shipments;
  const fraudAlerts = firebaseUser ? cloudAlerts : previewState.fraudAlerts;

  // Auto-select first shipment when available
  useEffect(() => {
    if (shipments.length > 0 && (!selectedShipmentId || !shipments.some((s) => s.id === selectedShipmentId))) {
      setSelectedShipmentId(shipments[0].id);
    } else if (shipments.length === 0 && selectedShipmentId) {
      setSelectedShipmentId(null);
    }
  }, [shipments, selectedShipmentId]);

  const checkpoints = useMemo(() => {
    if (firebaseUser) return cloudCheckpoints;
    if (!selectedShipmentId) return [];
    return previewState.checkpoints
      .filter((c) => c.shipmentId === selectedShipmentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [firebaseUser, cloudCheckpoints, previewState.checkpoints, selectedShipmentId]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
      throw err;
    }
  };

  const signOutAccount = async () => {
    await signOut(auth);
  };

  const setActiveRole = async (role: UserRole) => {
    if (!firebaseUser) {
      setPreviewState((prev) => ({ ...prev, activeRole: role }));
    } else {
      setCloudRole(role);
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          activeRole: role,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }

    if (role === 'officer') setActiveTab('gate-scanner');
    else if (role === 'driver') setActiveTab('fleet-tracker');
    else setActiveTab('overview');
  };

  const addPersonnel: VaultContextValue['addPersonnel'] = async (input, webauthn) => {
    const validationErr = validatePersonnelInput(input);
    if (validationErr) {
      throw new Error(validationErr);
    }

    const id = createSafeId('pers');
    const nowIso = new Date().toISOString();
    const ownerId = firebaseUser ? firebaseUser.uid : 'preview_operator';

    const record: AuthorizedPersonnel = {
      id,
      ownerId,
      fullName: input.fullName.trim(),
      employeeId: input.employeeId.trim(),
      companyName: input.companyName.trim(),
      role: input.role,
      status: input.status,
      portraitDataUrl: input.portraitDataUrl,
      webauthnCredentialId: webauthn?.credentialId || '',
      webauthnType: webauthn?.type || 'none',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        personnel: [record, ...prev.personnel],
      }));
      return record;
    }

    try {
      const { setDoc } = await import('firebase/firestore');
      await setDoc(doc(db, 'authorized_personnel', id), {
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `authorized_personnel/${id}`);
    }
  };

  const updatePersonnel: VaultContextValue['updatePersonnel'] = async (id, patch) => {
    const cleanPatch: PersonnelEditablePatch = { ...patch };
    if (typeof cleanPatch.fullName === 'string') cleanPatch.fullName = cleanPatch.fullName.trim();
    if (typeof cleanPatch.employeeId === 'string') cleanPatch.employeeId = cleanPatch.employeeId.trim();
    if (typeof cleanPatch.companyName === 'string') cleanPatch.companyName = cleanPatch.companyName.trim();

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        personnel: prev.personnel.map((p) =>
          p.id === id ? { ...p, ...cleanPatch, updatedAt: new Date().toISOString() } : p
        ),
      }));
      return;
    }

    try {
      await updateDoc(doc(db, 'authorized_personnel', id), {
        ...cleanPatch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `authorized_personnel/${id}`);
    }
  };

  const removePersonnel: VaultContextValue['removePersonnel'] = async (id) => {
    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        personnel: prev.personnel.filter((p) => p.id !== id),
      }));
      return;
    }

    try {
      await deleteDoc(doc(db, 'authorized_personnel', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `authorized_personnel/${id}`);
    }
  };

  const createManifest: VaultContextValue['createManifest'] = async (input) => {
    const validationErr = validateManifestInput(input);
    if (validationErr) {
      throw new Error(validationErr);
    }

    const id = createSafeId('ship');
    const cpId = createSafeId('chk');
    const nowIso = new Date().toISOString();
    const ownerId = firebaseUser ? firebaseUser.uid : 'preview_operator';

    const record: Shipment = {
      id,
      ownerId,
      manifestId: input.manifestId.trim().toUpperCase(),
      cargoDescription: input.cargoDescription.trim(),
      sealNumber: input.sealNumber.trim().toUpperCase(),
      originFactory: input.originFactory.trim(),
      destinationWarehouse: input.destinationWarehouse.trim(),
      originLat: input.originLat,
      originLng: input.originLng,
      destLat: input.destLat,
      destLng: input.destLng,
      currentLat: input.originLat,
      currentLng: input.originLng,
      driverId: input.driverId,
      receiverId: input.receiverId,
      status: 'Scheduled',
      gateLockState: 'LOCKED',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const initialCp: Checkpoint = {
      id: cpId,
      ownerId,
      shipmentId: id,
      eventType: 'Manifest Created',
      locationLabel: record.originFactory,
      lat: record.originLat,
      lng: record.originLng,
      actorName: firebaseUser?.displayName || 'Factory Dispatcher',
      notes: `High-value seal ${record.sealNumber} registered for ${record.manifestId}`,
      createdAt: nowIso,
    };

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        shipments: [record, ...prev.shipments],
        checkpoints: [initialCp, ...prev.checkpoints],
      }));
      setSelectedShipmentId(id);
      return record;
    }

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'shipments', id), {
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `shipments/${id}/checkpoints`, cpId), {
        ...initialCp,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setSelectedShipmentId(id);
      return record;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shipments/${id}`);
    }
  };

  const updateShipmentProgress: VaultContextValue['updateShipmentProgress'] = async ({
    shipmentId,
    lat,
    lng,
    status,
    eventType,
    locationLabel,
    actorName,
    notes,
  }) => {
    const cpId = createSafeId('chk');
    const nowIso = new Date().toISOString();
    const ownerId = firebaseUser ? firebaseUser.uid : 'preview_operator';

    const cp: Checkpoint = {
      id: cpId,
      ownerId,
      shipmentId,
      eventType,
      locationLabel: locationLabel.slice(0, 120),
      lat,
      lng,
      actorName: actorName.slice(0, 100),
      notes: notes.slice(0, 300),
      createdAt: nowIso,
    };

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        shipments: prev.shipments.map((s) =>
          s.id === shipmentId
            ? {
                ...s,
                currentLat: lat,
                currentLng: lng,
                status: status ?? s.status,
                updatedAt: nowIso,
              }
            : s
        ),
        checkpoints: [cp, ...prev.checkpoints],
      }));
      return;
    }

    try {
      const batch = writeBatch(db);
      const patch: Record<string, unknown> = {
        currentLat: lat,
        currentLng: lng,
        updatedAt: serverTimestamp(),
      };
      if (status) patch.status = status;

      batch.update(doc(db, 'shipments', shipmentId), patch);
      batch.set(doc(db, `shipments/${shipmentId}/checkpoints`, cpId), {
        ...cp,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shipments/${shipmentId}`);
    }
  };

  const completeGateRelease: VaultContextValue['completeGateRelease'] = async ({
    shipmentId,
    actorName,
    notes,
    lat,
    lng,
  }) => {
    const cpId = createSafeId('chk');
    const nowIso = new Date().toISOString();
    const ownerId = firebaseUser ? firebaseUser.uid : 'preview_operator';

    const cp: Checkpoint = {
      id: cpId,
      ownerId,
      shipmentId,
      eventType: 'Custody Transferred',
      locationLabel: 'Delivery Drop-off',
      lat,
      lng,
      actorName: actorName.slice(0, 100),
      notes: notes.slice(0, 300),
      createdAt: nowIso,
    };

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        shipments: prev.shipments.map((s) =>
          s.id === shipmentId
            ? {
                ...s,
                currentLat: lat,
                currentLng: lng,
                status: 'Verified & Completed',
                gateLockState: 'VERIFIED RELEASED',
                updatedAt: nowIso,
              }
            : s
        ),
        checkpoints: [cp, ...prev.checkpoints],
      }));
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shipments', shipmentId), {
        currentLat: lat,
        currentLng: lng,
        status: 'Verified & Completed',
        gateLockState: 'VERIFIED RELEASED',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `shipments/${shipmentId}/checkpoints`, cpId), {
        ...cp,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shipments/${shipmentId}`);
    }
  };

  const logFraudAlert: VaultContextValue['logFraudAlert'] = async (params) => {
    const alertId = createSafeId('alrt');
    const cpId = createSafeId('chk');
    const nowIso = new Date().toISOString();
    const ownerId = firebaseUser ? firebaseUser.uid : 'preview_operator';

    const alertRecord: FraudAlert = {
      id: alertId,
      ownerId,
      shipmentId: params.shipmentId,
      manifestId: params.manifestId,
      expectedPersonName: params.expectedPersonName.slice(0, 100),
      failureStage: params.failureStage,
      severity: params.failureStage === 'Status Lockout' ? 'CRITICAL' : 'HIGH',
      confidenceScore: Math.max(0, Math.min(100, Math.round(params.confidenceScore))),
      discrepancyNotes: params.discrepancyNotes.slice(0, 500),
      snapshotDataUrl: params.snapshotDataUrl.slice(0, 120000),
      lat: params.lat,
      lng: params.lng,
      officerId: params.officerId.slice(0, 100),
      resolved: false,
      resolutionNotes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const cp: Checkpoint = {
      id: cpId,
      ownerId,
      shipmentId: params.shipmentId,
      eventType: 'Biometric Verification Failed',
      locationLabel: 'Delivery Check',
      lat: params.lat,
      lng: params.lng,
      actorName: params.officerId.slice(0, 100),
      notes: `${params.failureStage}: ${params.discrepancyNotes}`.slice(0, 300),
      createdAt: nowIso,
    };

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        fraudAlerts: [alertRecord, ...prev.fraudAlerts],
        shipments: prev.shipments.map((s) =>
          s.id === params.shipmentId
            ? {
                ...s,
                status: 'Security Alert',
                gateLockState: 'HANDOFF BLOCKED',
                updatedAt: nowIso,
              }
            : s
        ),
        checkpoints: [cp, ...prev.checkpoints],
      }));
      return alertRecord;
    }

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'fraud_alerts', alertId), {
        ...alertRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'shipments', params.shipmentId), {
        status: 'Security Alert',
        gateLockState: 'HANDOFF BLOCKED',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, `shipments/${params.shipmentId}/checkpoints`, cpId), {
        ...cp,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return alertRecord;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `fraud_alerts/${alertId}`);
    }
  };

  const resolveFraudAlert: VaultContextValue['resolveFraudAlert'] = async (
    alertId,
    resolutionNotes
  ) => {
    const cleanNotes = resolutionNotes.trim().slice(0, 300) || 'Reviewed and cleared by Security Admin';
    const nowIso = new Date().toISOString();

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        fraudAlerts: prev.fraudAlerts.map((a) =>
          a.id === alertId
            ? { ...a, resolved: true, resolutionNotes: cleanNotes, updatedAt: nowIso }
            : a
        ),
      }));
      return;
    }

    try {
      await updateDoc(doc(db, 'fraud_alerts', alertId), {
        resolved: true,
        resolutionNotes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `fraud_alerts/${alertId}`);
    }
  };

  const seedSampleFactoryData = async (): Promise<string> => {
    const nowIso = new Date().toISOString();
    const ownerId = firebaseUser ? firebaseUser.uid : 'preview_operator';

    const existingDrivers = personnel.filter((p) => p.role === 'Driver');
    const existingReceivers = personnel.filter((p) => p.role === 'Receiver');

    const newPersonnel: AuthorizedPersonnel[] = [];
    let driver = existingDrivers[0];
    let receiver = existingReceivers[0];

    if (!driver) {
      driver = {
        id: createSafeId('pers'),
        ownerId,
        fullName: 'Juan Dela Cruz',
        employeeId: 'DRV-101',
        companyName: 'Manila Rapid Freight Corp.',
        role: 'Driver',
        status: 'Active',
        portraitDataUrl: createSamplePortraitBadge('JD', '#1E293B'),
        webauthnCredentialId: 'sw_DRV-101_default',
        webauthnType: 'software-token',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      newPersonnel.push(driver);
    }

    if (!receiver) {
      receiver = {
        id: createSafeId('pers'),
        ownerId,
        fullName: 'Claudette Cansanay',
        employeeId: 'RCV-202',
        companyName: 'Vault Receiving Operations',
        role: 'Receiver',
        status: 'Active',
        portraitDataUrl: createSamplePortraitBadge('CC', '#334155'),
        webauthnCredentialId: 'sw_RCV-202_default',
        webauthnType: 'software-token',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      newPersonnel.push(receiver);
    }

    const s1Id = createSafeId('ship');
    const s2Id = createSafeId('ship');
    const cp1Id = createSafeId('chk');
    const cp2Id = createSafeId('chk');

    const sampleShipments: Shipment[] = [
      {
        id: s1Id,
        ownerId,
        manifestId: `CGV-${Math.floor(1000 + Math.random() * 8999)}-A`,
        cargoDescription: 'High-Density Silicon Wafer Cassettes (Lot 44B)',
        sealNumber: `SL-${Math.floor(10000 + Math.random() * 89999)}`,
        originFactory: 'Fremont Semiconductor Fab 1',
        destinationWarehouse: 'Oakland Port Vault B',
        originLat: 37.5485,
        originLng: -121.9886,
        destLat: 37.7955,
        destLng: -122.2792,
        currentLat: 37.6812,
        currentLng: -122.1424,
        driverId: driver.id,
        receiverId: receiver.id,
        status: 'In Transit',
        gateLockState: 'LOCKED',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: s2Id,
        ownerId,
        manifestId: `CGV-${Math.floor(1000 + Math.random() * 8999)}-B`,
        cargoDescription: 'Cryogenic Actuator Subassemblies (Crate 09)',
        sealNumber: `SL-${Math.floor(10000 + Math.random() * 89999)}`,
        originFactory: 'San Jose Assembly Annex',
        destinationWarehouse: 'Oakland Port Vault B',
        originLat: 37.3382,
        originLng: -121.8863,
        destLat: 37.7955,
        destLng: -122.2792,
        currentLat: 37.7955,
        currentLng: -122.2792,
        driverId: driver.id,
        receiverId: receiver.id,
        status: 'At Gate - Pending Verification',
        gateLockState: 'HANDOFF BLOCKED',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    const sampleCheckpoints: Checkpoint[] = [
      {
        id: cp1Id,
        ownerId,
        shipmentId: s1Id,
        eventType: 'Departed Origin',
        locationLabel: 'Fremont Fab 1 Outbound Gate',
        lat: 37.5485,
        lng: -121.9886,
        actorName: driver.fullName,
        notes: 'Package seal checked before departure.',
        createdAt: nowIso,
      },
      {
        id: cp2Id,
        ownerId,
        shipmentId: s2Id,
        eventType: 'Arrived at Gate',
        locationLabel: 'Oakland Port Vault B — Dock 4',
        lat: 37.7955,
        lng: -122.2792,
        actorName: driver.fullName,
        notes: 'Waiting for receiver face check and 2-step delivery details.',
        createdAt: nowIso,
      },
    ];

    if (!firebaseUser) {
      setPreviewState((prev) => ({
        ...prev,
        personnel: [...newPersonnel, ...prev.personnel],
        shipments: [...sampleShipments, ...prev.shipments],
        checkpoints: [...sampleCheckpoints, ...prev.checkpoints],
      }));
      setSelectedShipmentId(s2Id);
      return `Loaded 2 sample deliveries (${sampleShipments[0].manifestId}, ${sampleShipments[1].manifestId}).`;
    }

    try {
      const batch = writeBatch(db);
      for (const p of newPersonnel) {
        batch.set(doc(db, 'authorized_personnel', p.id), {
          ...p,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const s of sampleShipments) {
        batch.set(doc(db, 'shipments', s.id), {
          ...s,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const c of sampleCheckpoints) {
        batch.set(doc(db, `shipments/${c.shipmentId}/checkpoints`, c.id), {
          ...c,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setSelectedShipmentId(s2Id);
      return `Loaded 2 sample deliveries (${sampleShipments[0].manifestId}, ${sampleShipments[1].manifestId}) to Cloud Firestore.`;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_sample_factory_data');
    }
  };

  const value: VaultContextValue = {
    authReady,
    firebaseUser,
    storageMode,
    activeRole,
    activeTab,
    setActiveTab,
    setActiveRole,
    signInWithGoogle,
    signOutAccount,
    authError,
    personnel,
    shipments,
    fraudAlerts,
    selectedShipmentId,
    setSelectedShipmentId,
    checkpoints,
    addPersonnel,
    updatePersonnel,
    removePersonnel,
    createManifest,
    updateShipmentProgress,
    completeGateRelease,
    logFraudAlert,
    resolveFraudAlert,
    seedSampleFactoryData,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within VaultProvider.');
  }
  return ctx;
}
