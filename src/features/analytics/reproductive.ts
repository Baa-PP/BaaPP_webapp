import {
  asNonEmptyString,
  asRecord,
  firstValidInt,
  roundTo,
  toFiniteNumber,
  toOptionalBoolean,
  unwrapData,
} from '../../utils/normalize';
import { buildGrowthOverviewSummary, extractStageWeights } from './growth';
import {
  aggregateMatchedRatio,
  buildMortalityWeaningSummary,
} from './mortalityWeaning';
import { buildPendingWeaningsSummary } from './pendingWeanings';
import {
  MORTALITY_ALERT_THRESHOLD_PCT,
  type HerdSummaryMetric,
  type ReproductiveOverview,
  type SeasonReproductionMetric,
} from './types';
import { normalizeUnproductiveFemalesOverview } from './unproductiveFemales';

export function formatSeasonLabel(rawSeason: string, index: number): string {
  const trimmed = rawSeason.trim();
  if (!trimmed) return `Temporada ${index + 1}`;

  const dateMatch = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(trimmed);
  if (dateMatch) {
    const year = dateMatch[1];
    const month = Number(dateMatch[2]);
    if (month >= 1 && month <= 12) {
      const quarter = Math.floor((month - 1) / 3) + 1;
      return `${year} T${quarter}`;
    }
  }

  const quarterMatch = /^(\d{4})[-/\s]?[QT]([1-4])$/i.exec(trimmed);
  if (quarterMatch) {
    return `${quarterMatch[1]} T${quarterMatch[2]}`;
  }

  return trimmed;
}

export function normalizeSeasonIndicator(
  raw: unknown,
  index: number
): SeasonReproductionMetric | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const rawSeason =
    asNonEmptyString(
      obj.season,
      obj.temporada,
      obj.period,
      obj.quarter,
      obj.label
    ) ?? `season-${String(index + 1).padStart(2, '0')}`;

  const exposedFemales = firstValidInt(
    obj.exposedFemales,
    obj.exposed_females,
    obj.exposed,
    obj.expuestas
  );
  const diagnosed = firstValidInt(obj.diagnosed, obj.diagnosticadas);
  const pregnant = firstValidInt(obj.pregnant, obj.prenadas);
  const births = firstValidInt(obj.births, obj.partos);
  const offspringBorn = firstValidInt(
    obj.offspringBorn,
    obj.offspring_born,
    obj.crias_nacidas,
    obj.criasNacidas
  );

  const explicitPregnancyPct = toFiniteNumber(
    obj.pregnancyPct,
    obj.pct_prenez,
    obj.pregnancy_pct,
    obj.pregnancyRate
  );
  const pregnancyPct =
    explicitPregnancyPct !== null
      ? roundTo(explicitPregnancyPct, 1)
      : pregnant !== null && diagnosed !== null && diagnosed > 0
        ? roundTo((pregnant / diagnosed) * 100, 1)
        : pregnant !== null &&
            (diagnosed === null || (diagnosed === 0 && pregnant > 0)) &&
            exposedFemales !== null &&
            exposedFemales > 0
          ? roundTo((pregnant / exposedFemales) * 100, 1)
          : null;

  const explicitBirthsPerPregnantPct = toFiniteNumber(
    obj.birthsPerPregnantPct,
    obj.birthsOverPregnantPct,
    obj.births_per_pregnant_pct,
    obj.pct_partos_prenadas,
    obj.pctPartosPrenadas
  );
  const birthsPerPregnantPct =
    explicitBirthsPerPregnantPct !== null
      ? roundTo(explicitBirthsPerPregnantPct, 1)
      : births !== null && pregnant !== null && pregnant > 0
        ? roundTo((births / pregnant) * 100, 1)
        : null;

  // V4__vistas.sql defines pct_parto as 100.0 * COUNT(b.id) / COUNT(*) (partos / expuestas)
  const explicitBirthsPerExposedPct = toFiniteNumber(
    obj.birthsPerExposedPct,
    obj.birthsOverExposedPct,
    obj.births_per_exposed_pct,
    obj.pct_partos_expuestas,
    obj.pctPartosExpuestas,
    obj.birthPct,
    obj.pct_parto,
    obj.birthRate
  );
  const birthsPerExposedPct =
    explicitBirthsPerExposedPct !== null
      ? roundTo(explicitBirthsPerExposedPct, 1)
      : births !== null && exposedFemales !== null && exposedFemales > 0
        ? roundTo((births / exposedFemales) * 100, 1)
        : null;

  const explicitProlificity = toFiniteNumber(
    obj.prolificity,
    obj.prolificidad,
    obj.crias_por_parto,
    obj.criasPorParto,
    obj.lambsPerBirth
  );
  const prolificity =
    explicitProlificity !== null
      ? roundTo(explicitProlificity, 2)
      : offspringBorn !== null && births !== null && births > 0
        ? roundTo(offspringBorn / births, 2)
        : null;

  const explicitOffspringDead = firstValidInt(
    obj.offspringDead,
    obj.offspring_dead,
    obj.crias_muertas,
    obj.criasMuertas,
    obj.lambsDead,
    obj.lambs_dead,
    obj.deceasedOffspring
  );
  const birthDead = firstValidInt(
    obj.birthDead,
    obj.birth_dead,
    obj.stillborn,
    obj.stillbirths,
    obj.nacidos_muertos,
    obj.nacidosMuertos,
    obj.crias_muertas_nacimiento
  );
  const preWeaningDead = firstValidInt(
    obj.preWeaningDead,
    obj.pre_weaning_dead,
    obj.muertas_predestete,
    obj.muertasPredestete,
    obj.crias_muertas_despues,
    obj.muertas_despues
  );
  const offspringDead =
    explicitOffspringDead !== null
      ? explicitOffspringDead
      : birthDead !== null && preWeaningDead !== null
        ? birthDead + preWeaningDead
        : null;
  const explicitAliveAtBirth = firstValidInt(
    obj.offspringBornAlive,
    obj.offspring_born_alive,
    obj.liveBirths,
    obj.live_births,
    obj.nacidos_vivos,
    obj.nacidosVivos
  );
  const offspringAliveAtBirth =
    explicitAliveAtBirth !== null
      ? explicitAliveAtBirth
      : offspringBorn !== null && birthDead !== null
        ? Math.max(0, offspringBorn - birthDead)
        : null;

  const explicitMortalityPct = toFiniteNumber(
    obj.mortalityPct,
    obj.pct_mortalidad,
    obj.mortality_pct,
    obj.pctMortalidad
  );
  const mortalityPct =
    explicitMortalityPct !== null
      ? roundTo(explicitMortalityPct, 1)
      : offspringDead !== null && offspringBorn !== null && offspringBorn > 0
        ? roundTo((offspringDead / offspringBorn) * 100, 1)
        : null;

  const explicitBirthMortalityPct = toFiniteNumber(
    obj.birthMortalityPct,
    obj.birth_mortality_pct,
    obj.stillbirthPct,
    obj.pct_mortalidad_nacimiento,
    obj.pctMortalidadNacimiento
  );
  const birthMortalityPct =
    explicitBirthMortalityPct !== null
      ? roundTo(explicitBirthMortalityPct, 1)
      : birthDead !== null && offspringBorn !== null && offspringBorn > 0
        ? roundTo((birthDead / offspringBorn) * 100, 1)
        : null;

  const explicitPreWeaningMortalityPct = toFiniteNumber(
    obj.preWeaningMortalityPct,
    obj.pre_weaning_mortality_pct,
    obj.predesteteMortalityPct,
    obj.pct_mortalidad_predestete,
    obj.pctMortalidadPredestete
  );
  const preWeaningMortalityPct =
    explicitPreWeaningMortalityPct !== null
      ? roundTo(explicitPreWeaningMortalityPct, 1)
      : preWeaningDead !== null && offspringBorn !== null && offspringBorn > 0
        ? roundTo((preWeaningDead / offspringBorn) * 100, 1)
        : null;

  const explicitMortalityAlert = toOptionalBoolean(
    obj.mortalityAlert,
    obj.mortality_alert,
    obj.alerta_mortalidad,
    obj.alertaMortalidad
  );
  const mortalityAlert =
    (mortalityPct !== null && mortalityPct > MORTALITY_ALERT_THRESHOLD_PCT) ||
    explicitMortalityAlert === true;

  const explicitAchievedBirthsPct = toFiniteNumber(
    obj.achievedBirthsPct,
    obj.achieved_births_pct,
    obj.successfulBirthsPct,
    obj.birthSuccessPct,
    obj.pct_nacimientos_logrados,
    obj.pctNacimientosLogrados,
    obj.liveBirthPct,
    obj.pct_nacidos_vivos
  );
  const achievedBirthsPct =
    explicitAchievedBirthsPct !== null
      ? roundTo(explicitAchievedBirthsPct, 1)
      : offspringAliveAtBirth !== null &&
          offspringBorn !== null &&
          offspringBorn > 0
        ? roundTo((offspringAliveAtBirth / offspringBorn) * 100, 1)
        : (birthsPerPregnantPct ?? birthsPerExposedPct);

  const weanedAliveCount = firstValidInt(
    obj.weanedAlive,
    obj.weaned_alive,
    obj.weanedCount,
    obj.weaned_count,
    obj.crias_destetadas,
    obj.criasDestetadas,
    obj.destetadas
  );
  const explicitWeaningSurvivalPct = toFiniteNumber(
    obj.weaningSurvivalPct,
    obj.weaning_survival_pct,
    obj.aliveAtWeaningPct,
    obj.alive_at_weaning_pct,
    obj.lambSurvivalPct,
    obj.pct_crias_vivas_destete,
    obj.pctCriasVivasDestete,
    obj.pct_vivas_destete
  );
  const weaningSurvivalPct =
    explicitWeaningSurvivalPct !== null
      ? roundTo(explicitWeaningSurvivalPct, 1)
      : weanedAliveCount !== null && offspringBorn !== null && offspringBorn > 0
        ? roundTo((weanedAliveCount / offspringBorn) * 100, 1)
        : mortalityPct !== null
          ? roundTo(Math.max(0, 100 - mortalityPct), 1)
          : offspringBorn !== null &&
              offspringBorn > 0 &&
              offspringDead !== null
            ? roundTo(
                Math.max(0, ((offspringBorn - offspringDead) / offspringBorn) * 100),
                1
              )
            : null;

  const explicitAvgWeaningWeightKg = toFiniteNumber(
    obj.averageWeaningWeightKg,
    obj.average_weaning_weight_kg,
    obj.avgWeaningWeightKg,
    obj.avg_weaning_weight_kg,
    obj.weaningAvgWeightKg,
    obj.weaningWeightKg,
    obj.peso_promedio_destete,
    obj.pesoPromedioDestete,
    obj.pesoPromedioDesteteKg,
    obj.peso_destete_promedio
  );

  return {
    seasonKey: rawSeason,
    seasonLabel: formatSeasonLabel(rawSeason, index),
    exposedFemales,
    diagnosed,
    pregnant,
    pregnancyPct,
    births,
    birthsPerPregnantPct,
    birthsPerExposedPct,
    offspringBorn,
    prolificity,
    offspringDead,
    birthDead,
    preWeaningDead,
    offspringAliveAtBirth,
    mortalityPct,
    birthMortalityPct,
    preWeaningMortalityPct,
    mortalityAlert,
    achievedBirthsPct,
    weanedAliveCount,
    weaningSurvivalPct,
    averageWeaningWeightKg:
      explicitAvgWeaningWeightKg !== null
        ? roundTo(explicitAvgWeaningWeightKg, 2)
        : null,
  };
}

export function normalizeReproductiveOverview(
  payload: unknown,
  ranchWeaningTargetDays?: number | null
): ReproductiveOverview {
  const root = unwrapData(payload);
  const rootObj = asRecord(root);

  let rawSeasons: unknown[] = [];
  if (Array.isArray(root)) {
    rawSeasons = root;
  } else if (rootObj) {
    const candidate =
      rootObj.seasons ??
      rootObj.reproductionSeasons ??
      rootObj.reproductiveSeasons ??
      rootObj.temporadas ??
      rootObj.items;
    if (Array.isArray(candidate)) {
      rawSeasons = candidate;
    }
  }

  const seasons = rawSeasons
    .map((item, idx) => normalizeSeasonIndicator(item, idx))
    .filter((item): item is SeasonReproductionMetric => item !== null)
    .sort((a, b) => a.seasonKey.localeCompare(b.seasonKey));

  // Use diagnosed coverage when all pregnancy-reporting seasons have diagnosed > 0;
  // an undiagnosed new season (diagnosed === 0 && pregnant === 0) does not invalidate diagnosed coverage.
  const hasDiagnosedCoverage = seasons.some(
    (s) => s.pregnant !== null && s.diagnosed !== null && s.diagnosed > 0
  );
  const hasIncompleteDiagnosed = seasons.some(
    (s) =>
      s.pregnant !== null &&
      (s.diagnosed === null || (s.diagnosed === 0 && s.pregnant > 0))
  );
  const hasCompleteExposed =
    seasons.some(
      (s) =>
        s.pregnant !== null && s.exposedFemales !== null && s.exposedFemales > 0
    ) &&
    !seasons.some(
      (s) =>
        s.pregnant !== null &&
        (s.exposedFemales === null || s.exposedFemales === 0)
    );

  const pregnancyAgg =
    hasDiagnosedCoverage && (!hasIncompleteDiagnosed || !hasCompleteExposed)
      ? aggregateMatchedRatio(
          seasons,
          (s) => s.pregnant,
          (s) => s.diagnosed,
          (s) => s.pregnancyPct,
          'diagn.',
          100,
          1
        )
      : aggregateMatchedRatio(
          seasons,
          (s) => s.pregnant,
          (s) => s.exposedFemales,
          (s) => s.pregnancyPct,
          'expuestas',
          100,
          1
        );

  const birthsPerPregnantAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.births,
    (s) => s.pregnant,
    (s) => s.birthsPerPregnantPct,
    'preñadas',
    100,
    1
  );

  const birthsPerExposedAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.births,
    (s) => s.exposedFemales,
    (s) => s.birthsPerExposedPct,
    'expuestas',
    100,
    1
  );

  const prolificityAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.offspringBorn,
    (s) => s.births,
    (s) => s.prolificity,
    'partos',
    1,
    2
  );

  const extractedStages = extractStageWeights(rootObj);
  const mortalityWeaning = buildMortalityWeaningSummary(
    rootObj,
    seasons,
    birthsPerPregnantAgg,
    birthsPerExposedAgg,
    extractedStages
  );
  const growth = buildGrowthOverviewSummary(rootObj, extractedStages);
  const pendingWeanings = buildPendingWeaningsSummary(
    rootObj,
    ranchWeaningTargetDays
  );

  const rawHerd = rootObj ? asRecord(rootObj.herd ?? rootObj.resumenRancho) : null;
  const herd: HerdSummaryMetric | null = rawHerd
    ? {
        activeAnimals: firstValidInt(
          rawHerd.activeAnimals,
          rawHerd.animalesActivos,
          rawHerd.animales_activos
        ),
        females: firstValidInt(rawHerd.females, rawHerd.hembras),
        pregnant: firstValidInt(rawHerd.pregnant, rawHerd.cargadas),
        lambs: firstValidInt(rawHerd.lambs, rawHerd.corderos),
        males: firstValidInt(rawHerd.males, rawHerd.machos),
        studRams: firstValidInt(rawHerd.studRams, rawHerd.sementales),
      }
    : null;

  return {
    herd,
    seasons,
    overallPregnancyPct: pregnancyAgg.value,
    pregnancyRatio: pregnancyAgg.ratio,
    overallBirthsPerPregnantPct: birthsPerPregnantAgg.value,
    birthsPerPregnantRatio: birthsPerPregnantAgg.ratio,
    overallBirthsPerExposedPct: birthsPerExposedAgg.value,
    birthsPerExposedRatio: birthsPerExposedAgg.ratio,
    overallProlificity: prolificityAgg.value,
    prolificityRatio: prolificityAgg.ratio,
    mortalityWeaning,
    growth,
    pendingWeanings,
    unproductive: normalizeUnproductiveFemalesOverview(payload),
  };
}
