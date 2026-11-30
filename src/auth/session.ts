import { normalizeRanches } from '../features/ranch/ranchApi';
import type { Ranch } from '../store/useRanchContextStore';
import {
  asNonEmptyString,
  asRecord,
  unwrapData,
} from '../utils/normalize';

export interface Session {
  accessToken: string;
  refreshToken?: string;
  role: string;
  username: string;
  ranches: Ranch[];
  permissions?: Record<string, unknown>;
  activeRanchId?: string;
}

export const SESSION_STORAGE_KEY = 'baapp.session';

export function readSession(): Session | null {
  try {
    const parsed = asRecord(
      JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) || 'null')
    );
    if (!parsed || typeof parsed.accessToken !== 'string') return null;

    const normalizedRanches = normalizeRanches(parsed.ranches ?? parsed);
    const activeRanchId =
      asNonEmptyString(parsed.activeRanchId, normalizedRanches[0]?.id) ??
      undefined;

    return {
      accessToken: parsed.accessToken,
      refreshToken: asNonEmptyString(parsed.refreshToken),
      role: typeof parsed.role === 'string' ? parsed.role : '',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      ranches: normalizedRanches,
      permissions: asRecord(parsed.permissions) ?? undefined,
      activeRanchId,
    };
  } catch {
    return null;
  }
}

export function writeSession(session: Session): void {
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function syncTokensToSessionStorage(
  session: Session,
  force = false
): void {
  if (force || !sessionStorage.getItem('jwt_token')) {
    sessionStorage.setItem('jwt_token', session.accessToken);
  }
  if (force) {
    if (session.refreshToken) {
      sessionStorage.setItem('jwt_refresh_token', session.refreshToken);
    } else {
      sessionStorage.removeItem('jwt_refresh_token');
    }
  } else if (
    session.refreshToken &&
    !sessionStorage.getItem('jwt_refresh_token')
  ) {
    sessionStorage.setItem('jwt_refresh_token', session.refreshToken);
  }
}

export function mergeLatestTokens(
  base: Session,
  ranchId: string | undefined
): Session {
  const stored = readSession();
  const latestAccess =
    sessionStorage.getItem('jwt_token') ||
    stored?.accessToken ||
    base.accessToken;
  const latestRefresh =
    sessionStorage.getItem('jwt_refresh_token') ||
    stored?.refreshToken ||
    base.refreshToken;
  return {
    ...(stored && stored.username === base.username ? stored : base),
    accessToken: latestAccess,
    refreshToken: latestRefresh,
    activeRanchId: ranchId,
  };
}

export function extractAccessToken(payload: unknown): string {
  const root = asRecord(payload);
  const data = asRecord(unwrapData(payload));
  return (
    asNonEmptyString(
      data?.accessToken,
      data?.access_token,
      data?.token,
      data?.jwt,
      root?.accessToken,
      root?.access_token,
      root?.token,
      root?.jwt
    ) ?? ''
  );
}

export function decodeRoleFromJwt(token: string): string {
  try {
    const part = token.split('.')[1];
    if (!part) return '';
    const decoded = asRecord(
      JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
    );
    return typeof decoded?.role === 'string' ? decoded.role : '';
  } catch {
    return '';
  }
}

export function buildSessionFromLogin(
  payload: unknown,
  fallbackUsername: string
): Session {
  const accessToken = extractAccessToken(payload);
  if (!accessToken) {
    throw new Error('El servidor no devolvió el token de acceso.');
  }

  const data = asRecord(unwrapData(payload)) ?? asRecord(payload) ?? {};
  const userObj = asRecord(data.user) ?? {};
  const rawRole =
    asNonEmptyString(userObj.role, data.role) ?? decodeRoleFromJwt(accessToken);
  const role = rawRole.toUpperCase().replace(/^ROLE_/, '');

  const permissions =
    asRecord(userObj.branch_permissions) ??
    asRecord(userObj.permissions) ??
    asRecord(data.branch_permissions) ??
    asRecord(data.permissions) ??
    undefined;

  return {
    accessToken,
    refreshToken: asNonEmptyString(data.refreshToken, data.refresh_token),
    role,
    username:
      asNonEmptyString(userObj.username, data.username) ??
      fallbackUsername.trim(),
    ranches: normalizeRanches(payload),
    permissions,
    activeRanchId: asNonEmptyString(
      userObj.ranchId,
      userObj.ranch_id,
      data.ranchId,
      data.ranch_id
    ),
  };
}
