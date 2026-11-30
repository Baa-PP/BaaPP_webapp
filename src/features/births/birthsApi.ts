import { apiFetch } from '../../api/client';
import {
  asNonEmptyString,
  asRecord,
  firstValidInt,
  toOptionalNonNegativeInt,
  unwrapData,
} from '../../utils/normalize';
import { sanitizeHttpMediaUrl } from './auditApi';
import { computeDaysElapsed } from './siniigaReconciliation';

export interface BirthRecord {
  id: string;
  ranchId?: string;
  damId?: string;
  damLabel: string;
  damUno?: string;
  sireId?: string;
  sireLabel: string;
  sireUno?: string;
  externalSireFolio?: string;
  conceptionMethod?: string;
  birthDate: string;
  liveBornCount: number;
  stillbornCount: number;
  registeredLambsCount: number | null;
  subsequentDeceasedCount: number;
  requestedChipsCount: number | null;
  evidencePhotoUrl?: string;
  evidencePhotoS3Key?: string;
  serverLocked: boolean;
  isLocked: boolean;
  daysElapsed: number | null;
  parturitionType?: string;
  notes?: string;
}

export const LOCK_THRESHOLD_DAYS = 30;
export const MAX_BIRTHS_PAGES = 20;
export const MONTH_FILTER_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const MONTHS_ES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
] as const;

export function getCurrentYearMonth(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getYearOptions(selectedYear?: string): string[] {
  const currentYear = new Date().getFullYear();
  const years = new Set<string>();
  for (let y = currentYear + 1; y >= currentYear - 10; y -= 1) {
    years.add(String(y));
  }
  if (selectedYear && /^\d{4}$/.test(selectedYear)) {
    years.add(selectedYear);
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function readNextBirthsPage(
  payload: unknown,
  currentPage: number
): number | undefined {
  const unwrapped = asRecord(unwrapData(payload)) ?? asRecord(payload);
  if (!unwrapped) return undefined;

  const totalPages = toOptionalNonNegativeInt(
    unwrapped.totalPages ?? unwrapped.total_pages
  );
  if (totalPages !== null) {
    return currentPage + 1 < totalPages ? currentPage + 1 : undefined;
  }
  const hasNext = unwrapped.hasNext ?? unwrapped.has_next;
  if (hasNext === true) {
    return currentPage + 1;
  }
  return undefined;
}

export async function fetchAllBirthsPages(
  ranchId: string | undefined,
  month: string,
  signal?: AbortSignal
): Promise<{ rawPayload: unknown; births: BirthRecord[] }> {
  const validMonth = MONTH_FILTER_REGEX.test(month) ? month : '';
  const baseParams = validMonth ? `month=${encodeURIComponent(validMonth)}` : '';
  const firstQs = baseParams ? `?${baseParams}` : '';
  const firstPayload = await apiFetch<unknown>(`/births${firstQs}`, {
    ranchId,
    signal,
  });
  const deduped = new Map<string, BirthRecord>();
  for (const item of normalizeBirthList(firstPayload)) {
    deduped.set(item.id, item);
  }

  let nextPage = readNextBirthsPage(firstPayload, 0);
  let pagesLoaded = 1;
  while (nextPage !== undefined && pagesLoaded < MAX_BIRTHS_PAGES) {
    const pageParams = [baseParams, `page=${nextPage}`].filter(Boolean).join('&');
    const nextPayload = await apiFetch<unknown>(`/births?${pageParams}`, {
      ranchId,
      signal,
    });
    const nextItems = normalizeBirthList(nextPayload);
    if (nextItems.length === 0) break;
    for (const item of nextItems) {
      deduped.set(item.id, item);
    }
    pagesLoaded += 1;
    nextPage = readNextBirthsPage(nextPayload, nextPage);
  }

  return {
    rawPayload: firstPayload,
    births: Array.from(deduped.values()),
  };
}

function parseBirthSortMs(birthDate?: string | null): number {
  if (!birthDate) return NaN;
  const trimmed = birthDate.trim();
  if (!trimmed) return NaN;

  // Date-only YYYY-MM-DD uses UTC midnight so mixed-format birth sorting is timezone-independent.
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const utcMs = Date.UTC(year, month - 1, day);
    const check = new Date(utcMs);
    if (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day
    ) {
      return utcMs;
    }
    return NaN;
  }

  const naiveIsoMatch =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(trimmed);
  if (naiveIsoMatch) {
    return Date.parse(`${naiveIsoMatch[1]}T${naiveIsoMatch[2]}Z`);
  }

  return Date.parse(trimmed);
}

export function compareBirthDatesDesc(a: BirthRecord, b: BirthRecord): number {
  const timeA = parseBirthSortMs(a.birthDate);
  const timeB = parseBirthSortMs(b.birthDate);
  const hasTimeA = Number.isFinite(timeA);
  const hasTimeB = Number.isFinite(timeB);
  if (hasTimeA !== hasTimeB) {
    return hasTimeA ? -1 : 1;
  }
  if (hasTimeA && hasTimeB && timeA !== timeB) {
    return timeB - timeA;
  }
  const idCmp = b.id.localeCompare(a.id);
  if (idCmp !== 0) return idCmp;
  return b.id === a.id ? 0 : b.id > a.id ? 1 : -1;
}

export function applyBirthLockState(
  births: BirthRecord[],
  localDateKey: string
): BirthRecord[] {
  return births.map((birth) => {
    const daysElapsed = computeDaysElapsed(birth.birthDate, localDateKey);
    const isLocked =
      birth.serverLocked ||
      (daysElapsed !== null && daysElapsed > LOCK_THRESHOLD_DAYS);
    if (birth.daysElapsed === daysElapsed && birth.isLocked === isLocked) {
      return birth;
    }
    return { ...birth, daysElapsed, isLocked };
  });
}

export function normalizeBirth(raw: unknown, index: number): BirthRecord | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const id =
    asNonEmptyString(
      obj.id,
      obj.birthId,
      obj.birth_id,
      obj.partoId,
      obj.parto_id,
      typeof obj.id === 'number' ? String(obj.id) : undefined
    ) ?? `birth-${index}`;

  const birthDate =
    asNonEmptyString(obj.birthDate, obj.birth_date, obj.fecha_parto, obj.fecha) ??
    '';

  const damLabel =
    asNonEmptyString(
      obj.damFolio,
      obj.dam_folio,
      obj.madre_folio,
      obj.damName,
      obj.dam_name,
      obj.madre_name,
      obj.madre,
      obj.externalDamFolio,
      obj.external_dam_folio,
      obj.damId,
      obj.dam_id
    ) ?? '—';

  const sireLabel =
    asNonEmptyString(
      obj.sireFolio,
      obj.sire_folio,
      obj.padre_folio,
      obj.sireName,
      obj.sire_name,
      obj.padre_name,
      obj.padre,
      obj.externalSireFolio,
      obj.external_sire_folio,
      obj.sireId,
      obj.sire_id
    ) ?? '—';

  const lambsArray = obj.lambs ?? obj.crias ?? obj.offspring;
  const registeredLambsCount = Array.isArray(lambsArray)
    ? lambsArray.length
    : firstValidInt(
        obj.registeredLambsCount,
        obj.registered_lambs_count,
        obj.registeredLambs,
        obj.registered_lambs,
        obj.crias_registradas,
        obj.registeredCount,
        obj.registered_count
      );

  const liveBornCount =
    firstValidInt(
      obj.liveBornCount,
      obj.live_born_count,
      obj.liveBirths,
      obj.live_births,
      obj.nacidos_vivos
    ) ?? 0;

  const stillbornCount =
    firstValidInt(
      obj.stillbornCount,
      obj.stillborn_count,
      obj.stillborn,
      obj.stillbirths,
      obj.nacidos_muertos
    ) ?? 0;

  const explicitSubsequentDeceased = firstValidInt(
    obj.subsequentDeceasedCount,
    obj.subsequent_deceased_count,
    obj.subsequentDeathsCount,
    obj.subsequent_deaths_count,
    obj.deceasedOffspringCount,
    obj.deceased_offspring_count,
    obj.deceasedLambsCount,
    obj.deceased_lambs_count,
    obj.criasMuertasDespues,
    obj.crias_muertas_despues,
    obj.criasMuertasPosteriores,
    obj.crias_muertas_posteriores,
    obj.criasFallecidasPosteriores,
    obj.crias_fallecidas_posteriores,
    obj.postBirthDeaths,
    obj.post_birth_deaths
  );

  const subsequentDeceasedFromLambs = Array.isArray(lambsArray)
    ? lambsArray.filter((child) => {
        const childObj = asRecord(child);
        if (!childObj) return false;
        const rawChildStatus = asNonEmptyString(
          childObj.status,
          childObj.estado
        )?.toUpperCase();
        return (
          rawChildStatus === 'DECEASED' ||
          rawChildStatus === 'DEAD' ||
          rawChildStatus === 'FALLECIDO' ||
          rawChildStatus === 'FALLECIDA'
        );
      }).length
    : null;

  const subsequentDeceasedCount =
    explicitSubsequentDeceased ?? subsequentDeceasedFromLambs ?? 0;

  const requestedChipsCount = firstValidInt(
    obj.requestedChips,
    obj.requested_chips,
    obj.requestedTags,
    obj.requested_tags,
    obj.requestedEarTags,
    obj.requested_ear_tags,
    obj.aretesSolicitados,
    obj.aretes_solicitados,
    obj.chipsSolicitados,
    obj.chips_solicitados
  );

  const evidencePhotoUrl = sanitizeHttpMediaUrl(
    asNonEmptyString(
      obj.evidencePhotoUrl,
      obj.evidence_photo_url,
      obj.presignedEvidencePhotoUrl,
      obj.presigned_evidence_photo_url,
      obj.photoPresignedUrl,
      obj.photo_presigned_url,
      obj.presignedPhotoUrl,
      obj.presigned_photo_url,
      obj.photoUrl,
      obj.photo_url,
      obj.foto_evidencia_url,
      obj.foto_evidencia
    )
  );

  const evidencePhotoS3Key = asNonEmptyString(
    obj.evidencePhotoS3Key,
    obj.evidence_photo_s3_key,
    obj.foto_evidencia_s3_key
  );

  const daysElapsed = computeDaysElapsed(birthDate);
  const rawStatus = asNonEmptyString(obj.status, obj.estado)?.toUpperCase();
  const explicitLocked =
    obj.isLocked === true ||
    obj.locked === true ||
    obj.isBlocked === true ||
    obj.is_blocked === true ||
    obj.bloqueado === true;

  const serverLocked =
    explicitLocked ||
    rawStatus === 'LOCKED' ||
    rawStatus === 'BLOQUEADO';

  const isLocked =
    serverLocked ||
    (daysElapsed !== null && daysElapsed > LOCK_THRESHOLD_DAYS);

  return {
    id,
    ranchId: asNonEmptyString(obj.ranchId, obj.ranch_id, obj.ranchoId, obj.rancho_id),
    damId: asNonEmptyString(obj.damId, obj.dam_id, obj.madreId, obj.madre_id),
    damLabel,
    damUno: asNonEmptyString(obj.damUno, obj.dam_uno, obj.folio_uno_madre),
    sireId: asNonEmptyString(obj.sireId, obj.sire_id, obj.padreId, obj.padre_id),
    sireLabel,
    sireUno: asNonEmptyString(obj.sireUno, obj.sire_uno, obj.folio_uno_padre),
    externalSireFolio: asNonEmptyString(
      obj.externalSireFolio,
      obj.external_sire_folio,
      obj.sementalExternoFolio,
      obj.semental_externo_folio
    ),
    conceptionMethod: asNonEmptyString(
      obj.conceptionMethod,
      obj.conception_method,
      obj.metodoConcepcion,
      obj.metodo_concepcion
    ),
    birthDate,
    liveBornCount,
    stillbornCount,
    registeredLambsCount,
    subsequentDeceasedCount,
    requestedChipsCount,
    evidencePhotoUrl,
    evidencePhotoS3Key,
    serverLocked,
    isLocked,
    daysElapsed,
    parturitionType: asNonEmptyString(
      obj.parturitionType,
      obj.birthType,
      obj.birth_type,
      obj.tipo_parto
    ),
    notes: asNonEmptyString(obj.notes, obj.notas),
  };
}

export function normalizeBirthList(payload: unknown): BirthRecord[] {
  const unwrapped = unwrapData(payload);

  let rawList: unknown[] = [];
  if (Array.isArray(payload)) {
    rawList = payload;
  } else if (Array.isArray(unwrapped)) {
    rawList = unwrapped;
  } else {
    const obj = asRecord(unwrapped);
    if (obj) {
      const candidate =
        obj.births ?? obj.partos ?? obj.items ?? obj.content ?? obj.results;
      if (Array.isArray(candidate)) {
        rawList = candidate;
      }
    }
  }

  return rawList
    .map((item, idx) => normalizeBirth(item, idx))
    .filter((item): item is BirthRecord => item !== null);
}
