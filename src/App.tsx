import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  ScanFace,
  Shield,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FleetTracker } from './components/FleetTracker';
import { FraudAlertsLog } from './components/FraudAlertsLog';
import { GateScanner } from './components/GateScanner';
import { MapsProviderWrapper } from './components/GoogleMapsRouteHelpers';
import { HaulManifests } from './components/HaulManifests';
import { OperationsOverview } from './components/OperationsOverview';
import { PersonnelRegistry } from './components/PersonnelRegistry';
import { ReceiverTrackingView } from './components/ReceiverTrackingView';
import { useVault, VaultProvider } from './context/VaultContext';
import type { NavTab, UserRole } from './types';
import { buildTrackingUrl, parseTrackingParams } from './utils/verification';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'gate-scanner', label: 'Verify Delivery', icon: ScanFace },
  { id: 'fleet-tracker', label: 'Live Tracking', icon: MapPin },
  { id: 'manifests', label: 'Deliveries', icon: FileText },
  { id: 'personnel', label: 'People & Drivers', icon: Users },
  { id: 'fraud-alerts', label: 'Security Alerts', icon: ShieldAlert },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Manager / Admin',
  driver: 'Delivery Driver',
  officer: 'Verification Officer',
};

function VaultShell() {
  const {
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
    fraudAlerts,
    seedSampleFactoryData,
  } = useVault();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [quotaBannerVisible, setQuotaBannerVisible] = useState(false);
  const [trackingRoute, setTrackingRoute] = useState<{
    manifestId: string;
    sealNumber: string;
  } | null>(() => (typeof window !== 'undefined' ? parseTrackingParams(window.location.search) : null));

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaBannerVisible(true);
    const onPopState = () => {
      setTrackingRoute(parseTrackingParams(window.location.search));
    };
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const openTrackingView = (manifestId: string, sealNumber: string) => {
    const next = {
      manifestId: manifestId.trim().toUpperCase(),
      sealNumber: sealNumber.trim().toUpperCase(),
    };
    setTrackingRoute(next);
    if (typeof window !== 'undefined') {
      const nextUrl = buildTrackingUrl(window.location.origin, next.manifestId, next.sealNumber);
      window.history.pushState({}, '', nextUrl);
    }
  };

  const exitTrackingView = () => {
    setTrackingRoute(null);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', window.location.pathname || '/');
    }
  };

  const openAlertCount = fraudAlerts.filter((a) => !a.resolved).length;
  const activeNavTitle = NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Overview';

  const handleSeed = async () => {
    setSeeding(true);
    setSeedNotice(null);
    try {
      const msg = await seedSampleFactoryData();
      setSeedNotice(msg);
    } catch (err) {
      setSeedNotice(err instanceof Error ? err.message : 'Failed to seed sample data.');
    } finally {
      setSeeding(false);
    }
  };

  const quotaBanner = quotaBannerVisible && (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full bg-amber-100 border-b border-amber-300 text-amber-950 px-4 py-2.5 text-xs flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-800" />
        <span>
          Google Maps daily quota exceeded. See the{' '}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline"
          >
            maps developer site
          </a>{' '}
          to increase quota.
        </span>
      </div>
      <button
        type="button"
        aria-label="Dismiss Google Maps quota banner"
        onClick={() => setQuotaBannerVisible(false)}
        className="text-amber-900 hover:text-amber-950"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );

  if (trackingRoute) {
    return (
      <div>
        {quotaBanner}
        <ReceiverTrackingView
          initialManifestId={trackingRoute.manifestId}
          initialSealNumber={trackingRoute.sealNumber}
          onExitTracking={exitTrackingView}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {quotaBanner}
      <div className="flex-1 flex min-h-0">
        {/* Mobile Sidebar Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 bg-slate-950/60 z-30 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Deep Slate Navigation Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-100 border-r border-slate-800 flex flex-col justify-between transition-transform duration-150 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div>
            <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-emerald-400 shrink-0" />
                <span className="text-base font-bold tracking-tight text-white whitespace-nowrap">
                  CargoGuard Vault
                </span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="lg:hidden p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Primary navigation" className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium rounded transition-colors ${
                      isActive
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'fraud-alerts' && openAlertCount > 0 && (
                      <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 bg-red-600 text-white rounded">
                        {openAlertCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Role Switcher & Firebase Auth Panel */}
          <div className="p-3 border-t border-slate-800 space-y-3">
            <div>
              <label
                htmlFor="demo-role-switcher"
                className="block text-[11px] font-medium text-slate-400 mb-1.5"
              >
                Switch View
              </label>
              <select
                id="demo-role-switcher"
                value={activeRole}
                onChange={(e) => void setActiveRole(e.target.value as UserRole)}
                className="w-full px-2.5 py-2 text-xs bg-slate-800 border border-slate-700 text-white rounded focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="admin">Manager / Admin</option>
                <option value="driver">Delivery Driver</option>
                <option value="officer">Verification Officer</option>
              </select>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Storage</span>
                <span className="font-mono text-slate-200">
                  {storageMode === 'cloud' ? 'Cloud Firestore' : 'Local Preview'}
                </span>
              </div>

              {!authReady ? (
                <p className="text-xs text-slate-400">Checking session...</p>
              ) : firebaseUser ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-200 truncate" title={firebaseUser.email || ''}>
                    {firebaseUser.displayName || firebaseUser.email}
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOutAccount()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 rounded hover:bg-slate-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white text-slate-900 rounded hover:bg-slate-100"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in with Google
                </button>
              )}
              {authError && <p className="text-[11px] text-red-400 break-words">{authError}</p>}
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 text-slate-700 border border-slate-200 rounded hover:bg-slate-50"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
                  <span className="hidden sm:inline">{ROLE_LABELS[activeRole]}</span>
                  <span className="hidden sm:inline" aria-hidden="true">/</span>
                  <span className="text-slate-900 font-semibold truncate">{activeNavTitle}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeed()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                {seeding ? (
                  'Loading...'
                ) : (
                  <span>
                    Load Sample <span className="hidden sm:inline">Delivery </span>Data
                  </span>
                )}
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-4">
            {seedNotice && (
              <div className="px-4 py-2.5 bg-slate-900 text-white text-xs rounded flex items-center justify-between gap-3">
                <span>{seedNotice}</span>
                <button
                  type="button"
                  aria-label="Dismiss notice"
                  onClick={() => setSeedNotice(null)}
                  className="text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {activeTab === 'overview' && <OperationsOverview />}
            {activeTab === 'gate-scanner' && <GateScanner />}
            {activeTab === 'fleet-tracker' && (
              <FleetTracker onOpenTrackingLink={openTrackingView} />
            )}
            {activeTab === 'manifests' && (
              <HaulManifests onOpenTrackingLink={openTrackingView} />
            )}
            {activeTab === 'personnel' && <PersonnelRegistry />}
            {activeTab === 'fraud-alerts' && <FraudAlertsLog />}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MapsProviderWrapper>
        <VaultProvider>
          <VaultShell />
        </VaultProvider>
      </MapsProviderWrapper>
    </ErrorBoundary>
  );
}
