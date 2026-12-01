import {
  asRecord,
  firstValidInt,
  roundTo,
  toFiniteNumber,
  toOptionalBoolean,
} from '../../utils/normalize';
import { averageNonNull, extractStageWeights } from './growth';
import {
  MORTALITY_ALERT_THRESHOLD_PCT,
  type ExtractedStageWeights,
  type MortalityWeaningSummary,
  type RatioAggregate,
  type SeasonReproductionMetric,
  type WeaningWeightSummary,
} from './types';

export function aggregateMatchedRatio(
  seasons: SeasonReproductionMetric[],
  getNumerator: (s: SeasonReproductionMetric) => number | null,
  getDenominator: (s: SeasonReproductionMetric) => number | null,
  getFallbackRate: (s: SeasonReproductionMetric) => number | null,
  denominatorLabel: string,
  scale: number,
  decimals: number
): { value: number | null; ratio: RatioAggregate | null } {
  const matched = seasons.filter((s) => {
    const num = getNumerator(s);
    const den = getDenominator(s);
    return num !== null && den !== null && den > 0;
  });
  if (matched.length > 0) {
    const numerator = matched.reduce(
      (acc, s) => acc + (getNumerator(s) ?? 0),
      0
    );
    const denominator = matched.reduce(
      (acc, s) => acc + (getDenominator(s) ?? 0),
      0
    );
    return {
      value: roundTo((numerator / denominator) * scale, decimals),
      ratio: { numerator, denominator, denominatorLabel },
    };
  }
  return {
    value: averageNonNull(seasons.map(getFallbackRate), decimals),
    ratio: null,
  };
}

function summarizeStageWeights(
  rootObj: Record<string, unknown> | null,
  seasons: SeasonReproductionMetric[],
  extracted: ExtractedStageWeights
): WeaningWeightSummary {
  const { stageAverages } = extracted;

  const nestedWeaning =
    (rootObj && asRecord(rootObj.weaningSummary)) ??
    (rootObj && asRecord(rootObj.mortalityWeaning)) ??
    null;

  const explicitRootWeaningWeight = rootObj
    ? toFiniteNumber(
        rootObj.averageWeaningWeightKg,
        rootObj.average_weaning_weight_kg,
        rootObj.avgWeaningWeightKg,
        rootObj.avg_weaning_weight_kg,
        rootObj.weaningAvgWeightKg,
        rootObj.weaningWeightKg,
        rootObj.pesoPromedioDestete,
        rootObj.peso_promedio_destete,
        rootObj.pesoPromedioDesteteKg,
        rootObj.peso_destete_promedio,
        nestedWeaning?.averageWeaningWeightKg,
        nestedWeaning?.averageWeightKg,
        nestedWeaning?.pesoPromedioDestete
      )
    : null;

  const weaningStage = stageAverages.find((s) => s.stageKey === 'WEANING');
  const seasonAvgWeight = averageNonNull(
    seasons.map((s) => s.averageWeaningWeightKg),
    2
  );

  const averageWeaningWeightKg =
    explicitRootWeaningWeight !== null
      ? roundTo(explicitRootWeaningWeight, 2)
      : weaningStage
        ? weaningStage.averageWeightKg
        : seasonAvgWeight;

  const explicitSampleCount = rootObj
    ? firstValidInt(
        rootObj.weaningSampleCount,
        rootObj.weaning_sample_count,
        nestedWeaning?.sampleCount,
        nestedWeaning?.weaningSampleCount
      )
    : null;

  return {
    averageWeaningWeightKg,
    sampleCount: explicitSampleCount ?? weaningStage?.sampleCount ?? null,
    femalesAvgKg: weaningStage?.femalesAvgKg ?? null,
    femalesCount: weaningStage?.femalesCount ?? 0,
    malesAvgKg: weaningStage?.malesAvgKg ?? null,
    malesCount: weaningStage?.malesCount ?? 0,
    stageAverages,
  };
}

export function buildMortalityWeaningSummary(
  rootObj: Record<string, unknown> | null,
  seasons: SeasonReproductionMetric[],
  birthsPerPregnantAgg: { value: number | null; ratio: RatioAggregate | null },
  birthsPerExposedAgg: { value: number | null; ratio: RatioAggregate | null },
  extractedStages: ExtractedStageWeights = extractStageWeights(rootObj)
): MortalityWeaningSummary {
  const nestedSummary = (rootObj && asRecord(rootObj.mortalityWeaning)) ?? null;

  const explicitAchievedBirths = rootObj
    ? toFiniteNumber(
        rootObj.achievedBirthsPct,
        rootObj.achieved_births_pct,
        rootObj.pctNacimientosLogrados,
        rootObj.pct_nacimientos_logrados,
        nestedSummary?.achievedBirthsPct,
        nestedSummary?.overallAchievedBirthsPct
      )
    : null;

  const liveOffspringAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.offspringAliveAtBirth,
    (s) => s.offspringBorn,
    () => null,
    'crías nac.',
    100,
    1
  );

  let overallAchievedBirthsPct: number | null = null;
  let achievedBirthsRatio: RatioAggregate | null = null;
  let achievedBirthsSource: MortalityWeaningSummary['achievedBirthsSource'] =
    null;

  if (explicitAchievedBirths !== null) {
    overallAchievedBirthsPct = roundTo(explicitAchievedBirths, 1);
    achievedBirthsSource = 'explicit';
  } else if (liveOffspringAgg.ratio) {
    overallAchievedBirthsPct = liveOffspringAgg.value;
    achievedBirthsRatio = liveOffspringAgg.ratio;
    achievedBirthsSource = 'live_offspring';
  } else if (birthsPerPregnantAgg.value !== null) {
    overallAchievedBirthsPct = birthsPerPregnantAgg.value;
    achievedBirthsRatio = birthsPerPregnantAgg.ratio;
    achievedBirthsSource = 'births_per_pregnant';
  } else if (birthsPerExposedAgg.value !== null) {
    overallAchievedBirthsPct = birthsPerExposedAgg.value;
    achievedBirthsRatio = birthsPerExposedAgg.ratio;
    achievedBirthsSource = 'births_per_exposed';
  } else {
    const fallbackAchieved = averageNonNull(
      seasons.map((s) => s.achievedBirthsPct),
      1
    );
    if (fallbackAchieved !== null) {
      overallAchievedBirthsPct = fallbackAchieved;
      achievedBirthsSource = 'explicit';
    }
  }

  const explicitOverallMortality = rootObj
    ? toFiniteNumber(
        rootObj.overallMortalityPct,
        rootObj.overall_mortality_pct,
        rootObj.mortalityPct,
        rootObj.pct_mortalidad,
        nestedSummary?.overallMortalityPct,
        nestedSummary?.mortalityPct
      )
    : null;

  const mortalityAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.offspringDead,
    (s) => s.offspringBorn,
    (s) => s.mortalityPct,
    'crías',
    100,
    1
  );

  const overallMortalityPct =
    explicitOverallMortality !== null
      ? roundTo(explicitOverallMortality, 1)
      : mortalityAgg.value;
  const mortalityRatio =
    explicitOverallMortality !== null ? null : mortalityAgg.ratio;

  const birthMortalityAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.birthDead,
    (s) => s.offspringBorn,
    (s) => s.birthMortalityPct,
    'crías',
    100,
    1
  );
  const explicitBirthMortality = rootObj
    ? toFiniteNumber(
        rootObj.birthMortalityPct,
        rootObj.birth_mortality_pct,
        rootObj.pct_mortalidad_nacimiento,
        nestedSummary?.birthMortalityPct
      )
    : null;
  const overallBirthMortalityPct =
    explicitBirthMortality !== null
      ? roundTo(explicitBirthMortality, 1)
      : birthMortalityAgg.value;

  const preWeaningMortalityAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.preWeaningDead,
    (s) => s.offspringBorn,
    (s) => s.preWeaningMortalityPct,
    'crías',
    100,
    1
  );
  const explicitPreWeaningMortality = rootObj
    ? toFiniteNumber(
        rootObj.preWeaningMortalityPct,
        rootObj.pre_weaning_mortality_pct,
        rootObj.pct_mortalidad_predestete,
        nestedSummary?.preWeaningMortalityPct
      )
    : null;
  const overallPreWeaningMortalityPct =
    explicitPreWeaningMortality !== null
      ? roundTo(explicitPreWeaningMortality, 1)
      : preWeaningMortalityAgg.value;

  const alertSeasons = seasons.filter((s) => s.mortalityAlert);
  const explicitMortalityAlert = rootObj
    ? toOptionalBoolean(
        rootObj.mortalityAlert,
        rootObj.mortality_alert,
        nestedSummary?.mortalityAlert
      )
    : null;
  const mortalityAlert =
    alertSeasons.length > 0 ||
    (overallMortalityPct !== null &&
      overallMortalityPct > MORTALITY_ALERT_THRESHOLD_PCT) ||
    explicitMortalityAlert === true;

  const explicitWeaningSurvival = rootObj
    ? toFiniteNumber(
        rootObj.weaningSurvivalPct,
        rootObj.weaning_survival_pct,
        rootObj.aliveAtWeaningPct,
        rootObj.pct_crias_vivas_destete,
        nestedSummary?.weaningSurvivalPct,
        nestedSummary?.aliveAtWeaningPct
      )
    : null;

  const weanedAliveAgg = aggregateMatchedRatio(
    seasons,
    (s) => s.weanedAliveCount,
    (s) => s.offspringBorn,
    () => null,
    'crías nac.',
    100,
    1
  );

  let overallWeaningSurvivalPct: number | null = null;
  let weaningSurvivalRatio: RatioAggregate | null = null;
  let weaningSurvivalIsDerived = false;

  if (explicitWeaningSurvival !== null) {
    overallWeaningSurvivalPct = roundTo(explicitWeaningSurvival, 1);
  } else if (weanedAliveAgg.ratio) {
    overallWeaningSurvivalPct = weanedAliveAgg.value;
    weaningSurvivalRatio = weanedAliveAgg.ratio;
  } else if (overallMortalityPct !== null) {
    overallWeaningSurvivalPct = roundTo(Math.max(0, 100 - overallMortalityPct), 1);
    weaningSurvivalIsDerived = true;
    if (mortalityRatio) {
      weaningSurvivalRatio = {
        numerator: Math.max(
          0,
          mortalityRatio.denominator - mortalityRatio.numerator
        ),
        denominator: mortalityRatio.denominator,
        denominatorLabel: mortalityRatio.denominatorLabel,
      };
    }
  } else {
    const avgSeasonSurvival = averageNonNull(
      seasons.map((s) => s.weaningSurvivalPct),
      1
    );
    if (avgSeasonSurvival !== null) {
      overallWeaningSurvivalPct = avgSeasonSurvival;
    }
  }

  const weaningWeight = summarizeStageWeights(rootObj, seasons, extractedStages);

  const hasData =
    overallAchievedBirthsPct !== null ||
    overallMortalityPct !== null ||
    overallWeaningSurvivalPct !== null ||
    weaningWeight.averageWeaningWeightKg !== null ||
    weaningWeight.stageAverages.length > 0 ||
    seasons.some(
      (s) =>
        s.mortalityPct !== null ||
        s.achievedBirthsPct !== null ||
        s.weaningSurvivalPct !== null ||
        s.averageWeaningWeightKg !== null
    );

  return {
    overallAchievedBirthsPct,
    achievedBirthsRatio,
    achievedBirthsSource,
    overallMortalityPct,
    mortalityRatio,
    overallBirthMortalityPct,
    overallPreWeaningMortalityPct,
    mortalityAlert,
    alertSeasons,
    overallWeaningSurvivalPct,
    weaningSurvivalRatio,
    weaningSurvivalIsDerived,
    weaningWeight,
    hasData,
  };
}
