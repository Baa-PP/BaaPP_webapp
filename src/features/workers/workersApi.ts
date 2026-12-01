import { apiFetch } from '../../api/client';
import { asNonEmptyString, asRecord, unwrapData } from '../../utils/normalize';

export type PermissionKey =
  | 'read_inventory'
  | 'field_capture'
  | 'edit_profile_weights'
  | 'export_data';

export type WorkerPermissions = Record<PermissionKey, boolean>;

export interface RanchWorker {
  id: string;
  ranchId: string;
  username: string;
  active: boolean;
  permissions: Record<string, unknown>;
  createdAt?: string;
}

export const PERMISSION_DEFINITIONS: ReadonlyArray<{
  key: PermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'read_inventory',
    label: 'Lectura de inventario',
    description: 'Consultar el rebaño, filtros y reseñas individuales.',
  },
  {
    key: 'field_capture',
    label: 'Captura en campo',
    description: 'Registrar capturas operativas desde campo en BaaPP-app.',
  },
  {
    key: 'edit_profile_weights',
    label: 'Edición de ficha y pesajes',
    description: 'Editar ficha y pesajes (excluye nacimientos bloqueados).',
  },
  {
    key: 'export_data',
    label: 'Exportación',
    description: 'Exportar tabla general (.xlsx) y reportes del rancho.',
  },
];

export const DEFAULT_NEW_PERMISSIONS: WorkerPermissions = {
  read_inventory: true,
  field_capture: false,
  edit_profile_weights: false,
  export_data: false,
};

export function extractPermissions(
  raw?: Record<string, unknown>
): WorkerPermissions {
  const src = asRecord(raw) ?? {};
  return {
    read_inventory: src.read_inventory === true,
    field_capture: src.field_capture === true,
    edit_profile_weights: src.edit_profile_weights === true,
    export_data: src.export_data === true,
  };
}

export function permissionsEqual(
  a: WorkerPermissions,
  b: WorkerPermissions
): boolean {
  return (
    a.read_inventory === b.read_inventory &&
    a.field_capture === b.field_capture &&
    a.edit_profile_weights === b.edit_profile_weights &&
    a.export_data === b.export_data
  );
}

export function normalizeWorker(
  raw: unknown,
  fallbackRanchId: string
): RanchWorker | null {
  const obj = asRecord(unwrapData(raw)) ?? asRecord(raw);
  if (!obj) return null;

  const id =
    asNonEmptyString(
      obj.id,
      obj.workerId,
      obj.worker_id,
      typeof obj.id === 'number' ? String(obj.id) : undefined
    ) ?? '';
  const username = asNonEmptyString(obj.username) ?? '';
  if (!id || !username) return null;

  return {
    id,
    ranchId: asNonEmptyString(obj.ranchId, obj.ranch_id) ?? fallbackRanchId,
    username,
    active: obj.active !== false,
    permissions: asRecord(obj.permissions) ?? {},
    createdAt: asNonEmptyString(obj.createdAt, obj.created_at),
  };
}

export function normalizeWorkerList(
  raw: unknown,
  fallbackRanchId: string
): RanchWorker[] {
  const unwrapped = unwrapData(raw);
  const root = asRecord(raw);
  const unwrappedRecord = asRecord(unwrapped);

  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(unwrapped)
      ? unwrapped
      : Array.isArray(unwrappedRecord?.workers)
        ? unwrappedRecord.workers
        : Array.isArray(unwrappedRecord?.content)
          ? unwrappedRecord.content
          : Array.isArray(root?.workers)
            ? root.workers
            : Array.isArray(root?.content)
              ? root.content
              : [];

  return list
    .map((item) => normalizeWorker(item, fallbackRanchId))
    .filter((w): w is RanchWorker => w !== null);
}

export async function fetchRanchWorkers(
  ranchId: string
): Promise<RanchWorker[]> {
  const res = await apiFetch<unknown>(
    `/ranches/${encodeURIComponent(ranchId)}/workers`,
    { ranchId }
  );
  return normalizeWorkerList(res, ranchId);
}

export interface CreateWorkerInput {
  ranchId: string;
  username: string;
  password: string;
  permissions: WorkerPermissions;
}

export async function createRanchWorker(
  input: CreateWorkerInput
): Promise<RanchWorker | null> {
  const res = await apiFetch<unknown>(
    `/ranches/${encodeURIComponent(input.ranchId)}/workers`,
    {
      method: 'POST',
      ranchId: input.ranchId,
      body: JSON.stringify({
        username: input.username,
        password: input.password,
        permissions: input.permissions,
        active: true,
      }),
    }
  );
  return normalizeWorker(res, input.ranchId);
}

export interface PatchWorkerInput {
  ranchId: string;
  workerId: string;
  active?: boolean;
  permissions?: Record<string, unknown>;
}

export async function patchRanchWorker(
  input: PatchWorkerInput
): Promise<RanchWorker | null> {
  const body: Record<string, unknown> = {};
  if (input.active !== undefined) body.active = input.active;
  if (input.permissions !== undefined) body.permissions = input.permissions;

  const res = await apiFetch<unknown>(
    `/ranches/${encodeURIComponent(input.ranchId)}/workers/${encodeURIComponent(input.workerId)}`,
    {
      method: 'PATCH',
      ranchId: input.ranchId,
      body: JSON.stringify(body),
    }
  );
  return normalizeWorker(res, input.ranchId);
}
