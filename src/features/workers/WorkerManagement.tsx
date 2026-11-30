import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSessionGeneration } from '../../api/client';
import { formatDateEs } from '../../utils/formatters';
import {
  createRanchWorker,
  DEFAULT_NEW_PERMISSIONS,
  extractPermissions,
  fetchRanchWorkers,
  patchRanchWorker,
  PERMISSION_DEFINITIONS,
  permissionsEqual,
  type PermissionKey,
  type RanchWorker,
  type WorkerPermissions,
} from './workersApi';

export {
  PERMISSION_DEFINITIONS,
  type PermissionKey,
  type RanchWorker,
  type WorkerPermissions,
};

interface WorkerManagementProps {
  ranchId: string | null;
  ranchName?: string;
  ranchLoading: boolean;
  ranchError?: string;
  onRetryRanch?: () => void;
}

export function WorkerManagement({
  ranchId,
  ranchName,
  ranchLoading,
  ranchError,
  onRetryRanch,
}: WorkerManagementProps) {
  const qc = useQueryClient();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newPerms, setNewPerms] = useState<WorkerPermissions>({ ...DEFAULT_NEW_PERMISSIONS });
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const [drafts, setDrafts] = useState<Record<string, WorkerPermissions>>({});
  const [savingPermIds, setSavingPermIds] = useState<Record<string, boolean>>({});
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setDrafts({});
    setSavingPermIds({});
    setTogglingIds({});
    setFormError('');
    setNotice('');
    setActionError('');
  }, [ranchId]);

  const workersQuery = useQuery({
    queryKey: ['workers', ranchId] as const,
    queryFn: ({ queryKey }) => {
      const targetRanchId = queryKey[1];
      return targetRanchId ? fetchRanchWorkers(targetRanchId) : Promise.resolve([]);
    },
    enabled: Boolean(ranchId),
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      ranchId: string;
      username: string;
      password: string;
      permissions: WorkerPermissions;
      sessionGen: number;
    }) =>
      createRanchWorker({
        ranchId: payload.ranchId,
        username: payload.username,
        password: payload.password,
        permissions: payload.permissions,
      }),
    onSuccess: (created, variables) => {
      if (getSessionGeneration() !== variables.sessionGen) return;
      if (created) {
        qc.setQueryData<RanchWorker[]>(['workers', variables.ranchId], (prev = []) => [
          ...prev.filter((w) => w.id !== created.id),
          created,
        ]);
      }
      qc.invalidateQueries({ queryKey: ['workers', variables.ranchId] });
      setUsername('');
      setPassword('');
      setShowPassword(false);
      setNewPerms({ ...DEFAULT_NEW_PERMISSIONS });
      setFormError('');
      setActionError('');
      setNotice(`Cuenta rama "${variables.username}" creada correctamente.`);
    },
    onError: (err, variables) => {
      if (getSessionGeneration() !== variables.sessionGen) return;
      setFormError(
        err instanceof Error ? err.message : 'No se pudo crear la cuenta rama.'
      );
    },
  });

  const patchWorkerMutation = useMutation({
    mutationFn: (payload: {
      ranchId: string;
      workerId: string;
      username: string;
      kind: 'permissions' | 'status';
      active?: boolean;
      permissions?: Record<string, unknown>;
      sessionGen: number;
    }) =>
      patchRanchWorker({
        ranchId: payload.ranchId,
        workerId: payload.workerId,
        active: payload.active,
        permissions: payload.permissions,
      }),
    onMutate: (variables) => {
      setActionError('');
      if (variables.kind === 'permissions') {
        setSavingPermIds((prev) => ({ ...prev, [variables.workerId]: true }));
      } else {
        setTogglingIds((prev) => ({ ...prev, [variables.workerId]: true }));
      }
    },
    onSuccess: (updated, variables) => {
      if (getSessionGeneration() !== variables.sessionGen) return;
      if (updated) {
        qc.setQueryData<RanchWorker[]>(['workers', variables.ranchId], (prev = []) =>
          prev.map((w) => (w.id === updated.id ? updated : w))
        );
      }
      qc.invalidateQueries({ queryKey: ['workers', variables.ranchId] });
      if (variables.kind === 'permissions') {
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[variables.workerId];
          return next;
        });
        setNotice(`Permisos de "${variables.username}" actualizados.`);
      } else {
        setNotice(
          variables.active
            ? `Cuenta "${variables.username}" reactivada.`
            : `Cuenta "${variables.username}" desactivada y sesiones revocadas.`
        );
      }
    },
    onError: (err, variables) => {
      if (getSessionGeneration() !== variables.sessionGen) return;
      setActionError(
        err instanceof Error
          ? err.message
          : `No se pudo actualizar la cuenta "${variables.username}".`
      );
    },
    onSettled: (_data, _err, variables) => {
      if (variables.kind === 'permissions') {
        setSavingPermIds((prev) => {
          const next = { ...prev };
          delete next[variables.workerId];
          return next;
        });
      } else {
        setTogglingIds((prev) => {
          const next = { ...prev };
          delete next[variables.workerId];
          return next;
        });
      }
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ranchId) return;
    setFormError('');
    setNotice('');

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3 || trimmedUser.length > 100) {
      setFormError('El usuario debe tener entre 3 y 100 caracteres.');
      return;
    }
    if (password.trim().length === 0 || password.length < 8) {
      setFormError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setFormError('La contraseña no debe exceder 72 bytes en UTF-8.');
      return;
    }

    createMutation.mutate({
      ranchId,
      username: trimmedUser,
      password,
      permissions: { ...newPerms },
      sessionGen: getSessionGeneration(),
    });
  }

  function handleWorkerPermToggle(worker: RanchWorker, key: PermissionKey, checked: boolean) {
    setDrafts((prev) => {
      const current = prev[worker.id] ?? extractPermissions(worker.permissions);
      return {
        ...prev,
        [worker.id]: {
          ...current,
          [key]: checked,
        },
      };
    });
    setNotice('');
  }

  function handleSavePermissions(worker: RanchWorker) {
    if (!ranchId) return;
    const draft = drafts[worker.id] ?? extractPermissions(worker.permissions);
    patchWorkerMutation.mutate({
      ranchId,
      workerId: worker.id,
      username: worker.username,
      kind: 'permissions',
      permissions: {
        ...worker.permissions,
        ...draft,
      },
      sessionGen: getSessionGeneration(),
    });
  }

  function handleToggleActive(worker: RanchWorker) {
    if (!ranchId) return;
    setNotice('');
    patchWorkerMutation.mutate({
      ranchId,
      workerId: worker.id,
      username: worker.username,
      kind: 'status',
      active: !worker.active,
      sessionGen: getSessionGeneration(),
    });
  }

  if (ranchLoading && !ranchId) {
    return (
      <section className="empty-panel">
        <p className="muted">Cargando información del rancho…</p>
      </section>
    );
  }

  if (!ranchId && ranchError) {
    return (
      <section className="empty-panel">
        <p className="eyebrow">Administración · RF-WEB-03</p>
        <h1>Cuentas rama (WORKER_BRANCH)</h1>
        <p className="error" role="alert">
          {ranchError}
        </p>
        {onRetryRanch && (
          <button
            type="button"
            className="secondary-button"
            disabled={ranchLoading}
            onClick={onRetryRanch}
          >
            {ranchLoading ? 'Reintentando…' : 'Reintentar'}
          </button>
        )}
      </section>
    );
  }

  if (!ranchId) {
    return (
      <section className="empty-panel">
        <p className="eyebrow">Administración · RF-WEB-03</p>
        <h1>Cuentas rama (WORKER_BRANCH)</h1>
        <p className="intro">
          No hay un rancho activo disponible para administrar cuentas de trabajadores.
        </p>
      </section>
    );
  }

  const workers = workersQuery.data ?? [];
  const activeCount = workers.filter((w) => w.active).length;

  return (
    <section className="workers-page">
      <div className="title-row">
        <div>
          <p className="eyebrow">
            {ranchName ? `${ranchName} · RF-WEB-03` : 'Administración · RF-WEB-03'}
          </p>
          <h1>Cuentas rama (WORKER_BRANCH)</h1>
          <p className="intro">
            Da de alta encargados, configura sus permisos granulares y desactiva accesos cuando ya no operen en el rancho.
          </p>
        </div>
        <div className="count-card">
          <b>{activeCount}</b>
          <span>{activeCount === 1 ? 'cuenta activa' : 'cuentas activas'}</span>
        </div>
      </div>

      {notice && (
        <p className="success-banner" role="status">
          {notice}
        </p>
      )}

      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}

      <form className="worker-create-card" onSubmit={handleCreateSubmit}>
        <div className="worker-card-head">
          <strong>Nueva cuenta rama</strong>
          <span>Rol asignado: WORKER_BRANCH</span>
        </div>
        <div className="worker-card-body">
          <div className="ranch-form-grid">
            <div className="field">
              <label htmlFor="worker-username">Usuario</label>
              <input
                id="worker-username"
                name="username"
                minLength={3}
                maxLength={100}
                autoComplete="off"
                placeholder="Ej. encargado.corral1"
                value={username}
                disabled={createMutation.isPending}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setFormError('');
                }}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="worker-password">Contraseña inicial</label>
              <div className="password-row">
                <input
                  id="worker-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="Mínimo 8 caracteres"
                  value={password}
                  disabled={createMutation.isPending}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFormError('');
                  }}
                  required
                />
                <button
                  type="button"
                  className="toggle-password"
                  disabled={createMutation.isPending}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </div>
          </div>

          <fieldset className="perm-fieldset" disabled={createMutation.isPending}>
            <legend>Permisos iniciales (JSONB)</legend>
            <div className="perm-grid">
              {PERMISSION_DEFINITIONS.map((perm) => (
                <label key={perm.key} className="perm-option">
                  <input
                    type="checkbox"
                    checked={newPerms[perm.key]}
                    onChange={(e) =>
                      setNewPerms((prev) => ({
                        ...prev,
                        [perm.key]: e.target.checked,
                      }))
                    }
                  />
                  <span>
                    <strong>{perm.label}</strong>
                    <small>{perm.description}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {formError && (
            <p className="error" role="alert">
              {formError}
            </p>
          )}

          <div className="ranch-form-actions">
            <button
              type="submit"
              className="primary save-button"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? 'Creando cuenta…' : 'Crear cuenta rama'}
            </button>
          </div>
        </div>
      </form>

      <section className="worker-list-card">
        <div className="worker-card-head">
          <strong>Trabajadores registrados</strong>
          <span>
            {workersQuery.isFetching
              ? 'Actualizando…'
              : `${workers.length} ${workers.length === 1 ? 'cuenta' : 'cuentas'}`}
          </span>
        </div>

        {workersQuery.isError && (
          <div className="worker-list-error">
            <p className="error" role="alert">
              {workersQuery.error instanceof Error
                ? workersQuery.error.message
                : 'No se pudo cargar la lista de cuentas rama.'}
            </p>
            <button
              type="button"
              className="secondary-button"
              disabled={workersQuery.isFetching}
              onClick={() => {
                void workersQuery.refetch();
              }}
            >
              {workersQuery.isFetching ? 'Reintentando…' : 'Reintentar'}
            </button>
          </div>
        )}

        {workersQuery.isLoading && workers.length === 0 ? (
          <div className="empty">
            <p className="muted">Cargando cuentas rama del rancho…</p>
          </div>
        ) : !workersQuery.isError && workers.length === 0 ? (
          <div className="empty">
            <h3>Aún no hay cuentas rama</h3>
            <p>Crea la primera cuenta arriba para asignar permisos a un encargado del rancho.</p>
          </div>
        ) : (
          <div className="worker-items">
            {workers.map((worker) => {
              const serverPerms = extractPermissions(worker.permissions);
              const currentPerms = drafts[worker.id] ?? serverPerms;
              const isDirty = !permissionsEqual(currentPerms, serverPerms);
              const isSavingPerms = Boolean(savingPermIds[worker.id]);
              const isToggling = Boolean(togglingIds[worker.id]);

              return (
                <article
                  key={worker.id}
                  className={worker.active ? 'worker-item' : 'worker-item inactive'}
                >
                  <div className="worker-item-head">
                    <div className="worker-identity">
                      <h3>{worker.username}</h3>
                      <div className="worker-meta">
                        <span
                          className={
                            worker.active ? 'state active' : 'state deceased'
                          }
                        >
                          {worker.active ? 'Activa' : 'Desactivada'}
                        </span>
                        <span className="worker-date">
                          Alta: {formatDateEs(worker.createdAt, 'Fecha no disponible')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={
                        worker.active ? 'danger-outline-button' : 'secondary-button'
                      }
                      disabled={isToggling}
                      onClick={() => handleToggleActive(worker)}
                    >
                      {isToggling
                        ? 'Actualizando…'
                        : worker.active
                          ? 'Desactivar cuenta'
                          : 'Reactivar cuenta'}
                    </button>
                  </div>

                  <fieldset className="perm-fieldset" disabled={isSavingPerms}>
                    <legend>Permisos granulares</legend>
                    <div className="perm-grid">
                      {PERMISSION_DEFINITIONS.map((perm) => (
                        <label key={perm.key} className="perm-option">
                          <input
                            type="checkbox"
                            checked={currentPerms[perm.key]}
                            onChange={(e) =>
                              handleWorkerPermToggle(worker, perm.key, e.target.checked)
                            }
                          />
                          <span>
                            <strong>{perm.label}</strong>
                            <small>{perm.description}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="worker-item-actions">
                    {isDirty && (
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={isSavingPerms}
                        onClick={() => {
                          setDrafts((prev) => {
                            const next = { ...prev };
                            delete next[worker.id];
                            return next;
                          });
                        }}
                      >
                        Descartar cambios
                      </button>
                    )}
                    <button
                      type="button"
                      className="primary save-button"
                      disabled={!isDirty || isSavingPerms}
                      onClick={() => handleSavePermissions(worker)}
                    >
                      {isSavingPerms ? 'Guardando permisos…' : 'Guardar permisos'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
