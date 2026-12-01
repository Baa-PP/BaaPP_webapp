import { FormEvent, useState } from 'react';
import { getSessionGeneration, postAuthEndpoint } from '../../api/client';
import { API_CONFIG_ERROR, API_IS_HTTPS } from '../../api/config';
import { formatNetworkError, resolveApiErrorMessage } from '../../api/errorMessages';
import { isAuditRole } from '../../auth/permissions';
import {
  buildSessionFromLogin,
  mergeLatestTokens,
  syncTokensToSessionStorage,
  writeSession,
  type Session,
} from '../../auth/session';
import { SkipToContentLink } from '../../layout/PortalShell';
import { asRecord } from '../../utils/normalize';
import { fetchAccessibleRanches } from '../ranch/ranchApi';

interface LoginPageProps {
  onAuthenticated: (session: Session) => void;
}

async function readJsonSafely(res: Response): Promise<Record<string, unknown>> {
  try {
    return asRecord(await res.json()) ?? {};
  } catch {
    return {};
  }
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setLoginError('');
    const startGen = getSessionGeneration();

    try {
      const response = await postAuthEndpoint('/auth/login', {
        username: username.trim(),
        password,
      });
      const body = await readJsonSafely(response);

      if (!response.ok) {
        const fallbackLoginMsg =
          response.status === 401
            ? 'No pudimos abrir tu rancho. Revisa tu usuario y contraseña; si sigue fallando, pide apoyo al administrador de tu asociación.'
            : typeof body.message === 'string'
              ? body.message
              : undefined;
        throw new Error(
          resolveApiErrorMessage({
            status: response.status,
            code: typeof body.code === 'string' ? body.code : undefined,
            rawMessage: fallbackLoginMsg,
            path: '/auth/login',
          })
        );
      }

      if (getSessionGeneration() !== startGen) return;

      const session = buildSessionFromLogin(body, username);
      syncTokensToSessionStorage(session, true);

      if (isAuditRole(session.role) && session.ranches.length === 0) {
        try {
          session.ranches = await fetchAccessibleRanches();
        } catch {
          // PortalShell query will retry loading ranches on mount if needed.
        }
      }

      if (getSessionGeneration() !== startGen) return;
      if (session.ranches[0] && !session.activeRanchId) {
        session.activeRanchId = session.ranches[0].id;
      }

      const persisted = mergeLatestTokens(session, session.activeRanchId);
      writeSession(persisted);
      setPassword('');
      setShowPassword(false);
      onAuthenticated(persisted);
    } catch (err) {
      if (getSessionGeneration() !== startGen) return;
      setLoginError(
        formatNetworkError(
          err,
          'No se pudo iniciar sesión. Inténtalo de nuevo en un momento.'
        )
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <SkipToContentLink />
      <header className="login-topbar">
        <div className="login-topbar-brand">
          BaaPP <span>OviApp · Portal Web</span>
        </div>
        <span className="login-topbar-context">Gestión Ganadera Ovina</span>
      </header>
      <main id="main-content" tabIndex={-1} className="login-page">
        <form className="login-card" onSubmit={handleSubmit}>
          <div className="login-card-header">
            <p className="eyebrow">Acceso al portal</p>
            <h1>Iniciar sesión</h1>
            <p className="intro">
              Ingresa con tu cuenta de productor, técnico o asociación para consultar el rebaño.
            </p>
          </div>
          <div className="login-card-body">
            <div className="field">
              <label htmlFor="username">Usuario</label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                placeholder="Ej. rancho.sauces"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="password">Contraseña</label>
              <div className="password-row">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Ingresa tu contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="toggle-password"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                  }
                >
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </div>
            {(API_CONFIG_ERROR || loginError) && (
              <p className="error" role="alert">
                {API_CONFIG_ERROR || loginError}
              </p>
            )}
            <button
              className="primary wide"
              type="submit"
              disabled={busy || Boolean(API_CONFIG_ERROR)}
            >
              {busy ? 'Validando credenciales…' : 'Entrar al portal'}
            </button>
          </div>
          <div className="login-card-footer">
            <span
              className={
                API_CONFIG_ERROR ? 'security-status warning' : 'security-status'
              }
            >
              <span
                className={
                  API_CONFIG_ERROR ? 'security-dot warning' : 'security-dot'
                }
                aria-hidden="true"
              />
              {API_CONFIG_ERROR
                ? 'Conexión bloqueada (HTTPS requerido)'
                : API_IS_HTTPS
                  ? 'Acceso seguro HTTPS'
                  : 'Entorno local HTTP (localhost)'}
            </span>
            <span>AGLOT · Pelifolk · SADER</span>
          </div>
        </form>
      </main>
    </div>
  );
}
