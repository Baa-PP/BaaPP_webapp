export const LABELS: Record<string, string> = {
  FEMALE: 'Hembra',
  MALE: 'Macho',
  UNKNOWN: 'Sexo sin especificar',
  LAMB_LACTATING: 'Cordero lactante',
  LAMB_FATTENING: 'Cordero en engorda',
  EWE_REPLACEMENT: 'Reemplazo',
  ADULT: 'Adulto',
  EMPTY: 'Vacía',
  PREGNANT: 'Gestante',
  LACTATING: 'Lactante',
  STUD_RAM: 'Semental',
  ACTIVE: 'Activo',
  SOLD: 'Vendido',
  DECEASED: 'Fallecido',
  BIRTH: 'Nacimiento',
  WEANING: 'Destete',
  DAY_120: '120 días',
  DAY_150: '150 días',
  EVALUATION: 'Evaluación',
  MN: 'Monta natural',
  IA: 'Inseminación artificial',
  TE: 'Transferencia de embriones',
  SIMPLE: 'Parto simple',
  TWIN: 'Parto gemelar',
  DOBLE: 'Parto doble',
  TRIPLET: 'Parto triple',
  TRIPLE: 'Parto triple',
  QUADRUPLET: 'Parto cuádruple',
  QUINTUPLET: 'Parto quíntuple',
  PURCHASE: 'Compra',
  REENTRY: 'Reingreso',
  TRANSFER: 'Traslado',
  OTHER: 'Otro',
};

export function labelOf(value?: string | null): string {
  if (!value) return '—';
  const trimmed = value.trim();
  if (!trimmed) return '—';
  return (
    LABELS[trimmed] ??
    LABELS[trimmed.toUpperCase()] ??
    trimmed.replace(/_/g, ' ').toLowerCase()
  );
}

export type NormalizedSex = 'FEMALE' | 'MALE' | 'UNKNOWN';

export function normalizeSex(
  raw: unknown,
  fallbackPath?: string
): NormalizedSex {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (s === 'FEMALE' || s === 'HEMBRA' || s === 'F' || s === 'H') {
    return 'FEMALE';
  }
  if (s === 'MALE' || s === 'MACHO' || s === 'M') {
    return 'MALE';
  }
  if (fallbackPath) {
    const last = fallbackPath[fallbackPath.length - 1];
    if (last === 'M') return 'FEMALE';
    if (last === 'P') return 'MALE';
  }
  return 'UNKNOWN';
}

export function formatSexLabel(
  sex: NormalizedSex | string | null | undefined,
  fallback = '—'
): string {
  const normalized = normalizeSex(sex);
  if (normalized === 'FEMALE') return 'Hembra';
  if (normalized === 'MALE') return 'Macho';
  return fallback;
}

export interface DestinationMeta {
  code: string;
  label: string;
  badgeClass: string;
}

export function getDestinationMeta(
  suggestion: string | null | undefined,
  context: 'unproductive' | 'growth' = 'unproductive'
): DestinationMeta {
  if (suggestion === 'CULL') {
    return {
      code: 'CULL',
      label: 'Desecho a rastro',
      badgeClass: 'analytics-dest-badge dest-cull',
    };
  }
  if (suggestion === 'SELL') {
    return {
      code: 'SELL',
      label: 'Venta recomendada',
      badgeClass: 'analytics-dest-badge dest-sell',
    };
  }
  if (suggestion === 'FATTENING') {
    return {
      code: 'FATTENING',
      label: 'Engorda a meta',
      badgeClass: 'analytics-dest-badge dest-review',
    };
  }
  if (suggestion === 'BREEDING') {
    return {
      code: 'BREEDING',
      label: context === 'growth' ? 'Reemplazo / cría' : 'Continuar en cría',
      badgeClass: 'analytics-dest-badge dest-breeding',
    };
  }
  return context === 'growth'
    ? {
        code: 'SEGUIMIENTO',
        label: 'Sin clasificar',
        badgeClass: 'analytics-dest-badge dest-review',
      }
    : {
        code: 'REVISIÓN',
        label: 'Evaluar vientre',
        badgeClass: 'analytics-dest-badge dest-review',
      };
}
