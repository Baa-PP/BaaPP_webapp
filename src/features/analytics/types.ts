export const MORTALITY_ALERT_THRESHOLD_PCT = 3;
export const SLOW_GROWTH_GDP_THRESHOLD_G = 130;
export const DEFAULT_SALE_WEIGHT_TARGET_KG = 35;
export const DEFAULT_WEANING_TARGET_DAYS = 75;

export interface SeasonReproductionMetric {
  seasonKey: string;
  seasonLabel: string;
  exposedFemales: number | null;
  diagnosed: number | null;
  pregnant: number | null;
  pregnancyPct: number | null;
  births: number | null;
  birthsPerPregnantPct: number | null;
  birthsPerExposedPct: number | null;
  offspringBorn: number | null;
  prolificity: number | null;
  offspringDead: number | null;
  birthDead: number | null;
  preWeaningDead: number | null;
  offspringAliveAtBirth: number | null;
  mortalityPct: number | null;
  birthMortalityPct: number | null;
  preWeaningMortalityPct: number | null;
  mortalityAlert: boolean;
  achievedBirthsPct: number | null;
  weanedAliveCount: number | null;
  weaningSurvivalPct: number | null;
  averageWeaningWeightKg: number | null;
}

export interface StageWeightAverage {
  stageKey: 'BIRTH' | 'WEANING' | 'DAY_120' | 'DAY_150' | 'EVALUATION';
  stageLabel: string;
  averageWeightKg: number;
  sampleCount: number;
  femalesAvgKg: number | null;
  femalesCount: number;
  malesAvgKg: number | null;
  malesCount: number;
}

export interface StageWeightPointRecord {
  key: string;
  animalId: string | null;
  folioInterno: string | null;
  sex: 'FEMALE' | 'MALE' | null;
  stageKey: StageWeightAverage['stageKey'];
  stageLabel: string;
  date: string | null;
  weightKg: number;
  ranchAverageKg: number | null;
  differenceKg: number | null;
  scrotalCircumferenceCm: number | null;
}

export interface ExtractedStageWeights {
  stageAverages: StageWeightAverage[];
  stagePoints: StageWeightPointRecord[];
  animalSeries: GrowthAnimalSeries[];
}

export type GrowthDestinationSuggestion = 'SELL' | 'BREEDING' | 'FATTENING';

export interface GrowthRankEntryRecord {
  key: string;
  animalId: string | null;
  folioInterno: string;
  sex: 'FEMALE' | 'MALE' | null;
  ageDays: number | null;
  dailyGainGrams: number | null;
  ranchAvgDailyGainGrams: number | null;
  diffVsRanchAvgGrams: number | null;
  estimatedWeightTodayKg: number | null;
  ranchPercentile: number | null;
  slowGrowth: boolean;
  estimatedSaleDate: string | null;
  reachedSaleTarget: boolean;
  suggestion: GrowthDestinationSuggestion | null;
}

export interface GrowthAnimalSeries {
  animalKey: string;
  animalId: string | null;
  folioInterno: string;
  sex: 'FEMALE' | 'MALE' | null;
  weightsByStage: Partial<
    Record<StageWeightAverage['stageKey'], StageWeightPointRecord>
  >;
}

export interface GrowthOverviewSummary {
  stageAverages: StageWeightAverage[];
  stagePoints: StageWeightPointRecord[];
  animalSeries: GrowthAnimalSeries[];
  ranking: GrowthRankEntryRecord[];
  ranchAverageDailyGainGrams: number | null;
  saleWeightTargetKg: number;
  slowGrowthCount: number;
  reachedTargetCount: number;
  projectedSaleCount: number;
  hasData: boolean;
}

export interface WeaningWeightSummary {
  averageWeaningWeightKg: number | null;
  sampleCount: number | null;
  femalesAvgKg: number | null;
  femalesCount: number;
  malesAvgKg: number | null;
  malesCount: number;
  stageAverages: StageWeightAverage[];
}

export interface RatioAggregate {
  numerator: number;
  denominator: number;
  denominatorLabel: string;
}

export interface MortalityWeaningSummary {
  overallAchievedBirthsPct: number | null;
  achievedBirthsRatio: RatioAggregate | null;
  achievedBirthsSource:
    | 'explicit'
    | 'live_offspring'
    | 'births_per_pregnant'
    | 'births_per_exposed'
    | null;
  overallMortalityPct: number | null;
  mortalityRatio: RatioAggregate | null;
  overallBirthMortalityPct: number | null;
  overallPreWeaningMortalityPct: number | null;
  mortalityAlert: boolean;
  alertSeasons: SeasonReproductionMetric[];
  overallWeaningSurvivalPct: number | null;
  weaningSurvivalRatio: RatioAggregate | null;
  weaningSurvivalIsDerived: boolean;
  weaningWeight: WeaningWeightSummary;
  hasData: boolean;
}

export type SuggestedDestination = 'CULL' | 'SELL' | 'BREEDING';

export interface UnproductiveFemaleAlert {
  key: string;
  animalId: string | null;
  folioInterno: string;
  ageDays: number | null;
  breedings: number | null;
  diagnosed: number | null;
  pregnantCount: number | null;
  pregnancyPct: number | null;
  births: number | null;
  offspringBorn: number | null;
  offspringDead: number | null;
  mortalityPct: number | null;
  lastBirthDate: string | null;
  daysSinceLastBirth: number | null;
  pregnant: boolean | null;
  unproductive: boolean;
  suggestion: SuggestedDestination | null;
  consecutiveLambDeaths: number | null;
  hasConsecutiveMortality: boolean;
  hasHighMortality: boolean;
  hasProlongedInfertility: boolean;
  alertReason: string | null;
  isAlertCandidate: boolean;
}

export interface UnproductiveFemalesSummary {
  items: UnproductiveFemaleAlert[];
  alertItems: UnproductiveFemaleAlert[];
  cullCount: number;
  sellCount: number;
  breedingCount: number;
  mortalityAlertCount: number;
  consecutiveMortalityCount: number;
  infertilityAlertCount: number;
}

export interface PendingWeaningRecord {
  key: string;
  animalId: string | null;
  folioInterno: string;
  ageDays: number | null;
  weaningTargetDays: number;
  hasExplicitTargetDays: boolean;
  daysToWeaning: number | null;
  overdue: boolean;
  sex: 'FEMALE' | 'MALE' | null;
  birthDate: string | null;
  motherFolio: string | null;
  lastWeightKg: number | null;
}

export interface PendingWeaningsSummary {
  items: PendingWeaningRecord[];
  overdueItems: PendingWeaningRecord[];
  upcomingItems: PendingWeaningRecord[];
  ranchWeaningTargetDays: number;
  hasExplicitRootTarget: boolean;
  overdueCount: number;
  upcomingCount: number;
  dueSoonCount: number;
  hasData: boolean;
}

export interface HerdSummaryMetric {
  activeAnimals: number | null;
  females: number | null;
  pregnant: number | null;
  lambs: number | null;
  males: number | null;
  studRams: number | null;
}

export interface ReproductiveOverview {
  herd: HerdSummaryMetric | null;
  seasons: SeasonReproductionMetric[];
  overallPregnancyPct: number | null;
  pregnancyRatio: RatioAggregate | null;
  overallBirthsPerPregnantPct: number | null;
  birthsPerPregnantRatio: RatioAggregate | null;
  overallBirthsPerExposedPct: number | null;
  birthsPerExposedRatio: RatioAggregate | null;
  overallProlificity: number | null;
  prolificityRatio: RatioAggregate | null;
  mortalityWeaning: MortalityWeaningSummary;
  growth: GrowthOverviewSummary;
  pendingWeanings: PendingWeaningsSummary;
  unproductive: UnproductiveFemalesSummary;
}
