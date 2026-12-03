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
  hasAnyModuleAccess,
  isAuditRole,
} from '../auth/permissions';
import type { Session } from '../auth/session';
import type { Ranch } from '../store/useRanchContextStore';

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

function getUserInitials(username: string): string {
  const parts = username
    .trim()
    .split(/[._\s-]+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  const clean = parts[0] ?? '';
  return (clean.slice(0, 2) || 'U').toUpperCase();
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

  const navItems: NavItem[] = [
    {
      href: '#/inicio',
      label: 'Menú principal',
      active: url === 'inicio',
      visible: hasAnyModuleAccess(session),
    },
    {
      href: '#/inventario',
      label: 'Inventario y Reseña',
      active: url === 'inventario' || detail,
      visible: showInventory,
    },
    {
      href: '#/sabana',
      label: 'Tabla general',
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

          <div className="topbar-right">
            <div className="ranch-bar" aria-label="Contexto del rancho activo">
              {multiRanch ? (
                <div className="ranch-control">
                  <svg
                    className="ranch-icon"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 21h18" />
                    <path d="M5 21V7l7-4 7 4v14" />
                    <path d="M9 21v-6h6v6" />
                  </svg>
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
              ) : selectedRanch ? (
                <span className="ranch-pill" title={selectedRanch.name}>
                  {selectedRanch.name}
                </span>
              ) : ranchesLoading ? (
                <span className="ranch-loading">Cargando rancho…</span>
              ) : ranchesError ? (
                <>
                  <span className="ranch-loading">Rancho no disponible</span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={onRetryRanches}
                  >
                    Reintentar
                  </button>
                </>
              ) : null}
            </div>

            <span className="topbar-divider" aria-hidden="true" />

            <div className="account">
              <div className="account-identity">
                <span className="account-avatar" aria-hidden="true">
                  {getUserInitials(session.username)}
                </span>
                <div className="account-meta">
                  <span className="account-user">{session.username}</span>
                  <span
                    className="account-role"
                    title={session.role || undefined}
                  >
                    {translateRoleLabel(session.role)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="topbar-logout-btn"
                onClick={onLogout}
              >
                Cerrar sesión
              </button>
            </div>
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
