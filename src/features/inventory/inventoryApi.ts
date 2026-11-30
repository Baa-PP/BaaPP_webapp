import { apiFetch } from '../../api/client';
import { isSafeMediaUrl } from '../../api/config';
import { normalizeSex } from '../../utils/domainLabels';
import { parseDateMs } from '../../utils/formatters';
import {
  asNonEmptyString,
  asRecord,
  toFiniteNumber,
  unwrapData,
} from '../../utils/normalize';

export interface AnimalSummary {
  id: string;
  ranchId?: string;
  folioInterno: string;
  siniigaChip?: string | null;
  registroUno?: string | null;
  sex?: string;
  lifeStage?: string;
  reproductiveStatus?: string;
  breed?: string;
  color?: string;
  birthDate?: string;
  ageDays?: number;
  criador?: string | null;
  propietario?: string;
  latestWeightKg?: number | null;
  latestWeightDate?: string | null;
  status?: string;
  mortalityDate?: string | null;
  mortalityCause?: string | null;
}

export interface AnimalPage {
  items: AnimalSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface InventoryFilters {
  q: string;
  sexo: string;
  etapa_vida: string;
  estado_reproductivo: string;
  raza: string;
  estado: string;
}

export const EMPTY_INVENTORY_FILTERS: InventoryFilters = {
  q: '',
  sexo: '',
  etapa_vida: '',
  estado_reproductivo: '',
  raza: '',
  estado: '',
};

export const PAGE_SIZES = [20, 50, 100] as const;

export const LIFE_STAGES = [
  'LAMB_LACTATING',
  'LAMB_FATTENING',
  'EWE_REPLACEMENT',
  'ADULT',
] as const;

export const REPRODUCTIVE_STATUSES = [
  'EMPTY',
  'PREGNANT',
  'LACTATING',
  'STUD_RAM',
] as const;

export const ANIMAL_STATUSES = ['ACTIVE', 'SOLD', 'DECEASED'] as const;

export const MILESTONES = [
  'BIRTH',
  'WEANING',
  'DAY_120',
  'DAY_150',
  'EVALUATION',
] as const;

export interface AnimalWeight {
  id?: string;
  milestone: string;
  weightKg: number;
  date?: string;
  scrotalCircumferenceCm?: number | null;
}

export interface AnimalDetail {
  id: string;
  ranchId?: string;
  folioInterno: string;
  siniigaChip?: string | null;
  registroUno?: string | null;
  adn?: string | null;
  breed?: string;
  color?: string;
  sex: 'FEMALE' | 'MALE' | 'UNKNOWN';
  birthDate?: string;
  ageDays?: number;
  weaningDate?: string | null;
  entryReason?: string;
  criador?: string | null;
  propietario?: string | null;
  lifeStage?: string;
  reproductiveStatus?: string;
  status?: string;
  parturitionType?: string;
  conceptionMethod?: string;
  mortalityDate?: string | null;
  mortalityCause?: string | null;
  lifeStageAtDeath?: string | null;
  sireLabel?: string | null;
  sireUno?: string | null;
  damLabel?: string | null;
  damUno?: string | null;
  weights: AnimalWeight[];
  photoS3Key?: string | null;
  photoUrl?: string | null;
}

export interface WeightHistoryRow {
  id: string;
  milestone: string;
  date?: string;
  ageDays: number | null;
  weightKg: number;
  previousWeightKg: number | null;
  daysSincePrevious: number | null;
  gainKg: number | null;
  dailyGainKg: number | null;
  dailyGainGrams: number | null;
  scrotalCircumferenceCm: number | null;
}

export interface NormalizedWeightHistory {
  latestWeightKg: number | null;
  overallDailyGainKg: number | null;
  overallDailyGainGrams: number | null;
  rows: WeightHistoryRow[];
}

export function buildAnimalsQueryString(
  filters: InventoryFilters,
  page: number,
  size: number
): string {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  const raza = filters.raza.trim();
  if (q) params.set('q', q);
  if (filters.sexo) params.set('sexo', filters.sexo);
  if (filters.etapa_vida) params.set('etapa_vida', filters.etapa_vida);
  if (filters.estado_reproductivo) {
    params.set('estado_reproductivo', filters.estado_reproductivo);
  }
  if (raza) params.set('raza', raza);
  if (filters.estado) params.set('estado', filters.estado);
  params.set('page', String(page));
  params.set('size', String(size));
  return `?${params.toString()}`;
}

export function normalizeAnimal(raw: unknown): AnimalSummary | null {
  const a = asRecord(raw);
  if (!a) return null;

  const id =
    asNonEmptyString(
      a.id,
      a.animalId,
      a.animal_id,
      typeof a.id === 'number' ? String(a.id) : undefined
    ) ?? '';
  if (!id) return null;

  const latestWeightKg = toFiniteNumber(
    a.latestWeightKg,
    a.latest_weight_kg,
    a.ultimo_peso_kg
  );
  const ageDays = toFiniteNumber(a.ageDays, a.age_days, a.edad_dias);

  return {
    id,
    ranchId: asNonEmptyString(a.ranchId, a.ranch_id),
    folioInterno:
      asNonEmptyString(a.folioInterno, a.folio_interno) ?? '',
    siniigaChip:
      asNonEmptyString(a.siniigaChip, a.siniiga_chip, a.chip_siniiga) ?? null,
    registroUno: asNonEmptyString(a.registroUno, a.registro_uno) ?? null,
    sex: asNonEmptyString(a.sex, a.sexo),
    lifeStage: asNonEmptyString(a.lifeStage, a.life_stage, a.etapa_vida),
    reproductiveStatus: asNonEmptyString(
      a.reproductiveStatus,
      a.reproductive_status,
      a.estado_reproductivo
    ),
    breed: asNonEmptyString(a.breed, a.raza),
    color: asNonEmptyString(a.color),
    birthDate: asNonEmptyString(
      a.birthDate,
      a.birth_date,
      a.fecha_nacimiento
    ),
    ageDays: ageDays ?? undefined,
    criador: asNonEmptyString(a.criador, a.criador_name) ?? null,
    propietario: asNonEmptyString(a.propietario, a.owner_name, a.ranch_name),
    latestWeightKg,
    latestWeightDate:
      asNonEmptyString(
        a.latestWeightDate,
        a.latest_weight_date,
        a.fecha_ultimo_peso
      ) ?? null,
    status: asNonEmptyString(a.status, a.estado),
    mortalityDate:
      asNonEmptyString(a.mortalityDate, a.mortality_date, a.fecha_muerte) ??
      null,
    mortalityCause:
      asNonEmptyString(a.mortalityCause, a.mortality_cause, a.causa_muerte) ??
      null,
  };
}

export function normalizeAnimalPage(
  raw: unknown,
  requestedPage: number,
  requestedSize: number
): AnimalPage {
  const unwrapped = unwrapData(raw);

  if (Array.isArray(unwrapped)) {
    const items = unwrapped
      .map(normalizeAnimal)
      .filter((item): item is AnimalSummary => item !== null);
    return {
      items,
      page: 0,
      size: requestedSize,
      totalElements: items.length,
      totalPages: items.length > 0 ? 1 : 0,
    };
  }

  const obj = asRecord(unwrapped) ?? {};
  const rawItems =
    (Array.isArray(obj.items) && obj.items) ||
    (Array.isArray(obj.content) && obj.content) ||
    (Array.isArray(obj.animals) && obj.animals) ||
    (Array.isArray(obj.results) && obj.results) ||
    [];

  const items = rawItems
    .map(normalizeAnimal)
    .filter((item): item is AnimalSummary => item !== null);

  const totalElements = toFiniteNumber(obj.totalElements) ?? items.length;
  const page = toFiniteNumber(obj.page) ?? requestedPage;
  const parsedSize = toFiniteNumber(obj.size);
  const size = parsedSize !== null && parsedSize > 0 ? parsedSize : requestedSize;
  const totalPages =
    toFiniteNumber(obj.totalPages) ??
    (totalElements > 0 ? Math.ceil(totalElements / size) : 0);

  return {
    items,
    page,
    size,
    totalElements,
    totalPages,
  };
}

export function countActiveFilters(filters: InventoryFilters): number {
  let count = 0;
  if (filters.q.trim()) count += 1;
  if (filters.sexo) count += 1;
  if (filters.etapa_vida) count += 1;
  if (filters.estado_reproductivo) count += 1;
  if (filters.raza.trim()) count += 1;
  if (filters.estado) count += 1;
  return count;
}

export async function fetchAnimalsPage(
  filters: InventoryFilters,
  page: number,
  size: number,
  ranchId?: string
): Promise<AnimalPage> {
  const qs = buildAnimalsQueryString(filters, page, size);
  const res = await apiFetch<unknown>(`/animals${qs}`, { ranchId });
  return normalizeAnimalPage(res, page, size);
}

function normalizeWeights(raw: unknown): AnimalWeight[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): AnimalWeight | null => {
      const m = asRecord(item);
      if (!m) return null;
      const weightKg = toFiniteNumber(m.weightKg, m.weight_kg, m.peso_kg);
      if (weightKg === null || weightKg <= 0) return null;
      const parsedScrotal = toFiniteNumber(
        m.scrotalCircumferenceCm,
        m.scrotal_circumference_cm,
        m.circunferencia_escrotal_cm
      );
      return {
        id: asNonEmptyString(m.id),
        milestone: String(m.milestone ?? m.hito ?? '').toUpperCase(),
        weightKg,
        date: asNonEmptyString(m.date, m.measured_at, m.fecha),
        scrotalCircumferenceCm:
          parsedScrotal !== null && parsedScrotal > 0 ? parsedScrotal : null,
      };
    })
    .filter((w): w is AnimalWeight => w !== null);
}

export function normalizeAnimalDetail(raw: unknown): AnimalDetail {
  const unwrapped = unwrapData(raw);
  const unwrappedRecord = asRecord(unwrapped);
  const nested =
    unwrappedRecord && 'animal' in unwrappedRecord
      ? unwrappedRecord.animal
      : unwrapped;
  const a = asRecord(nested) ?? {};

  const sex = normalizeSex(a.sex ?? a.sexo);
  const parsedAgeDays = toFiniteNumber(a.ageDays, a.age_days, a.edad_dias);

  return {
    id:
      asNonEmptyString(
        a.id,
        a.animalId,
        a.animal_id,
        typeof a.id === 'number' ? String(a.id) : undefined
      ) ?? '',
    ranchId: asNonEmptyString(a.ranchId, a.ranch_id),
    folioInterno: asNonEmptyString(a.folioInterno, a.folio_interno) ?? '',
    siniigaChip:
      asNonEmptyString(a.siniigaChip, a.siniiga_chip, a.chip_siniiga) ?? null,
    registroUno: asNonEmptyString(a.registroUno, a.registro_uno) ?? null,
    adn: asNonEmptyString(a.adn) ?? null,
    breed: asNonEmptyString(a.breed, a.raza),
    color: asNonEmptyString(a.color),
    sex,
    birthDate: asNonEmptyString(
      a.birthDate,
      a.birth_date,
      a.fecha_nacimiento
    ),
    ageDays: parsedAgeDays ?? undefined,
    weaningDate:
      asNonEmptyString(a.weaningDate, a.weaning_date, a.fecha_destete) ?? null,
    entryReason: asNonEmptyString(
      a.entryReason,
      a.entry_reason,
      a.motivo_alta
    ),
    criador: asNonEmptyString(a.criador, a.criador_name) ?? null,
    propietario: asNonEmptyString(a.propietario, a.owner_name) ?? null,
    lifeStage: asNonEmptyString(a.lifeStage, a.life_stage, a.etapa_vida),
    reproductiveStatus: asNonEmptyString(
      a.reproductiveStatus,
      a.reproductive_status,
      a.estado_reproductivo
    ),
    status: asNonEmptyString(a.status, a.estado),
    parturitionType: asNonEmptyString(
      a.parturitionType,
      a.birth_type,
      a.tipo_parto
    ),
    conceptionMethod: asNonEmptyString(
      a.conceptionMethod,
      a.conception_method,
      a.metodo_concepcion
    ),
    mortalityDate:
      asNonEmptyString(
        a.mortalityDate,
        a.mortality_date,
        a.fecha_muerte,
        a.saleDate,
        a.sale_date
      ) ?? null,
    mortalityCause:
      asNonEmptyString(
        a.mortalityCause,
        a.mortality_cause,
        a.causa_muerte,
        a.saleCause,
        a.sale_cause,
        a.saleReason,
        a.sale_reason
      ) ?? null,
    lifeStageAtDeath:
      asNonEmptyString(
        a.lifeStageAtDeath,
        a.life_stage_at_death,
        a.etapa_al_morir
      ) ?? null,
    sireLabel:
      asNonEmptyString(
        a.sire_name,
        a.padre_name,
        a.padre,
        a.sire,
        a.externalSireFolio,
        a.folio_padre_externo
      ) ?? null,
    sireUno:
      asNonEmptyString(
        a.sire_uno,
        a.folio_uno_padre,
        a.sire_folio,
        a.padre_folio
      ) ?? null,
    damLabel:
      asNonEmptyString(
        a.dam_name,
        a.madre_name,
        a.madre,
        a.dam,
        a.externalDamFolio,
        a.folio_madre_externo
      ) ?? null,
    damUno:
      asNonEmptyString(
        a.dam_uno,
        a.folio_uno_madre,
        a.dam_folio,
        a.madre_folio
      ) ?? null,
    weights: normalizeWeights(
      a.weights ?? a.measurements ?? a.weight_measurements ?? a.pesajes
    ),
    photoS3Key:
      asNonEmptyString(a.photoS3Key, a.photo_s3_key, a.foto_s3_key) ?? null,
    photoUrl:
      [a.photoUrl, a.presigned_photo_url, a.photo_presigned_url, a.photo_url]
        .map((val) => asNonEmptyString(val))
        .find((url): url is string => isSafeMediaUrl(url)) ?? null,
  };
}

export async function fetchAnimalDetail(
  animalId: string,
  ranchId?: string
): Promise<AnimalDetail> {
  const payload = await apiFetch<unknown>(
    `/animals/${encodeURIComponent(animalId)}`,
    { ranchId }
  );
  return normalizeAnimalDetail(payload);
}

export async function fetchPresignedAnimalPhoto(
  s3Key: string,
  ranchId: string
): Promise<string | null> {
  const res = await apiFetch<unknown>(
    `/media/presigned-download?s3Key=${encodeURIComponent(s3Key)}`,
    { ranchId }
  );
  const root = asRecord(res);
  const data = asRecord(unwrapData(res));
  const candidate = asNonEmptyString(
    root?.downloadUrl,
    data?.downloadUrl,
    root?.url,
    data?.url
  );
  return isSafeMediaUrl(candidate) ? candidate : null;
}

function daysBetween(startDate?: string, endDate?: string): number | null {
  const start = parseDateMs(startDate);
  const end = parseDateMs(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

function compareWeightsChronologically(
  a: { date?: string; id?: string },
  b: { date?: string; id?: string }
): number {
  const ta = parseDateMs(a.date);
  const tb = parseDateMs(b.date);
  const aDated = Number.isFinite(ta);
  const bDated = Number.isFinite(tb);
  if (aDated !== bDated) {
    return aDated ? -1 : 1;
  }
  if (aDated && bDated && ta !== tb) {
    return ta - tb;
  }
  return (a.id ?? '').localeCompare(b.id ?? '');
}

export function buildFallbackWeightHistory(
  weights: AnimalWeight[],
  birthDate?: string
): NormalizedWeightHistory {
  const sorted = [...weights].sort(compareWeightsChronologically);

  const rows: WeightHistoryRow[] = sorted.map((w, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const daysPrev = prev ? daysBetween(prev.date, w.date) : null;
    const gainKg = prev ? w.weightKg - prev.weightKg : null;
    const dailyGainKg =
      gainKg !== null && daysPrev !== null && daysPrev > 0
        ? gainKg / daysPrev
        : null;
    const dailyGainGrams =
      dailyGainKg !== null ? Math.round(dailyGainKg * 1000) : null;
    const ageDays = birthDate ? daysBetween(birthDate, w.date) : null;

    return {
      id: w.id || `${w.milestone}-${w.date ?? 'nodate'}-${idx}`,
      milestone: w.milestone,
      date: w.date,
      ageDays: ageDays !== null && ageDays >= 0 ? ageDays : null,
      weightKg: w.weightKg,
      previousWeightKg: prev ? prev.weightKg : null,
      daysSincePrevious: daysPrev,
      gainKg,
      dailyGainKg,
      dailyGainGrams,
      scrotalCircumferenceCm: w.scrotalCircumferenceCm ?? null,
    };
  });

  const first = rows[0] ?? null;
  const last = rows.length > 0 ? rows[rows.length - 1] : null;
  const totalDays = first && last ? daysBetween(first.date, last.date) : null;
  const overallDailyGainKg =
    first && last && totalDays !== null && totalDays > 0
      ? (last.weightKg - first.weightKg) / totalDays
      : null;

  return {
    latestWeightKg: last ? last.weightKg : null,
    overallDailyGainKg,
    overallDailyGainGrams:
      overallDailyGainKg !== null ? Math.round(overallDailyGainKg * 1000) : null,
    rows,
  };
}

export function normalizeBe009WeightHistory(
  raw: unknown,
  detailWeights: AnimalWeight[],
  birthDate?: string
): NormalizedWeightHistory {
  const unwrapped = unwrapData(raw);
  const obj = asRecord(unwrapped) ?? {};

  const rawList = Array.isArray(obj.weights)
    ? obj.weights
    : Array.isArray(unwrapped)
      ? unwrapped
      : [];

  // Index scrotalCircumferenceCm from BE-005 detail weights (by id, fallback milestone+date)
  const scrotalById = new Map<string, number>();
  const scrotalByKey = new Map<string, number>();
  detailWeights.forEach((w) => {
    if (
      w.scrotalCircumferenceCm !== null &&
      w.scrotalCircumferenceCm !== undefined
    ) {
      if (w.id) scrotalById.set(w.id, w.scrotalCircumferenceCm);
      if (w.date) {
        scrotalByKey.set(`${w.milestone}|${w.date}`, w.scrotalCircumferenceCm);
      }
    }
  });

  // Preserve the exact array order returned by BE-009 (sorted chronologically by date + UUID.compareTo on server)
  const parsedRows: WeightHistoryRow[] = rawList
    .map((item, idx): WeightHistoryRow | null => {
      const m = asRecord(item);
      if (!m) return null;
      const weightKg = toFiniteNumber(m.weightKg, m.weight_kg, m.peso_kg);
      if (weightKg === null || weightKg <= 0) return null;

      const id =
        asNonEmptyString(
          m.id,
          m.weightId,
          m.weight_id,
          typeof m.id === 'number' ? String(m.id) : undefined
        ) ?? `row-${idx}`;
      const milestone = String(m.milestone ?? m.hito ?? '').trim().toUpperCase();
      const date = asNonEmptyString(m.date, m.measured_at, m.fecha);
      const rawDailyKg = toFiniteNumber(m.dailyGainKg, m.daily_gain_kg);
      const rawDailyGrams = toFiniteNumber(
        m.dailyGainGrams,
        m.daily_gain_grams
      );
      const dailyGainKg =
        rawDailyKg ?? (rawDailyGrams !== null ? rawDailyGrams / 1000 : null);
      const dailyGainGrams =
        rawDailyGrams !== null
          ? Math.round(rawDailyGrams)
          : dailyGainKg !== null
            ? Math.round(dailyGainKg * 1000)
            : null;
      const rawScrotal = toFiniteNumber(
        m.scrotalCircumferenceCm,
        m.scrotal_circumference_cm,
        m.circunferencia_escrotal_cm
      );
      const scrotalCircumferenceCm =
        (rawScrotal !== null && rawScrotal > 0 ? rawScrotal : null) ??
        scrotalById.get(id) ??
        (date ? (scrotalByKey.get(`${milestone}|${date}`) ?? null) : null);

      return {
        id,
        milestone,
        date,
        ageDays: toFiniteNumber(m.ageDays, m.age_days, m.edad_dias),
        weightKg,
        previousWeightKg: toFiniteNumber(
          m.previousWeightKg,
          m.previous_weight_kg
        ),
        daysSincePrevious: toFiniteNumber(
          m.daysSincePrevious,
          m.days_since_previous
        ),
        gainKg: toFiniteNumber(m.gainKg, m.gain_kg),
        dailyGainKg,
        dailyGainGrams,
        scrotalCircumferenceCm,
      };
    })
    .filter((row): row is WeightHistoryRow => row !== null);

  // Only backfill missing interval fields when the server did not return them at all
  const rows: WeightHistoryRow[] = parsedRows.map((row, idx) => {
    const prev = idx > 0 ? parsedRows[idx - 1] : null;
    const previousWeightKg = row.previousWeightKg ?? (prev ? prev.weightKg : null);
    const daysSincePrevious =
      row.daysSincePrevious ?? (prev ? daysBetween(prev.date, row.date) : null);
    const gainKg =
      row.gainKg ??
      (previousWeightKg !== null ? row.weightKg - previousWeightKg : null);
    const derivedDailyGainKg =
      gainKg !== null && daysSincePrevious !== null && daysSincePrevious > 0
        ? gainKg / daysSincePrevious
        : null;
    const dailyGainKg = row.dailyGainKg ?? derivedDailyGainKg;
    const dailyGainGrams =
      row.dailyGainGrams ??
      (dailyGainKg !== null ? Math.round(dailyGainKg * 1000) : null);
    const derivedAge = birthDate ? daysBetween(birthDate, row.date) : null;
    const ageDays =
      row.ageDays ?? (derivedAge !== null && derivedAge >= 0 ? derivedAge : null);

    return {
      ...row,
      ageDays,
      previousWeightKg,
      daysSincePrevious,
      gainKg,
      dailyGainKg,
      dailyGainGrams,
    };
  });

  const first = rows[0] ?? null;
  const last = rows.length > 0 ? rows[rows.length - 1] : null;
  const totalDays = first && last ? daysBetween(first.date, last.date) : null;
  const derivedOverallDailyGainKg =
    first && last && totalDays !== null && totalDays > 0
      ? (last.weightKg - first.weightKg) / totalDays
      : null;

  const rawOverallKg = toFiniteNumber(
    obj.overallDailyGainKg,
    obj.overall_daily_gain_kg
  );
  const rawOverallGrams = toFiniteNumber(
    obj.overallDailyGainGrams,
    obj.overall_daily_gain_grams
  );
  const overallDailyGainKg =
    rawOverallKg ??
    (rawOverallGrams !== null ? rawOverallGrams / 1000 : derivedOverallDailyGainKg);

  return {
    latestWeightKg:
      toFiniteNumber(obj.latestWeightKg, obj.latest_weight_kg) ??
      (last ? last.weightKg : null),
    overallDailyGainKg,
    overallDailyGainGrams:
      rawOverallGrams !== null
        ? Math.round(rawOverallGrams)
        : overallDailyGainKg !== null
          ? Math.round(overallDailyGainKg * 1000)
          : null,
    rows,
  };
}

export async function fetchAnimalWeights(
  animalId: string,
  ranchId?: string,
  signal?: AbortSignal
): Promise<unknown> {
  return apiFetch<unknown>(`/animals/${encodeURIComponent(animalId)}/weights`, {
    ranchId,
    signal,
  });
}
