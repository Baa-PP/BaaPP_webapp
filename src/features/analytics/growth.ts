import { normalizeSex } from '../../utils/domainLabels';
import {
  asNonEmptyString,
  asRecord,
  firstValidInt,
  roundTo,
  toFiniteNumber,
  toOptionalBoolean,
} from '../../utils/normalize';
import {
  DEFAULT_SALE_WEIGHT_TARGET_KG,
  SLOW_GROWTH_GDP_THRESHOLD_G,
  type ExtractedStageWeights,
  type GrowthAnimalSeries,
  type GrowthDestinationSuggestion,
  type GrowthOverviewSummary,
  type GrowthRankEntryRecord,
  type StageWeightAverage,
  type StageWeightPointRecord,
} from './types';

const STAGE_METADATA: ReadonlyArray<{
  key: StageWeightAverage['stageKey'];
  label: string;
}> = [
  { key: 'BIRTH', label: 'Nacimiento' },
  { key: 'WEANING', label: 'Destete' },
  { key: 'DAY_120', label: '120 días' },
  { key: 'DAY_150', label: '150 días' },
  { key: 'EVALUATION', label: 'Evaluación' },
];

export function averageNonNull(
  values: Array<number | null>,
  decimals: number
): number | null {
  const valid = values.filter(
    (v): v is number => v !== null && Number.isFinite(v)
  );
  if (valid.length === 0) return null;
  const total = valid.reduce((sum, v) => sum + v, 0);
  return roundTo(total / valid.length, decimals);
}

function toStageSex(value: unknown): 'FEMALE' | 'MALE' | null {
  const sex = normalizeSex(value);
  return sex === 'UNKNOWN' ? null : sex;
}

function normalizeStageKey(
  ...values: unknown[]
): StageWeightAverage['stageKey'] | null {
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const norm = v
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '_');
    if (norm === 'BIRTH' || norm === 'NACIMIENTO') return 'BIRTH';
    if (norm === 'WEANING' || norm === 'DESTETE') return 'WEANING';
    if (norm === 'DAY_120' || norm === 'DAY120' || norm === '120_DIAS' || norm === '120D') {
      return 'DAY_120';
    }
    if (norm === 'DAY_150' || norm === 'DAY150' || norm === '150_DIAS' || norm === '150D') {
      return 'DAY_150';
    }
    if (norm === 'EVALUATION' || norm === 'EVALUACION') return 'EVALUATION';
  }
  return null;
}

export function extractStageWeights(
  rootObj: Record<string, unknown> | null
): ExtractedStageWeights {
  const rawPoints = rootObj
    ? (rootObj.weightByStage ??
        rootObj.weight_by_stage ??
        rootObj.stageWeights ??
        rootObj.pesoPorEtapa ??
        rootObj.peso_por_etapa)
    : undefined;

  const stageBuckets = new Map<
    StageWeightAverage['stageKey'],
    {
      weightedSum: number;
      totalCount: number;
      femalesSum: number;
      femalesCount: number;
      malesSum: number;
      malesCount: number;
    }
  >();
  const stagePoints: StageWeightPointRecord[] = [];
  const animalSeriesMap = new Map<string, GrowthAnimalSeries>();

  if (Array.isArray(rawPoints)) {
    for (let idx = 0; idx < rawPoints.length; idx++) {
      const obj = asRecord(rawPoints[idx]);
      if (!obj) continue;
      const stageKey = normalizeStageKey(
        obj.stage,
        obj.milestone,
        obj.hito,
        obj.etapa
      );
      if (!stageKey) continue;
      const stageLabel =
        STAGE_METADATA.find((m) => m.key === stageKey)?.label ?? stageKey;

      const weightKg = toFiniteNumber(
        obj.weightKg,
        obj.weight_kg,
        obj.pesoKg,
        obj.peso_kg,
        obj.averageWeightKg,
        obj.average_weight_kg,
        obj.avgWeightKg,
        obj.avg_weight_kg,
        obj.pesoPromedioKg,
        obj.peso_promedio_kg,
        obj.ranchAverageKg,
        obj.ranch_average_kg,
        obj.promedioRanchoKg,
        obj.promedio_rancho_kg
      );
      if (weightKg === null || weightKg <= 0) continue;

      // Preserve pre-refactor count semantics: a negative primary sampleCount falls back to 1 instead of skipping to later aliases like count: 0.
      const rawCount = toFiniteNumber(
        obj.sampleCount,
        obj.sample_count,
        obj.count,
        obj.animales,
        obj.total,
        obj.cantidad
      );
      const count = rawCount === null || rawCount < 0 ? 1 : Math.trunc(rawCount);
      if (count <= 0) continue;

      const bucket = stageBuckets.get(stageKey) ?? {
        weightedSum: 0,
        totalCount: 0,
        femalesSum: 0,
        femalesCount: 0,
        malesSum: 0,
        malesCount: 0,
      };
      bucket.weightedSum += weightKg * count;
      bucket.totalCount += count;

      const sex = toStageSex(obj.sex ?? obj.sexo);
      const explicitFemalesAvg = toFiniteNumber(
        obj.femalesAvgKg,
        obj.females_avg_kg,
        obj.pesoPromedioHembrasKg
      );
      const explicitMalesAvg = toFiniteNumber(
        obj.malesAvgKg,
        obj.males_avg_kg,
        obj.pesoPromedioMachosKg
      );

      if (sex === 'FEMALE') {
        bucket.femalesSum += weightKg * count;
        bucket.femalesCount += count;
      } else if (sex === 'MALE') {
        bucket.malesSum += weightKg * count;
        bucket.malesCount += count;
      } else {
        if (explicitFemalesAvg !== null && explicitFemalesAvg > 0) {
          bucket.femalesSum += explicitFemalesAvg * count;
          bucket.femalesCount += count;
        }
        if (explicitMalesAvg !== null && explicitMalesAvg > 0) {
          bucket.malesSum += explicitMalesAvg * count;
          bucket.malesCount += count;
        }
      }
      stageBuckets.set(stageKey, bucket);

      const animalId =
        asNonEmptyString(obj.animalId, obj.animal_id, obj.id) ?? null;
      const folioInterno =
        asNonEmptyString(
          obj.folioInterno,
          obj.folio_interno,
          obj.folio,
          obj.arete
        ) ?? null;

      if (animalId || folioInterno) {
        const ranchAverageKg = toFiniteNumber(
          obj.ranchAverageKg,
          obj.ranch_average_kg,
          obj.promedioRanchoKg,
          obj.promedio_rancho_kg
        );
        const explicitDiffKg = toFiniteNumber(
          obj.differenceKg,
          obj.difference_kg,
          obj.diferenciaKg,
          obj.diferencia_kg
        );
        const roundedWeight = roundTo(weightKg, 2);
        const roundedRanchAvg =
          ranchAverageKg !== null ? roundTo(ranchAverageKg, 2) : null;
        const pointRecord: StageWeightPointRecord = {
          key: `${animalId ?? folioInterno}-${stageKey}-${idx}`,
          animalId,
          folioInterno,
          sex,
          stageKey,
          stageLabel,
          date:
            asNonEmptyString(obj.date, obj.fecha, obj.measuredAt, obj.measured_at) ??
            null,
          weightKg: roundedWeight,
          ranchAverageKg: roundedRanchAvg,
          differenceKg:
            explicitDiffKg !== null
              ? roundTo(explicitDiffKg, 2)
              : roundedRanchAvg !== null
                ? roundTo(roundedWeight - roundedRanchAvg, 2)
                : null,
          scrotalCircumferenceCm: toFiniteNumber(
            obj.scrotalCircumferenceCm,
            obj.scrotal_circumference_cm,
            obj.circunferenciaEscrotalCm,
            obj.circunferencia_escrotal_cm
          ),
        };
        stagePoints.push(pointRecord);

        const seriesKey = animalId ?? (folioInterno as string);
        const existingSeries = animalSeriesMap.get(seriesKey) ?? {
          animalKey: seriesKey,
          animalId,
          folioInterno: folioInterno ?? `ID ${(animalId as string).slice(0, 8)}`,
          sex,
          weightsByStage: {},
        };
        if (!existingSeries.sex && sex) existingSeries.sex = sex;
        existingSeries.weightsByStage[stageKey] = pointRecord;
        animalSeriesMap.set(seriesKey, existingSeries);
      }
    }
  }

  const stageAverages: StageWeightAverage[] = [];
  for (const meta of STAGE_METADATA) {
    const bucket = stageBuckets.get(meta.key);
    if (!bucket || bucket.totalCount <= 0) continue;
    stageAverages.push({
      stageKey: meta.key,
      stageLabel: meta.label,
      averageWeightKg: roundTo(bucket.weightedSum / bucket.totalCount, 2),
      sampleCount: bucket.totalCount,
      femalesAvgKg:
        bucket.femalesCount > 0
          ? roundTo(bucket.femalesSum / bucket.femalesCount, 2)
          : null,
      femalesCount: bucket.femalesCount,
      malesAvgKg:
        bucket.malesCount > 0
          ? roundTo(bucket.malesSum / bucket.malesCount, 2)
          : null,
      malesCount: bucket.malesCount,
    });
  }

  const animalSeries = Array.from(animalSeriesMap.values()).sort((a, b) => {
    const stageCountDiff =
      Object.keys(b.weightsByStage).length -
      Object.keys(a.weightsByStage).length;
    if (stageCountDiff !== 0) return stageCountDiff;
    return a.folioInterno.localeCompare(b.folioInterno, 'es-MX', {
      numeric: true,
    });
  });

  return {
    stageAverages,
    stagePoints,
    animalSeries,
  };
}

function normalizeGrowthDestination(
  ...values: unknown[]
): GrowthDestinationSuggestion | null {
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const upper = v.trim().toUpperCase();
    if (!upper) continue;
    if (upper === 'SELL' || upper === 'VENTA') return 'SELL';
    if (
      upper === 'BREEDING' ||
      upper === 'CRIA' ||
      upper === 'CRÍA' ||
      upper === 'REEMPLAZO'
    ) {
      return 'BREEDING';
    }
    if (upper === 'FATTENING' || upper === 'ENGORDA') return 'FATTENING';
  }
  return null;
}

export function buildGrowthOverviewSummary(
  rootObj: Record<string, unknown> | null,
  extracted: ExtractedStageWeights
): GrowthOverviewSummary {
  const saleWeightTargetKg =
    (rootObj
      ? toFiniteNumber(
          rootObj.saleWeightTargetKg,
          rootObj.targetSaleWeightKg,
          rootObj.peso_meta_venta_kg,
          rootObj.pesoMetaVentaKg
        )
      : null) ?? DEFAULT_SALE_WEIGHT_TARGET_KG;

  const rawRanking = rootObj
    ? (rootObj.growthRanking ??
        rootObj.growth_ranking ??
        rootObj.rankingCrecimiento ??
        rootObj.ranking_crecimiento ??
        rootObj.growthRankings ??
        rootObj.lambGrowthRanking)
    : undefined;

  const preliminaryEntries: Array<{
    key: string;
    animalId: string | null;
    folioInterno: string;
    sex: 'FEMALE' | 'MALE' | null;
    ageDays: number | null;
    dailyGainGrams: number | null;
    explicitRanchAvgG: number | null;
    explicitDiffG: number | null;
    estimatedWeightTodayKg: number | null;
    ranchPercentile: number | null;
    slowGrowth: boolean;
    estimatedSaleDate: string | null;
    reachedSaleTarget: boolean;
    suggestion: GrowthDestinationSuggestion | null;
  }> = [];

  if (Array.isArray(rawRanking)) {
    for (let idx = 0; idx < rawRanking.length; idx++) {
      const obj = asRecord(rawRanking[idx]);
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

      let dailyGainGrams = toFiniteNumber(
        obj.dailyGainGrams,
        obj.daily_gain_grams,
        obj.gdpGrams,
        obj.gdp_grams,
        obj.adgGrams,
        obj.adg_grams,
        obj.gananciaDiariaG,
        obj.ganancia_diaria_g,
        obj.dailyGainG,
        obj.gdpG,
        obj.gdp
      );
      if (dailyGainGrams === null) {
        const gainKgPerDay = toFiniteNumber(
          obj.dailyGainKg,
          obj.daily_gain_kg,
          obj.kgDia,
          obj.kg_dia
        );
        if (gainKgPerDay !== null) {
          dailyGainGrams = gainKgPerDay * 1000;
        }
      }
      if (dailyGainGrams !== null) {
        dailyGainGrams = Math.round(dailyGainGrams);
      }

      if (!animalId && !rawFolio && dailyGainGrams === null) continue;

      const folioInterno =
        rawFolio ??
        (animalId ? `ID ${animalId.slice(0, 8)}` : `Cordero #${idx + 1}`);

      const estimatedWeightTodayKg = toFiniteNumber(
        obj.estimatedWeightTodayKg,
        obj.estimated_weight_today_kg,
        obj.estimatedCurrentWeightKg,
        obj.estimated_current_weight_kg,
        obj.pesoEstimadoHoyKg,
        obj.peso_estimado_hoy_kg,
        obj.currentWeightKg,
        obj.weightKg,
        obj.pesoKg
      );
      const roundedEstWeight =
        estimatedWeightTodayKg !== null
          ? roundTo(estimatedWeightTodayKg, 1)
          : null;

      const explicitRanchAvgG = toFiniteNumber(
        obj.ranchAvgDailyGainGrams,
        obj.ranch_avg_daily_gain_grams,
        obj.ranchAverageDailyGainGrams,
        obj.promedioRanchoGdpG,
        obj.promedio_rancho_gdp_g
      );
      const explicitDiffG = toFiniteNumber(
        obj.diffVsRanchAvgGrams,
        obj.diff_vs_ranch_avg_grams,
        obj.diferenciaPromedioG,
        obj.diferencia_promedio_g
      );

      const rawPercentile = toFiniteNumber(
        obj.ranchPercentile,
        obj.ranch_percentile,
        obj.percentilRancho,
        obj.percentil_rancho,
        obj.percentile
      );
      const ranchPercentile =
        rawPercentile !== null ? Math.round(rawPercentile) : null;

      const explicitSlowGrowth = toOptionalBoolean(
        obj.slowGrowth,
        obj.slow_growth,
        obj.creceLento,
        obj.crece_lento
      );
      const slowGrowth =
        explicitSlowGrowth ??
        (dailyGainGrams !== null &&
          dailyGainGrams < SLOW_GROWTH_GDP_THRESHOLD_G);

      const estimatedSaleDate =
        asNonEmptyString(
          obj.estimatedSaleDate,
          obj.estimated_sale_date,
          obj.fechaEstimadaVenta,
          obj.fecha_estimada_venta,
          obj.targetWeightDate
        ) ?? null;

      const explicitReached = toOptionalBoolean(
        obj.reachedSaleTarget,
        obj.reached_sale_target,
        obj.pesoMetaAlcanzado
      );
      const reachedSaleTarget =
        explicitReached ??
        (roundedEstWeight !== null && roundedEstWeight >= saleWeightTargetKg);

      preliminaryEntries.push({
        key: animalId ? `${animalId}-${idx}` : `${folioInterno}-${idx}`,
        animalId,
        folioInterno,
        sex: toStageSex(obj.sex ?? obj.sexo),
        ageDays: firstValidInt(
          obj.ageDays,
          obj.age_days,
          obj.edadDias,
          obj.edad_dias
        ),
        dailyGainGrams,
        explicitRanchAvgG:
          explicitRanchAvgG !== null ? Math.round(explicitRanchAvgG) : null,
        explicitDiffG:
          explicitDiffG !== null ? Math.round(explicitDiffG) : null,
        estimatedWeightTodayKg: roundedEstWeight,
        ranchPercentile,
        slowGrowth,
        estimatedSaleDate,
        reachedSaleTarget,
        suggestion: normalizeGrowthDestination(
          obj.suggestion,
          obj.destinoSugerido,
          obj.destino_sugerido,
          obj.suggestedDestination,
          obj.destination
        ),
      });
    }
  }

  const explicitRootAvgG = rootObj
    ? toFiniteNumber(
        rootObj.ranchAverageDailyGainGrams,
        rootObj.ranch_average_daily_gain_grams,
        rootObj.averageDailyGainGrams,
        rootObj.avgGdpGrams,
        rootObj.promedioRanchoGdpG,
        rootObj.promedio_rancho_gdp_g
      )
    : null;

  const computedEntryAvgG = averageNonNull(
    preliminaryEntries.map((e) => e.dailyGainGrams),
    0
  );
  const firstEntryRanchAvgG =
    preliminaryEntries.find((e) => e.explicitRanchAvgG !== null)
      ?.explicitRanchAvgG ?? null;

  const ranchAverageDailyGainGrams =
    explicitRootAvgG !== null
      ? Math.round(explicitRootAvgG)
      : (firstEntryRanchAvgG ?? computedEntryAvgG);

  const ranking: GrowthRankEntryRecord[] = preliminaryEntries
    .map((e) => {
      const ranchAvg = e.explicitRanchAvgG ?? ranchAverageDailyGainGrams;
      const diffVsRanchAvgGrams =
        e.explicitDiffG ??
        (e.dailyGainGrams !== null && ranchAvg !== null
          ? Math.round(e.dailyGainGrams - ranchAvg)
          : null);
      return {
        key: e.key,
        animalId: e.animalId,
        folioInterno: e.folioInterno,
        sex: e.sex,
        ageDays: e.ageDays,
        dailyGainGrams: e.dailyGainGrams,
        ranchAvgDailyGainGrams: ranchAvg,
        diffVsRanchAvgGrams,
        estimatedWeightTodayKg: e.estimatedWeightTodayKg,
        ranchPercentile: e.ranchPercentile,
        slowGrowth: e.slowGrowth,
        estimatedSaleDate: e.estimatedSaleDate,
        reachedSaleTarget: e.reachedSaleTarget,
        suggestion: e.suggestion,
      };
    })
    .sort((a, b) => {
      const gdpDiff =
        (b.dailyGainGrams ?? Number.NEGATIVE_INFINITY) -
        (a.dailyGainGrams ?? Number.NEGATIVE_INFINITY);
      if (gdpDiff !== 0) return gdpDiff;
      const pctDiff = (b.ranchPercentile ?? -1) - (a.ranchPercentile ?? -1);
      if (pctDiff !== 0) return pctDiff;
      return a.folioInterno.localeCompare(b.folioInterno, 'es-MX', {
        numeric: true,
      });
    });

  return {
    stageAverages: extracted.stageAverages,
    stagePoints: extracted.stagePoints,
    animalSeries: extracted.animalSeries,
    ranking,
    ranchAverageDailyGainGrams,
    saleWeightTargetKg,
    slowGrowthCount: ranking.filter((r) => r.slowGrowth).length,
    reachedTargetCount: ranking.filter((r) => r.reachedSaleTarget).length,
    projectedSaleCount: ranking.filter(
      (r) => !r.reachedSaleTarget && r.estimatedSaleDate !== null
    ).length,
    hasData:
      extracted.stageAverages.length > 0 ||
      extracted.stagePoints.length > 0 ||
      ranking.length > 0,
  };
}
