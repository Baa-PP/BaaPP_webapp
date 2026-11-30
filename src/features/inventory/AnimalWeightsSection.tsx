import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { labelOf } from '../../utils/domainLabels';
import { formatDateEs } from '../../utils/formatters';
import { GdpWeightsChart, type GdpChartPoint } from './GdpWeightsChart';
import {
  buildFallbackWeightHistory,
  fetchAnimalWeights,
  MILESTONES,
  normalizeBe009WeightHistory,
  type AnimalDetail,
  type NormalizedWeightHistory,
} from './inventoryApi';

interface AnimalWeightsSectionProps {
  animal: AnimalDetail;
  activeRanchId: string | null;
}

export function AnimalWeightsSection({
  animal,
  activeRanchId,
}: AnimalWeightsSectionProps) {
  const isMale = animal.sex === 'MALE';
  const accentColor =
    animal.sex === 'FEMALE'
      ? '#BE185D'
      : animal.sex === 'MALE'
        ? '#1D4ED8'
        : '#1B4332';

  const weightsQuery = useQuery({
    queryKey: ['animal-weights', activeRanchId, animal.id] as const,
    queryFn: ({ queryKey, signal }) =>
      fetchAnimalWeights(queryKey[2], queryKey[1] ?? undefined, signal),
    enabled: Boolean(animal.id && activeRanchId),
  });

  const history: NormalizedWeightHistory = useMemo(
    () =>
      weightsQuery.data
        ? normalizeBe009WeightHistory(
            weightsQuery.data,
            animal.weights,
            animal.birthDate
          )
        : buildFallbackWeightHistory(animal.weights, animal.birthDate),
    [weightsQuery.data, animal.weights, animal.birthDate]
  );

  const rows = history.rows;

  // Latest recorded scrotal circumference (ONLY used when animal.sex === 'MALE')
  const latestScrotalRow = useMemo(
    () =>
      isMale
        ? [...rows].reverse().find((r) => r.scrotalCircumferenceCm !== null)
        : undefined,
    [isMale, rows]
  );

  const chartPoints: GdpChartPoint[] = useMemo(
    () =>
      rows.map((r) => ({
        label: labelOf(r.milestone),
        dateLabel: formatDateEs(r.date),
        weightKg: r.weightKg,
        dailyGainGrams: r.dailyGainGrams,
        dailyGainKg: r.dailyGainKg,
        gainKg: r.gainKg,
        daysSincePrevious: r.daysSincePrevious,
      })),
    [rows]
  );

  const hasGdp = rows.some((r) => r.dailyGainGrams !== null);

  return (
    <>
      <section className="cert-section" aria-labelledby="weights-milestones-heading">
        <div className="section-title">
          <div>
            <h2 id="weights-milestones-heading">Historial de pesajes</h2>
            <small>
              Control de crecimiento por hito (Nacimiento, Destete, 120d, 150d y Evaluación)
            </small>
          </div>
          <small>
            {weightsQuery.isFetching ? 'Actualizando pesajes…' : 'PESO · KG'}
          </small>
        </div>

        {weightsQuery.isError && (
          <div className="weights-sync-error" role="alert">
            <span>
              No se pudo consultar el cálculo detallado de GDP desde el servidor
              {weightsQuery.error instanceof Error
                ? `: ${weightsQuery.error.message}`
                : '.'}
              {animal.weights.length > 0
                ? ' Se muestran los pesajes incluidos en la ficha.'
                : ''}
            </span>
            <button
              type="button"
              className="link-button"
              disabled={weightsQuery.isFetching}
              onClick={() => {
                void weightsQuery.refetch();
              }}
            >
              Reintentar
            </button>
          </div>
        )}

        <div className="weight-kpis">
          <div className="weight-kpi">
            <small>Último peso registrado</small>
            <b>
              {history.latestWeightKg !== null
                ? `${history.latestWeightKg.toFixed(2)} kg`
                : 'Sin registro'}
            </b>
          </div>
          <div className="weight-kpi">
            <small>GDP acumulada (global)</small>
            <b>
              {history.overallDailyGainGrams !== null
                ? `${history.overallDailyGainGrams} g/día`
                : '—'}
            </b>
            {history.overallDailyGainKg !== null && (
              <span>{history.overallDailyGainKg.toFixed(3)} kg/día</span>
            )}
          </div>
          {isMale && (
            <div className="weight-kpi weight-kpi-scrotal">
              <small>
                <span aria-hidden="true">♂</span> Circunferencia escrotal
              </small>
              <b>
                {latestScrotalRow?.scrotalCircumferenceCm != null
                  ? `${latestScrotalRow.scrotalCircumferenceCm.toFixed(1)} cm`
                  : 'Sin registro'}
              </b>
              {latestScrotalRow?.date && (
                <span>
                  {labelOf(latestScrotalRow.milestone)} ·{' '}
                  {formatDateEs(latestScrotalRow.date)}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="weights">
          {MILESTONES.map((code) => {
            const match = [...rows].reverse().find((r) => r.milestone === code);
            return (
              <div key={code}>
                <small>{labelOf(code)}</small>
                <b>{match ? `${match.weightKg.toFixed(1)} kg` : '—'}</b>
                <small>
                  {match
                    ? `${formatDateEs(match.date)}${match.ageDays !== null ? ` · ${match.ageDays} d` : ''}`
                    : 'Sin registro'}
                </small>
              </div>
            );
          })}
        </div>
      </section>

      <section className="cert-section" aria-labelledby="gdp-section-heading">
        <div className="section-title">
          <div>
            <h2 id="gdp-section-heading">Ganancia diaria de peso (GDP)</h2>
            <small>
              Evolución de peso (kg) y ganancia diaria por intervalo (g/día)
            </small>
          </div>
          <small>
            {rows.length} {rows.length === 1 ? 'pesaje' : 'pesajes'}
          </small>
        </div>

        {rows.length === 0 ? (
          <p className="muted">
            Aún no hay pesajes registrados para este ejemplar.
          </p>
        ) : (
          <>
            <GdpWeightsChart points={chartPoints} accentColor={accentColor} />
            {!hasGdp && (
              <p className="muted gdp-hint">
                Se requieren al menos dos pesajes en fechas distintas para calcular la GDP entre intervalos.
              </p>
            )}

            <div className="weights-table-wrap">
              <table className="weights-table" aria-label="Historial de pesajes y ganancia diaria de peso">
                <thead>
                  <tr>
                    <th scope="col">Hito</th>
                    <th scope="col">Fecha</th>
                    <th scope="col">Edad</th>
                    <th scope="col">Peso</th>
                    <th scope="col">Ganancia / Intervalo</th>
                    <th scope="col">GDP</th>
                    {isMale && <th scope="col">Circ. escrotal</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{labelOf(row.milestone)}</strong>
                      </td>
                      <td>{formatDateEs(row.date)}</td>
                      <td>{row.ageDays !== null ? `${row.ageDays} días` : '—'}</td>
                      <td>
                        <b>{row.weightKg.toFixed(2)} kg</b>
                      </td>
                      <td>
                        {row.gainKg !== null && row.daysSincePrevious !== null
                          ? `${row.gainKg >= 0 ? '+' : ''}${row.gainKg.toFixed(2)} kg / ${row.daysSincePrevious} d`
                          : 'Referencia inicial'}
                      </td>
                      <td>
                        {row.dailyGainGrams !== null ? (
                          <span className="gdp-cell">
                            <b>{row.dailyGainGrams} g/día</b>
                            {row.dailyGainKg !== null && (
                              <small>{row.dailyGainKg.toFixed(3)} kg/día</small>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      {isMale && (
                        <td>
                          {row.scrotalCircumferenceCm !== null
                            ? `${row.scrotalCircumferenceCm.toFixed(1)} cm`
                            : '—'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
