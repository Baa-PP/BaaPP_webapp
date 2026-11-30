import { normalizeSex } from '../../utils/domainLabels';
import {
  asNonEmptyString,
  asRecord,
  firstValidInt,
  toFiniteNumber,
  toOptionalBoolean,
} from '../../utils/normalize';
import {
  DEFAULT_WEANING_TARGET_DAYS,
  type PendingWeaningRecord,
  type PendingWeaningsSummary,
} from './types';

function toWeaningSex(value: unknown): 'FEMALE' | 'MALE' | null {
  const sex = normalizeSex(value);
  return sex === 'UNKNOWN' ? null : sex;
}

function toPositiveTargetDays(...values: unknown[]): number | null {
  const n = toFiniteNumber(...values);
  if (n === null) return null;
  const truncated = Math.trunc(n);
  return truncated > 0 ? truncated : null;
}

function partitionPendingWeanings(
  items: PendingWeaningRecord[],
  ranchWeaningTargetDays: number,
  explicitOverdueCount: number | null,
  hasExplicitRootTarget: boolean
): PendingWeaningsSummary {
  const overdueItems = items
    .filter((item) => item.overdue)
    .sort((a, b) => {
      const daysDiff = (a.daysToWeaning ?? 0) - (b.daysToWeaning ?? 0);
      if (daysDiff !== 0) return daysDiff;
      const ageDiff = (b.ageDays ?? -1) - (a.ageDays ?? -1);
      if (ageDiff !== 0) return ageDiff;
      return a.folioInterno.localeCompare(b.folioInterno, 'es-MX', {
        numeric: true,
      });
    });

  const upcomingItems = items
    .filter((item) => !item.overdue)
    .sort((a, b) => {
      const daysDiff =
        (a.daysToWeaning ?? Number.POSITIVE_INFINITY) -
        (b.daysToWeaning ?? Number.POSITIVE_INFINITY);
      if (daysDiff !== 0) return daysDiff;
      const ageDiff = (b.ageDays ?? -1) - (a.ageDays ?? -1);
      if (ageDiff !== 0) return ageDiff;
      return a.folioInterno.localeCompare(b.folioInterno, 'es-MX', {
        numeric: true,
      });
    });

  const overdueCount =
    items.length > 0 ? overdueItems.length : (explicitOverdueCount ?? 0);
  const upcomingCount = upcomingItems.length;
  const dueSoonCount = upcomingItems.filter(
    (item) => item.daysToWeaning !== null && item.daysToWeaning <= 15
  ).length;

  return {
    items: [...overdueItems, ...upcomingItems],
    overdueItems,
    upcomingItems,
    ranchWeaningTargetDays,
    hasExplicitRootTarget,
    overdueCount,
    upcomingCount,
    dueSoonCount,
    hasData: items.length > 0 || (explicitOverdueCount ?? 0) > 0,
  };
}

export function resolvePendingWeaningsSummary(
  summary: PendingWeaningsSummary,
  configuredRanchTargetDays?: number | null
): PendingWeaningsSummary {
  if (summary.hasExplicitRootTarget) return summary;

  const validConfigured =
    typeof configuredRanchTargetDays === 'number' &&
    Number.isFinite(configuredRanchTargetDays) &&
    configuredRanchTargetDays > 0
      ? Math.trunc(configuredRanchTargetDays)
      : null;
  if (validConfigured === null) return summary;

  const updatedItems = summary.items.map((item) => {
    if (item.hasExplicitTargetDays) return item;
    const targetDays = validConfigured;
    const daysToWeaning =
      item.ageDays !== null ? targetDays - item.ageDays : item.daysToWeaning;
    const overdue =
      item.ageDays !== null ? item.ageDays > targetDays : item.overdue;
    return {
      ...item,
      weaningTargetDays: targetDays,
      daysToWeaning,
      overdue,
    };
  });

  const firstExplicitTarget = summary.items.find(
    (item) => item.hasExplicitTargetDays
  )?.weaningTargetDays;

  return partitionPendingWeanings(
    updatedItems,
    firstExplicitTarget ?? validConfigured,
    summary.items.length === 0 ? summary.overdueCount : null,
    false
  );
}

export function buildPendingWeaningsSummary(
  rootObj: Record<string, unknown> | null,
  configuredRanchTargetDays?: number | null
): PendingWeaningsSummary {
  const validConfiguredTarget =
    typeof configuredRanchTargetDays === 'number' &&
    Number.isFinite(configuredRanchTargetDays) &&
    configuredRanchTargetDays > 0
      ? Math.trunc(configuredRanchTargetDays)
      : null;

  const explicitRootTarget = rootObj
    ? toPositiveTargetDays(
        rootObj.weaningTargetDays,
        rootObj.weaning_target_days,
        rootObj.diasMetaDestete,
        rootObj.dias_meta_destete,
        rootObj.targetWeaningDays
      )
    : null;

  const defaultTargetDays =
    explicitRootTarget ?? validConfiguredTarget ?? DEFAULT_WEANING_TARGET_DAYS;

  const rawWeanings = rootObj
    ? (rootObj.pendingWeanings ??
        rootObj.pending_weanings ??
        rootObj.destetesPendientes ??
        rootObj.destetes_pendientes ??
        rootObj.weanings ??
        rootObj.weaningQueue)
    : undefined;

  const items: PendingWeaningRecord[] = [];
  let inferredTargetDays: number | null = null;

  if (Array.isArray(rawWeanings)) {
    for (let idx = 0; idx < rawWeanings.length; idx++) {
      const obj = asRecord(rawWeanings[idx]);
      if (!obj) continue;

      const animalId =
        asNonEmptyString(
          obj.animalId,
          obj.animal_id,
          obj.lambId,
          obj.lamb_id,
          obj.id
        ) ?? null;
      const rawFolio = asNonEmptyString(
        obj.folioInterno,
        obj.folio_interno,
        obj.folio,
        obj.arete
      );
      const ageDays = firstValidInt(
        obj.ageDays,
        obj.age_days,
        obj.edadDias,
        obj.edad_dias
      );
      const explicitItemTarget = toPositiveTargetDays(
        obj.weaningTargetDays,
        obj.weaning_target_days,
        obj.diasMetaDestete,
        obj.dias_meta_destete,
        obj.targetDays,
        obj.target_days
      );
      const rawDaysLeft = toFiniteNumber(
        obj.daysToWeaning,
        obj.days_to_weaning,
        obj.diasFaltan,
        obj.dias_faltan,
        obj.daysLeft,
        obj.days_left
      );
      const explicitDaysLeft =
        rawDaysLeft !== null ? Math.trunc(rawDaysLeft) : null;
      const explicitOverdue = toOptionalBoolean(
        obj.overdue,
        obj.vencido,
        obj.isOverdue,
        obj.is_overdue
      );

      if (
        !animalId &&
        !rawFolio &&
        ageDays === null &&
        explicitDaysLeft === null &&
        explicitOverdue === null
      ) {
        continue;
      }

      const folioInterno =
        rawFolio ??
        (animalId ? `ID ${animalId.slice(0, 8)}` : `Cordero #${idx + 1}`);

      const hasExplicitTargetDays = explicitItemTarget !== null;
      const weaningTargetDays = hasExplicitTargetDays
        ? explicitItemTarget
        : defaultTargetDays;
      if (hasExplicitTargetDays && inferredTargetDays === null) {
        inferredTargetDays = explicitItemTarget;
      }

      const daysToWeaning =
        explicitDaysLeft ??
        (ageDays !== null ? weaningTargetDays - ageDays : null);

      const overdue =
        explicitOverdue ??
        (ageDays !== null
          ? ageDays > weaningTargetDays
          : daysToWeaning !== null
            ? daysToWeaning < 0
            : false);

      items.push({
        key: animalId ? `${animalId}-${idx}` : `${folioInterno}-${idx}`,
        animalId,
        folioInterno,
        ageDays,
        weaningTargetDays,
        hasExplicitTargetDays,
        daysToWeaning,
        overdue,
        sex: toWeaningSex(obj.sex ?? obj.sexo),
        birthDate:
          asNonEmptyString(
            obj.birthDate,
            obj.birth_date,
            obj.fechaNacimiento,
            obj.fecha_nacimiento
          ) ?? null,
        motherFolio:
          asNonEmptyString(
            obj.motherFolio,
            obj.mother_folio,
            obj.damFolio,
            obj.dam_folio,
            obj.madreFolio,
            obj.madre_folio,
            obj.madre
          ) ?? null,
        lastWeightKg: toFiniteNumber(
          obj.lastWeightKg,
          obj.last_weight_kg,
          obj.weightKg,
          obj.weight_kg,
          obj.ultimoPesoKg,
          obj.ultimo_peso_kg
        ),
      });
    }
  }

  const explicitOverdueCount = rootObj
    ? firstValidInt(
        rootObj.overdueWeanings,
        rootObj.overdue_weanings,
        rootObj.destetesVencidos,
        rootObj.destetes_vencidos
      )
    : null;

  return partitionPendingWeanings(
    items,
    inferredTargetDays ?? defaultTargetDays,
    explicitOverdueCount,
    explicitRootTarget !== null
  );
}
