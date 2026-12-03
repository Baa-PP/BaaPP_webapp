import { asRecord } from '../utils/normalize';
import type { Session } from './session';

export const AUDIT_ROLES: readonly string[] = [
  'ASSOCIATION_SUPERUSER',
  'VET_TECHNICIAN',
];

export const RANCH_EDIT_ROLES: readonly string[] = [
  'OWNER',
  'ASSOCIATION_SUPERUSER',
  'VET_TECHNICIAN',
];

export function isAuditRole(role?: string | null): boolean {
  return Boolean(role && AUDIT_ROLES.includes(role));
}

export function canInventory(s: Session): boolean {
  if (s.role !== 'WORKER_BRANCH') return true;
  const p = s.permissions;
  return (
    p?.read_inventory === true ||
    p?.lectura === true ||
    p?.inventory === true ||
    asRecord(p?.inventory)?.read === true
  );
}

export function canSabana(s: Session): boolean {
  if (s.role !== 'WORKER_BRANCH') return true;
  const p = s.permissions;
  return (
    p?.exportacion === true ||
    p?.export_data === true ||
    p?.export === true ||
    p?.sabana === true
  );
}

export function canExportSabana(s: Session): boolean {
  if (s.role !== 'WORKER_BRANCH') return true;
  const p = s.permissions;
  return (
    p?.exportacion === true ||
    p?.export_data === true ||
    p?.export === true
  );
}

export function canAnalytics(s: Session): boolean {
  if (s.role !== 'WORKER_BRANCH') return true;
  const p = s.permissions;
  return (
    p?.read_inventory === true ||
    p?.lectura === true ||
    p?.analytics === true ||
    asRecord(p?.analytics)?.read === true ||
    p?.inventory === true ||
    asRecord(p?.inventory)?.read === true
  );
}

export function canEditRanch(s: Session): boolean {
  return RANCH_EDIT_ROLES.includes(s.role);
}

export function canManageWorkers(s: Session): boolean {
  return s.role === 'OWNER';
}

export function canViewBirths(s: Session): boolean {
  return isAuditRole(s.role) || s.role === 'OWNER';
}

export function hasAnyModuleAccess(s: Session): boolean {
  return (
    canInventory(s) ||
    canSabana(s) ||
    canEditRanch(s) ||
    canManageWorkers(s) ||
    canAnalytics(s) ||
    isAuditRole(s.role)
  );
}

export function defaultRoute(s: Session): string {
  if (hasAnyModuleAccess(s)) return '/inicio';
  return '/sin-permisos';
}

const ANALYTICS_ROUTE_TITLES: Record<string, string> = {
  indicadores: 'Indicadores reproductivos',
  'mortalidad-destete': 'Mortalidad y destete',
  crecimiento: 'Crecimiento y ranking GDP',
  'destetes-pendientes': 'Tablero de destetes pendientes',
  'vientres-improductivos': 'Vientres improductivos (CULL / SELL)',
};

const KNOWN_STATIC_ROUTES = new Set([
  'inicio',
  'sabana',
  'sin-permisos',
  'auditoria-nacimientos',
  'partos',
  'rancho',
  'cuentas-rama',
  ...Object.keys(ANALYTICS_ROUTE_TITLES),
]);

export function getAllowedRouteRedirect(
  s: Session | null,
  url: string
): string | null {
  if (!s) {
    return url !== 'login' ? '/login' : null;
  }
  if (url === 'login') {
    return defaultRoute(s);
  }
  if (url === 'inicio' && !hasAnyModuleAccess(s)) {
    return '/sin-permisos';
  }
  if (url === 'auditoria-nacimientos' && !isAuditRole(s.role)) {
    return defaultRoute(s);
  }
  if (
    Object.prototype.hasOwnProperty.call(ANALYTICS_ROUTE_TITLES, url) &&
    !canAnalytics(s)
  ) {
    return defaultRoute(s);
  }
  if (url === 'partos' && !canViewBirths(s)) {
    return defaultRoute(s);
  }
  if (url === 'rancho' && !canEditRanch(s)) {
    return defaultRoute(s);
  }
  if (url === 'sabana' && !canSabana(s)) {
    return defaultRoute(s);
  }
  if (url === 'cuentas-rama' && !canManageWorkers(s)) {
    return defaultRoute(s);
  }

  const isInventory = url === 'inventario' || url.startsWith('inventario/');
  const isKnown = isInventory || KNOWN_STATIC_ROUTES.has(url);
  if (!isKnown) {
    return defaultRoute(s);
  }
  if (isInventory && !canInventory(s)) {
    return defaultRoute(s);
  }
  return null;
}

export function getPageTitle(s: Session | null, url: string): string {
  if (!s || url === 'login') {
    return 'Iniciar sesión';
  }
  if (!hasAnyModuleAccess(s) || url === 'sin-permisos') {
    return 'Sin módulos habilitados';
  }
  if (url === 'inicio') {
    return 'Menú principal';
  }
  if (url === 'sabana' && canSabana(s)) {
    return 'Tabla general';
  }
  if (url === 'rancho' && canEditRanch(s)) {
    return 'Perfil del rancho';
  }
  if (url === 'cuentas-rama' && canManageWorkers(s)) {
    return 'Cuentas rama del rancho';
  }
  if (
    Object.prototype.hasOwnProperty.call(ANALYTICS_ROUTE_TITLES, url) &&
    canAnalytics(s)
  ) {
    return ANALYTICS_ROUTE_TITLES[url];
  }
  const multi = isAuditRole(s.role);
  const isBirthsRoute =
    (url === 'auditoria-nacimientos' && multi) ||
    (url === 'partos' && canViewBirths(s));
  if (isBirthsRoute) {
    return multi ? 'Bandeja de auditoría de nacimientos' : 'Partos del rancho';
  }
  if (url.startsWith('inventario/')) {
    return 'Reseña individual del ejemplar';
  }
  return 'Inventario del rebaño';
}
