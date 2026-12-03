export {
  DEFAULT_SALE_WEIGHT_TARGET_KG,
  DEFAULT_WEANING_TARGET_DAYS,
  MORTALITY_ALERT_THRESHOLD_PCT,
  SLOW_GROWTH_GDP_THRESHOLD_G,
  type ExtractedStageWeights,
  type GrowthAnimalSeries,
  type GrowthDestinationSuggestion,
  type GrowthOverviewSummary,
  type GrowthRankEntryRecord,
  type HerdSummaryMetric,
  type MortalityWeaningSummary,
  type PendingWeaningRecord,
  type PendingWeaningsSummary,
  type RatioAggregate,
  type ReproductiveOverview,
  type SeasonReproductionMetric,
  type StageWeightAverage,
  type StageWeightPointRecord,
  type SuggestedDestination,
  type UnproductiveFemaleAlert,
  type UnproductiveFemalesSummary,
  type WeaningWeightSummary,
} from './types';

export { buildGrowthOverviewSummary, extractStageWeights } from './growth';
export {
  aggregateMatchedRatio,
  buildMortalityWeaningSummary,
} from './mortalityWeaning';
export {
  buildPendingWeaningsSummary,
  resolvePendingWeaningsSummary,
} from './pendingWeanings';
export {
  formatSeasonLabel,
  normalizeReproductiveOverview,
  normalizeSeasonIndicator,
} from './reproductive';
export {
  normalizeSuggestedDestination,
  normalizeUnproductiveFemale,
  normalizeUnproductiveFemalesOverview,
} from './unproductiveFemales';
