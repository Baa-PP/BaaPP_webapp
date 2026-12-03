import { Suspense, lazy, type ReactNode, useEffect, useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  clearSession,
  onForbiddenError,
  onSessionCleared,
  onSessionRefreshed,
  type ApiError,
  type ForbiddenEvent,
} from './api/client';
import {
  canAnalytics,
  canEditRanch,
  canInventory,
  canManageWorkers,
  canSabana,
  canExportSabana,
  canViewBirths,
  defaultRoute,
  getAllowedRouteRedirect,
  getPageTitle,
  hasAnyModuleAccess,
  isAuditRole,
} from './auth/permissions';
import {
  mergeLatestTokens,
  readSession,
  syncTokensToSessionStorage,
  writeSession,
  type Session,
} from './auth/session';
import { RanchContextNotice } from './components/RanchContextNotice';
import { LoginPage } from './features/auth/LoginPage';
import { BirthsView } from './features/births/BirthsView';
import { HomeMenuView } from './features/home/HomeMenuView';
import { AnimalCertificate } from './features/inventory/AnimalCertificate';
import { fetchAnimalDetail } from './features/inventory/inventoryApi';
import { InventoryView } from './features/inventory/InventoryView';
import { fetchAccessibleRanches } from './features/ranch/ranchApi';
import { RanchProfileForm } from './features/ranch/RanchProfileForm';
import { WorkerManagement } from './features/workers/WorkerManagement';
import { PortalShell } from './layout/PortalShell';
import { useRanchContextStore, type Ranch } from './store/useRanchContextStore';

const ReproductiveAnalyticsView = lazy(() =>
  import('./features/analytics/ReproductiveAnalyticsView').then((mod) => ({
    default: mod.ReproductiveAnalyticsView,
  }))
);
const MortalityWeaningView = lazy(() =>
  import('./features/analytics/MortalityWeaningView').then((mod) => ({
    default: mod.MortalityWeaningView,
  }))
);
const GrowthAnalyticsView = lazy(() =>
  import('./features/analytics/GrowthAnalyticsView').then((mod) => ({
    default: mod.GrowthAnalyticsView,
  }))
);
const PendingWeaningsView = lazy(() =>
  import('./features/analytics/PendingWeaningsView').then((mod) => ({
    default: mod.PendingWeaningsView,
  }))
);
const UnproductiveFemalesView = lazy(() =>
  import('./features/analytics/UnproductiveFemalesView').then((mod) => ({
    default: mod.UnproductiveFemalesView,
  }))
);
const SabanaView = lazy(() =>
  import('./features/sabana/SabanaView').then((mod) => ({
    default: mod.SabanaView,
  }))
);

function getRouteFromHash(): string {
  return location.hash.replace(/^#\/?/, '') || 'inicio';
}

function LazyPanel({
  message,
  children,
}: {
  message: string;
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <section className="empty-panel" role="status" aria-live="polite">
          <p className="muted">{message}</p>
        </section>
      }
    >
      {children}
    </Suspense>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        const status = (error as Partial<ApiError> | null)?.status;
        if (status === 400 || status === 401 || status === 403 || status === 404) {
          return false;
        }
        return failureCount < 1;
      },
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PortalApp />
    </QueryClientProvider>
  );
}

function PortalApp() {
  const qc = useQueryClient();
  const {
    activeRanchId,
    availableRanches,
    setActiveRanchId,
    setAvailableRanches,
  } = useRanchContextStore();
  const [session, setSession] = useState<Session | null>(readSession);
  const [url, setUrl] = useState(getRouteFromHash);
  const [forbiddenAlert, setForbiddenAlert] = useState<ForbiddenEvent | null>(
    null
  );

  useEffect(() => {
    const syncRoute = () => setUrl(getRouteFromHash());
    addEventListener('hashchange', syncRoute);
    return () => removeEventListener('hashchange', syncRoute);
  }, []);

  // Sync persisted session into sessionStorage (for apiFetch) and useRanchContextStore
  useEffect(() => {
    if (!session) {
      setAvailableRanches([]);
      setActiveRanchId(null);
      return;
    }
    syncTokensToSessionStorage(session, false);
    if (session.ranches.length > 0) {
      setAvailableRanches(session.ranches);
    }
    if (session.activeRanchId) {
      setActiveRanchId(session.activeRanchId);
    }
  }, [session?.username]);

  // Keep sessionStorage activeRanchId synchronized with store changes without overwriting refreshed tokens
  useEffect(() => {
    if (!session) return;
    const nextRanchId =
      useRanchContextStore.getState().activeRanchId ?? undefined;
    if (readSession()?.activeRanchId === nextRanchId) return;
    writeSession(mergeLatestTokens(session, nextRanchId));
  }, [activeRanchId, session]);

  // Keep React state synchronized when WEB-002 apiFetch refreshes/expires the session or BE-002 rejects 403
  useEffect(() => {
    const unsubCleared = onSessionCleared(() => {
      setAvailableRanches([]);
      qc.clear();
      setSession(null);
      setForbiddenAlert(null);
      if (location.hash !== '#/login') location.hash = '/login';
    });
    const unsubRefreshed = onSessionRefreshed(
      ({ accessToken, refreshToken }) => {
        setSession((prev) =>
          prev
            ? {
                ...prev,
                accessToken,
                refreshToken: refreshToken ?? prev.refreshToken,
              }
            : null
        );
      }
    );
    const unsubForbidden = onForbiddenError((event) => {
      setForbiddenAlert(event);
    });
    return () => {
      unsubCleared();
      unsubRefreshed();
      unsubForbidden();
    };
  }, [qc, setAvailableRanches]);

  // Route guard (WEB-004)
  useEffect(() => {
    const redirect = getAllowedRouteRedirect(session, url);
    if (redirect) {
      location.hash = redirect;
    }
  }, [session, url]);

  const ranchesQuery = useQuery({
    queryKey: ['ranches', session?.username],
    queryFn: fetchAccessibleRanches,
    enabled: Boolean(session),
  });

  useEffect(() => {
    if (!ranchesQuery.data) return;
    setAvailableRanches(ranchesQuery.data);
  }, [ranchesQuery.data, setAvailableRanches]);

  const detail = url.startsWith('inventario/');
  const detailId = detail ? url.slice(11) : '';
  const showInventory = Boolean(session && canInventory(session));

  const animalQuery = useQuery({
    queryKey: ['animal', session?.username, activeRanchId, detailId] as const,
    queryFn: ({ queryKey }) =>
      fetchAnimalDetail(detailId, queryKey[2] ?? undefined),
    enabled: Boolean(showInventory && detail && detailId && activeRanchId),
  });

  function handleRanchChange(ranchId: string) {
    const nextId = ranchId || null;
    setForbiddenAlert(null);
    setActiveRanchId(nextId);
    if (session) {
      const updated = mergeLatestTokens(session, nextId ?? undefined);
      setSession(updated);
      writeSession(updated);
    }
    // WEB-005: invalidate all queries so every view refreshes for the new ranch without re-login
    qc.invalidateQueries();
  }

  function handleRanchSaved(updated: Ranch) {
    const { availableRanches: currentList, activeRanchId: currentActiveId } =
      useRanchContextStore.getState();
    const exists = currentList.some((r) => r.id === updated.id);
    const nextList = exists
      ? currentList.map((r) => (r.id === updated.id ? { ...r, ...updated } : r))
      : [...currentList, updated];
    setAvailableRanches(nextList);
    if (session) {
      const merged = mergeLatestTokens(session, currentActiveId ?? updated.id);
      const nextSession: Session = { ...merged, ranches: nextList };
      setSession(nextSession);
      writeSession(nextSession);
    }
    qc.invalidateQueries({ queryKey: ['ranches'] });
    qc.invalidateQueries({ queryKey: ['analytics'] });
  }

  function handleAuthenticated(persisted: Session) {
    qc.clear();
    if (persisted.ranches.length > 0) {
      setAvailableRanches(persisted.ranches);
    }
    setActiveRanchId(persisted.activeRanchId || null);
    setSession(persisted);
    location.hash = defaultRoute(persisted);
  }

  function handleLogout() {
    setForbiddenAlert(null);
    clearSession();
    location.hash = '/login';
  }

  const pageTitle = getPageTitle(session, url);
  useEffect(() => {
    document.title = `${pageTitle} · BaaPP (OviApp)`;
  }, [pageTitle]);

  if (!session || url === 'login') {
    return <LoginPage onAuthenticated={handleAuthenticated} />;
  }

  const multiRanch = isAuditRole(session.role);
  const canEdit = canEditRanch(session);
  const canWorkers = canManageWorkers(session);
  const canViewSabana = canSabana(session);
  const canExportSabanaReport = canExportSabana(session);
  const canViewAnalytics = canAnalytics(session);
  const hasModuleAccess = hasAnyModuleAccess(session);
  const isBirthsRoute =
    (url === 'auditoria-nacimientos' && multiRanch) ||
    (url === 'partos' && canViewBirths(session));

  const selectedRanch = activeRanchId
    ? (availableRanches.find((r) => r.id === activeRanchId) ?? null)
    : null;
  const animal = animalQuery.data ?? null;
  const animalLoading = animalQuery.isFetching;
  const animalError =
    animalQuery.error instanceof Error ? animalQuery.error.message : '';
  const ranchesError = ranchesQuery.isError
    ? ranchesQuery.error instanceof Error
      ? ranchesQuery.error.message
      : 'No se pudieron cargar los ranchos afiliados.'
    : '';
  const retryRanches = () => {
    void ranchesQuery.refetch();
  };

  const sharedRanchProps = {
    username: session.username,
    multiRanch,
    activeRanchId,
    ranchName: selectedRanch?.name,
    ranchesLoading: ranchesQuery.isFetching,
    ranchesError,
    onRetryRanches: retryRanches,
  };

  function renderMainContent(): ReactNode {
    if (!session) return null;

    if (!hasModuleAccess || url === 'sin-permisos') {
      return (
        <section className="empty-panel">
          <p className="eyebrow">Control de acceso</p>
          <h1>Sin módulos habilitados</h1>
          <p className="intro">
            Tu cuenta no tiene permisos habilitados para consultar módulos del
            portal web.
          </p>
        </section>
      );
    }

    if (url === 'inicio') {
      return <HomeMenuView {...sharedRanchProps} session={session} />;
    }

    if (url === 'sabana' && canViewSabana) {
      return (
        <LazyPanel message="Cargando tabla general…">
          <SabanaView {...sharedRanchProps} canExport={canExportSabanaReport} />
        </LazyPanel>
      );
    }

    if (url === 'indicadores' && canViewAnalytics) {
      return (
        <LazyPanel message="Cargando módulo de indicadores…">
          <ReproductiveAnalyticsView
            {...sharedRanchProps}
            ranchWeaningTargetDays={selectedRanch?.weaning_days_target}
          />
        </LazyPanel>
      );
    }

    if (url === 'mortalidad-destete' && canViewAnalytics) {
      return (
        <LazyPanel message="Cargando gráficas de mortalidad y destete…">
          <MortalityWeaningView {...sharedRanchProps} />
        </LazyPanel>
      );
    }

    if (url === 'crecimiento' && canViewAnalytics) {
      return (
        <LazyPanel message="Cargando curvas de peso y ranking GDP…">
          <GrowthAnalyticsView
            {...sharedRanchProps}
            canOpenAnimalDetail={showInventory}
          />
        </LazyPanel>
      );
    }

    if (url === 'destetes-pendientes' && canViewAnalytics) {
      return (
        <LazyPanel message="Cargando tablero de destetes pendientes…">
          <PendingWeaningsView
            {...sharedRanchProps}
            ranchWeaningTargetDays={selectedRanch?.weaning_days_target}
            canOpenAnimalDetail={showInventory}
            canEditRanch={canEdit}
          />
        </LazyPanel>
      );
    }

    if (url === 'vientres-improductivos' && canViewAnalytics) {
      return (
        <LazyPanel message="Cargando tablero de vientres improductivos…">
          <UnproductiveFemalesView
            {...sharedRanchProps}
            canOpenAnimalDetail={showInventory}
          />
        </LazyPanel>
      );
    }

    if (url === 'rancho' && canEdit) {
      return (
        <RanchProfileForm
          ranch={selectedRanch}
          loading={ranchesQuery.isFetching}
          error={
            ranchesQuery.isError
              ? ranchesQuery.error instanceof Error
                ? ranchesQuery.error.message
                : 'No se pudo cargar el perfil del rancho.'
              : ''
          }
          onRetry={retryRanches}
          onSaved={handleRanchSaved}
        />
      );
    }

    if (url === 'cuentas-rama' && canWorkers) {
      return (
        <WorkerManagement
          ranchId={activeRanchId ?? selectedRanch?.id ?? null}
          ranchName={selectedRanch?.name}
          ranchLoading={ranchesQuery.isFetching}
          ranchError={
            ranchesQuery.isError
              ? ranchesQuery.error instanceof Error
                ? ranchesQuery.error.message
                : 'No se pudo cargar la información del rancho.'
              : ''
          }
          onRetryRanch={retryRanches}
        />
      );
    }

    if (isBirthsRoute) {
      return <BirthsView {...sharedRanchProps} userRole={session.role} />;
    }

    if (detail) {
      return (
        <>
          <a className="back-button" href="#/inventario">
            ← Volver al inventario
          </a>
          {!activeRanchId ? (
            <RanchContextNotice
              eyebrow="Reseña del ejemplar"
              multiRanch={multiRanch}
              loading={ranchesQuery.isFetching}
              error={ranchesError}
              onRetry={retryRanches}
            />
          ) : animalLoading && !animal ? (
            <p className="muted">Cargando reseña del ejemplar…</p>
          ) : animalError ? (
            <section className="empty-panel detail-error-panel">
              <p className="error" role="alert">
                {animalError}
              </p>
              <button
                type="button"
                className="secondary-button"
                disabled={animalLoading}
                onClick={() => {
                  void animalQuery.refetch();
                }}
              >
                {animalLoading ? 'Reintentando…' : 'Reintentar'}
              </button>
            </section>
          ) : (
            animal && (
              <AnimalCertificate
                animal={animal}
                activeRanchId={activeRanchId}
                activeRanchOwner={selectedRanch?.owner_name}
                username={session.username}
              />
            )
          )}
        </>
      );
    }

    return showInventory ? <InventoryView {...sharedRanchProps} /> : null;
  }

  return (
    <PortalShell
      session={session}
      url={url}
      pageTitle={pageTitle}
      activeRanchId={activeRanchId}
      availableRanches={availableRanches}
      selectedRanch={selectedRanch}
      ranchesLoading={ranchesQuery.isFetching}
      ranchesError={ranchesQuery.isError}
      forbiddenAlert={forbiddenAlert}
      onRanchChange={handleRanchChange}
      onRetryRanches={retryRanches}
      onDismissForbidden={() => setForbiddenAlert(null)}
      onLogout={handleLogout}
    >
      {renderMainContent()}
    </PortalShell>
  );
}
