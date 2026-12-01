import { apiFetch } from '../../api/client';
import type { Ranch } from '../../store/useRanchContextStore';
import {
  asNonEmptyString,
  asRecord,
  toFiniteNumber,
  unwrapData,
} from '../../utils/normalize';

export const ALLOWED_WEANING_DAYS = [60, 75, 90] as const;
export type WeaningTargetDays = (typeof ALLOWED_WEANING_DAYS)[number];
const DEFAULT_WEANING_DAYS: WeaningTargetDays = 75;

export function toValidWeaningDays(value?: number): WeaningTargetDays {
  return value === 60 || value === 75 || value === 90
    ? value
    : DEFAULT_WEANING_DAYS;
}

export function normalizeRanch(
  raw: unknown,
  index = 0,
  fallback?: Partial<Ranch>
): Ranch | null {
  const obj = asRecord(unwrapData(raw)) ?? asRecord(raw);
  if (!obj) return null;

  const id =
    asNonEmptyString(
      obj.id,
      obj.ranchId,
      obj.ranch_id,
      typeof obj.id === 'number' ? String(obj.id) : undefined,
      fallback?.id
    ) ?? '';
  if (!id) return null;

  const rawWeaning = toFiniteNumber(
    obj.weaningTargetDays,
    obj.weaning_days_target,
    obj.weaningDaysTarget
  );
  const weaning_days_target =
    rawWeaning !== null
      ? fallback?.weaning_days_target !== undefined
        ? toValidWeaningDays(rawWeaning)
        : rawWeaning
      : fallback?.weaning_days_target;

  return {
    id,
    name:
      asNonEmptyString(
        obj.name,
        obj.ranchName,
        obj.ranch_name,
        fallback?.name
      ) ?? `Rancho ${index + 1}`,
    address: asNonEmptyString(obj.address, obj.domicilio, fallback?.address),
    owner_name: asNonEmptyString(
      obj.owner,
      obj.owner_name,
      obj.ownerName,
      obj.propietario,
      fallback?.owner_name
    ),
    weaning_days_target,
    last_sync_at: asNonEmptyString(
      obj.lastSyncedAt,
      obj.last_sync_at,
      obj.lastSyncAt,
      obj.ultima_sincronizacion,
      fallback?.last_sync_at
    ),
  };
}

export function normalizeRanches(payload: unknown): Ranch[] {
  const root = asRecord(payload);
  const unwrapped = unwrapData(payload);
  const dataRecord = asRecord(unwrapped);
  const dataUser = asRecord(dataRecord?.user);

  const rawList =
    [
      Array.isArray(payload) ? payload : undefined,
      root?.ranches,
      root?.accessibleRanches,
      root?.accessible_ranches,
      Array.isArray(unwrapped) ? unwrapped : undefined,
      dataRecord?.ranches,
      dataRecord?.accessibleRanches,
      dataRecord?.accessible_ranches,
      dataRecord?.content,
      root?.content,
      dataUser?.ranches,
    ].find(Array.isArray) ?? [];

  return rawList
    .map((item, idx) => normalizeRanch(item, idx))
    .filter((r): r is Ranch => r !== null);
}

export async function fetchAccessibleRanches(): Promise<Ranch[]> {
  const payload = await apiFetch<unknown>('/ranches', { ranchId: null });
  return normalizeRanches(payload);
}

export interface UpdateRanchProfileInput {
  ranchId: string;
  name: string;
  address: string;
  owner: string;
  weaningTargetDays: WeaningTargetDays;
}

export async function updateRanchProfile(
  input: UpdateRanchProfileInput
): Promise<Ranch> {
  const response = await apiFetch<unknown>(
    `/ranches/${encodeURIComponent(input.ranchId)}`,
    {
      method: 'PUT',
      ranchId: input.ranchId,
      body: JSON.stringify({
        name: input.name,
        address: input.address,
        owner: input.owner,
        weaningTargetDays: input.weaningTargetDays,
      }),
    }
  );
  return (
    normalizeRanch(response, 0, {
      id: input.ranchId,
      name: input.name,
      address: input.address,
      owner_name: input.owner,
      weaning_days_target: input.weaningTargetDays,
    }) ?? {
      id: input.ranchId,
      name: input.name,
      address: input.address,
      owner_name: input.owner,
      weaning_days_target: input.weaningTargetDays,
    }
  );
}
