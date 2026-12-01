import type { ReactNode } from 'react';
import type { ForbiddenEvent } from '../api/client';
import { API_CONFIG_ERROR } from '../api/config';
import { translateRoleLabel } from '../api/errorMessages';
import {
  canAnalytics,
  canEditRanch,
  canInventory,
  canManageWorkers,
  canSabana,
  defaultRoute,
  isAuditRole,
} from '../auth/permissions';
import type { Session } from '../auth/session';
import type { Ranch } from '../store/useRanchContextStore';
import { formatDateTimeEs } from '../utils/formatters';

function focusMainContent(): void {
  const main = document.getElementById('main-content');
  if (!main) return;
  main.focus();
  if (typeof main.scrollIntoView === 'function') {
    main.scrollIntoView({ block: 'start' });
  }
}

export function SkipToContentLink() {
  return (
    <a
      className="skip-link"
      href="#main-content"
      onClick={(e) => {
        e.preventDefault();
        focusMainContent();
      }}
    >
      Saltar al contenido principal
    </a>
  );
}

function hasValidSync(value?: string): boolean {
  return Boolean(value && !Number.isNaN(new Date(value).getTime()));
}

interface NavItem {
  href: string;
  label: string;
  active: boolean;
  visible: boolean;
}

interface PortalShellProps {
  session: Session;
  url: string;
  pageTitle: string;
  activeRanchId: string | null;
  availableRanches: Ranch[];
  selectedRanch: Ranch | null;
  ranchesLoading: boolean;
  ranchesError: boolean;
  forbiddenAlert: ForbiddenEvent | null;
  onRanchChange: (ranchId: string) => void;
  onRetryRanches: () => void;
  onDismissForbidden: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function PortalShell({
  session,
  url,
  pageTitle,
  activeRanchId,
  availableRanches,
  selectedRanch,
  ranchesLoading,
  ranchesError,
  forbiddenAlert,
  onRanchChange,
  onRetryRanches,
  onDismissForbidden,
  onLogout,
  children,
}: PortalShellProps) {
  const multiRanch = isAuditRole(session.role);
  const showInventory = canInventory(session);
  const showSabana = canSabana(session);
  const showAnalytics = canAnalytics(session);
  const showEditRanch = canEditRanch(session);
  const showWorkers = canManageWorkers(session);
  const detail = url.startsWith('inventario/');
  const ranchSynced = hasValidSync(selectedRanch?.last_sync_at);

  const navItems: NavItem[] = [
    {
      href: '#/inventario',
      label: 'Inventario y Reseña',
      active: url === 'inventario' || detail,
      visible: showInventory,
    },
    {
      href: '#/sabana',
      label: 'Sábana Oficial (A–X)',
      active: url === 'sabana',
      visible: showSabana,
    },
    {
      href: '#/indicadores',
      label: 'Indicadores reproductivos',
      active: url === 'indicadores',
      visible: showAnalytics,
    },
    {
      href: '#/mortalidad-destete',
      label: 'Mortalidad y destete',
      active: url === 'mortalidad-destete',
      visible: showAnalytics,
    },
    {
      href: '#/crecimiento',
      label: 'Crecimiento y GDP',
      active: url === 'crecimiento',
      visible: showAnalytics,
    },
    {
      href: '#/destetes-pendientes',
      label: 'Destetes pendientes',
      active: url === 'destetes-pendientes',
      visible: showAnalytics,
    },
    {
      href: '#/vientres-improductivos',
      label: 'Vientres improductivos',
      active: url === 'vientres-improductivos',
      visible: showAnalytics,
    },
    {
      href: '#/rancho',
      label: 'Perfil del rancho',
      active: url === 'rancho',
      visible: showEditRanch,
    },
    {
      href: '#/cuentas-rama',
      label: 'Cuentas rama',
      active: url === 'cuentas-rama',
      visible: showWorkers,
    },
    {
      href: '#/auditoria-nacimientos',
      label: 'Bandeja de auditoría',
      active: url === 'auditoria-nacimientos' || url === 'partos',
      visible: multiRanch,
    },
    {
      href: '#/partos',
      label: 'Partos del rancho',
      active: url === 'partos',
      visible: session.role === 'OWNER',
    },
  ];

  return (
    <div className="portal-shell">
      <SkipToContentLink />
      <aside className="sidebar" aria-label="Menú lateral del portal">
        <a className="sidebar-brand" href={`#${defaultRoute(session)}`}>
          <strong>BaaPP (OviApp)</strong>
          <span>Portal de Rancho y Asociación</span>
        </a>
        <nav className="sidebar-nav" aria-label="Navegación principal">
          <p className="sidebar-label">Módulos</p>
          {navItems
            .filter((item) => item.visible)
            .map((item) => (
              <a
                key={item.href}
                className={item.active ? 'nav-link active' : 'nav-link'}
                aria-current={item.active ? 'page' : undefined}
                href={item.href}
              >
                {item.label}
              </a>
            ))}
        </nav>
      </aside>

      <div className="portal-main">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-title">{pageTitle}</span>
          </div>

          <div className="ranch-bar" aria-label="Contexto del rancho activo">
            {multiRanch && (
              <div className="ranch-control">
                <label className="ranch">
                  <span>Rancho activo</span>
                  <select
                    aria-label="Rancho activo"
                    value={activeRanchId ?? ''}
                    disabled={ranchesLoading && availableRanches.length === 0}
                    onChange={(e) => onRanchChange(e.target.value)}
                  >
                    {ranchesLoading && availableRanches.length === 0 ? (
                      <option value="">Cargando ranchos…</option>
                    ) : availableRanches.length === 0 ? (
                      <option value="">Sin ranchos afiliados</option>
                    ) : (
                      availableRanches.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                {ranchesError && availableRanches.length === 0 && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={onRetryRanches}
                  >
                    Reintentar
                  </button>
                )}
              </div>
            )}

            {selectedRanch ? (
              <div
                className="ranch-summary"
                aria-label="Datos del rancho seleccionado"
              >
                <strong className="ranch-summary-name">
                  {selectedRanch.name}
                </strong>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <span className="ranch-summary-item">
                  Propietario: <b>{selectedRanch.owner_name || 'Sin dato'}</b>
                </span>
                <span className="meta-sep" aria-hidden="true">
                  ·
                </span>
                <span
                  className={
                    'ranch-sync ' + (ranchSynced ? 'synced' : 'pending')
                  }
                >
                  <span className="sync-dot" aria-hidden="true" />
                  Última sync móvil:{' '}
                  <b>
                    {formatDateTimeEs(
                      selectedRanch.last_sync_at,
                      'Sin sincronización'
                    )}
                  </b>
                </span>
              </div>
            ) : ranchesLoading ? (
              <span className="ranch-loading">Cargando datos del rancho…</span>
            ) : (
              <div
                className="ranch-summary"
                aria-label="Datos del rancho seleccionado"
              >
                <span className="ranch-summary-item">
                  Datos del rancho no disponibles
                </span>
                {!multiRanch && ranchesError && (
                  <>
                    <span className="meta-sep" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      className="link-button"
                      onClick={onRetryRanches}
                    >
                      Reintentar
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="account">
            <span className="account-user">{session.username}</span>
            <span className="role-badge" title={session.role || undefined}>
              {translateRoleLabel(session.role)}
            </span>
            <button
              type="button"
              className="secondary-button"
              onClick={onLogout}
            >
              Cerrar sesión
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="content">
          {API_CONFIG_ERROR && (
            <div className="security-alert" role="alert">
              <div className="security-alert-body">
                <strong>Configuración de transporte insegura</strong>
                <p>{API_CONFIG_ERROR}</p>
              </div>
            </div>
          )}

          {forbiddenAlert && (
            <div className="security-alert" role="alert">
              <div className="security-alert-body">
                <div className="security-alert-head">
                  <strong>Acceso denegado (403)</strong>
                  {forbiddenAlert.code && (
                    <span className="security-code">{forbiddenAlert.code}</span>
                  )}
                </div>
                <p>{forbiddenAlert.message}</p>
                {forbiddenAlert.ranchId && (
                  <small className="security-alert-meta">
                    Recurso: <code>{forbiddenAlert.path}</code> · Rancho
                    solicitado: <code>{forbiddenAlert.ranchId}</code>
                  </small>
                )}
              </div>
              <div className="security-alert-actions">
                {availableRanches.some(
                  (r) => r.id !== forbiddenAlert.ranchId
                ) && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      const fallback = availableRanches.find(
                        (r) => r.id !== forbiddenAlert.ranchId
                      );
                      if (fallback) onRanchChange(fallback.id);
                    }}
                  >
                    Volver a mi rancho
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-button"
                  onClick={onDismissForbidden}
                >
                  Entendido
                </button>
              </div>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
