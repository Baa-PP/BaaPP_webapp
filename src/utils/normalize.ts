export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

export function unwrapData(payload: unknown): unknown {
  const record = asRecord(payload);
  if (
    record &&
    'data' in record &&
    record.data !== null &&
    record.data !== undefined
  ) {
    return record.data;
  }
  return payload;
}

export function asNonEmptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return undefined;
}

export function toFiniteNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number') {
      if (Number.isFinite(value)) return value;
      continue;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') continue;
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

export function toOptionalNonNegativeInt(value: unknown): number | null {
  const n = toFiniteNumber(value);
  if (n === null || n < 0) return null;
  return Math.trunc(n);
}

export function firstValidInt(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = toOptionalNonNegativeInt(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function toOptionalBoolean(...values: unknown[]): boolean | null {
  for (const value of values) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (value === 1) return true;
      if (value === 0) return false;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (
        normalized === 'true' ||
        normalized === '1' ||
        normalized === 'si' ||
        normalized === 'sí'
      ) {
        return true;
      }
      if (normalized === 'false' || normalized === '0' || normalized === 'no') {
        return false;
      }
    }
  }
  return null;
}

export function roundTo(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}
