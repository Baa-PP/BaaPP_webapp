import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RanchContextNotice } from '../../components/RanchContextNotice';
import { labelOf } from '../../utils/domainLabels';
import { formatDateEs } from '../../utils/formatters';
import {
  ANIMAL_STATUSES,
  countActiveFilters,
  EMPTY_INVENTORY_FILTERS,
  fetchAnimalsPage,
  LIFE_STAGES,
  PAGE_SIZES,
  REPRODUCTIVE_STATUSES,
  type AnimalPage,
  type AnimalSummary,
  type InventoryFilters,
} from './inventoryApi';

export type { AnimalSummary, AnimalPage, InventoryFilters };

interface InventoryViewProps {
  username: string;
  multiRanch: boolean;
  activeRanchId: string | null;
  ranchName?: string;
  ranchesLoading: boolean;
  ranchesError?: string;
  onRetryRanches?: () => void;
}

export function InventoryView({
  username,
  multiRanch,
  activeRanchId,
  ranchName,
  ranchesLoading,
  ranchesError,
  onRetryRanches,
}: InventoryViewProps) {
  const [draft, setDraft] = useState<InventoryFilters>(EMPTY_INVENTORY_FILTERS);
  const [applied, setApplied] = useState<InventoryFilters>(EMPTY_INVENTORY_FILTERS);
  const [pageState, setPageState] = useState<{ ranchId: string | null; page: number }>({
    ranchId: activeRanchId,
    page: 0,
  });
  const [size, setSize] = useState<number>(20);

  // Synchronously resolve page 0 on ranch change AND reset stored pageState so switching back never resurrects an old page
  useEffect(() => {
    setPageState((prev) =>
      prev.ranchId === activeRanchId
        ? prev
        : { ranchId: activeRanchId, page: 0 }
    );
  }, [activeRanchId]);

  const page = pageState.ranchId === activeRanchId ? pageState.page : 0;
  function setPage(updater: number | ((prev: number) => number)) {
    setPageState((prev) => {
      const current = prev.ranchId === activeRanchId ? prev.page : 0;
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ranchId: activeRanchId, page: next };
    });
  }

  const canQueryAnimals = Boolean(activeRanchId);

  const animalsQuery = useQuery({
    queryKey: ['animals', username, activeRanchId, applied, page, size] as const,
    queryFn: ({ queryKey }) =>
      fetchAnimalsPage(
        queryKey[3],
        queryKey[4],
        queryKey[5],
        queryKey[2] ?? undefined
      ),
    enabled: canQueryAnimals,
  });

  function handleApplyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(0);
    setApplied({ ...draft });
  }

  function handleResetFilters() {
    setDraft(EMPTY_INVENTORY_FILTERS);
    setApplied(EMPTY_INVENTORY_FILTERS);
    setPage(0);
  }

  if (!activeRanchId) {
    return (
      <RanchContextNotice
        eyebrow="Inventario del rebaño"
        multiRanch={multiRanch}
        loading={ranchesLoading}
        error={ranchesError}
        onRetry={onRetryRanches}
      />
    );
  }

  const pageData = animalsQuery.data;
  const animals = pageData?.items ?? [];
  const totalElements = pageData?.totalElements ?? 0;
  const totalPages = pageData?.totalPages ?? 0;
  const currentPage = pageData?.page ?? page;
  const activeFilterCount = countActiveFilters(applied);
  const loading = animalsQuery.isFetching;
  const error =
    animalsQuery.error instanceof Error
      ? animalsQuery.error.message
      : animalsQuery.isError
        ? 'No se pudo cargar el inventario del rebaño.'
        : '';

  const rangeStart = animals.length === 0 ? 0 : currentPage * size + 1;
  const rangeEnd =
    animals.length === 0
      ? 0
      : Math.min(totalElements, currentPage * size + animals.length);

  return (
    <>
      <div className="title-row">
        <div>
          <p className="eyebrow">
            {ranchName ? `${ranchName} · Registro individual` : 'Rebaño · Registro individual'}
          </p>
          <h1>Inventario del rebaño</h1>
          <p className="intro">
            Busca por arete interno, chip SINIIGA o registro UNO y combina filtros del rancho activo.
          </p>
        </div>
        <div className="count-card">
          <b>{totalElements}</b>
          <span>{totalElements === 1 ? 'ejemplar' : 'ejemplares'}</span>
        </div>
      </div>

      <form className="filters" onSubmit={handleApplyFilters}>
        <div className="filter-title">
          <div className="filter-title-left">
            <b>Buscar y filtrar</b>
            {activeFilterCount > 0 && (
              <span className="filter-count-badge">
                {activeFilterCount} {activeFilterCount === 1 ? 'filtro activo' : 'filtros activos'}
              </span>
            )}
          </div>
          <button
            type="button"
            className="link-button"
            onClick={handleResetFilters}
          >
            Limpiar filtros
          </button>
        </div>

        <div className="search-bar-row">
          <label className="search-omnibox">
            <span>Buscar por arete interno, chip SINIIGA (484…) o registro UNO</span>
            <input
              type="search"
              name="q"
              placeholder="Ej. 79, 484000123456789 o 268309MM-RP"
              value={draft.q}
              onChange={(e) => setDraft((prev) => ({ ...prev, q: e.target.value }))}
            />
          </label>
        </div>

        <div className="facets">
          <label>
            Sexo
            <select
              name="sexo"
              value={draft.sexo}
              onChange={(e) => setDraft((prev) => ({ ...prev, sexo: e.target.value }))}
            >
              <option value="">Todos</option>
              <option value="FEMALE">Hembra</option>
              <option value="MALE">Macho</option>
            </select>
          </label>

          <label>
            Etapa de vida
            <select
              name="etapa_vida"
              value={draft.etapa_vida}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, etapa_vida: e.target.value }))
              }
            >
              <option value="">Todas</option>
              {LIFE_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {labelOf(stage)}
                </option>
              ))}
            </select>
          </label>

          <label>
            Estado reproductivo
            <select
              name="estado_reproductivo"
              value={draft.estado_reproductivo}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  estado_reproductivo: e.target.value,
                }))
              }
            >
              <option value="">Todos</option>
              {REPRODUCTIVE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {labelOf(status)}
                </option>
              ))}
            </select>
          </label>

          <label>
            Raza
            <input
              name="raza"
              placeholder="Ej. Katahdin, Dorper"
              value={draft.raza}
              onChange={(e) => setDraft((prev) => ({ ...prev, raza: e.target.value }))}
            />
          </label>

          <label>
            Estado
            <select
              name="estado"
              value={draft.estado}
              onChange={(e) => setDraft((prev) => ({ ...prev, estado: e.target.value }))}
            >
              <option value="">Todos</option>
              {ANIMAL_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {labelOf(status)}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className="primary" disabled={loading}>
            {loading ? 'Buscando…' : 'Aplicar filtros'}
          </button>
        </div>
      </form>

      <section className="table">
        <div className="table-head">
          <b>Ejemplares</b>
          <span>
            {loading
              ? 'Actualizando…'
              : totalElements === 0 || animals.length === 0
                ? `${totalElements} registros`
                : `${rangeStart}–${rangeEnd} de ${totalElements} registros`}
          </span>
          <small>{ranchName || 'Datos del rancho activo'}</small>
        </div>

        {error && (
          <div className="table-error-box">
            <p className="error" role="alert">
              {error}
            </p>
            <button
              type="button"
              className="secondary-button"
              disabled={loading}
              onClick={() => {
                void animalsQuery.refetch();
              }}
            >
              {loading ? 'Reintentando…' : 'Reintentar'}
            </button>
          </div>
        )}

        {loading && animals.length === 0 ? (
          <div className="empty">
            <p className="muted">Cargando inventario del rancho activo…</p>
          </div>
        ) : !loading && !error && animals.length === 0 ? (
          <div className="empty">
            <h3>No encontramos ejemplares</h3>
            <p>
              {currentPage > 0 && totalElements > 0
                ? 'Esta página ya no contiene ejemplares disponibles.'
                : activeFilterCount > 0
                  ? 'Ningún ejemplar del rancho activo coincide con la búsqueda o filtros aplicados.'
                  : 'Este rancho aún no tiene ejemplares registrados en el inventario.'}
            </p>
            {currentPage > 0 && totalElements > 0 ? (
              <button
                type="button"
                className="secondary-button empty-reset-button"
                onClick={() => setPage(0)}
              >
                Volver a la página 1
              </button>
            ) : activeFilterCount > 0 ? (
              <button
                type="button"
                className="secondary-button empty-reset-button"
                onClick={handleResetFilters}
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>
        ) : animals.length > 0 ? (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Arete interno</th>
                    <th>Identificación oficial</th>
                    <th>Sexo / Raza</th>
                    <th>Etapa y reproducción</th>
                    <th>Último peso</th>
                    <th>Estado</th>
                    <th>Reseña</th>
                  </tr>
                </thead>
                <tbody>
                  {animals.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <a
                          className="animal-link"
                          href={`#/inventario/${encodeURIComponent(a.id)}`}
                        >
                          {a.folioInterno || 'Sin arete'}
                          <small>Nació {formatDateEs(a.birthDate)}</small>
                        </a>
                      </td>
                      <td>
                        {a.siniigaChip || '—'}
                        <small>UNO · {a.registroUno || '—'}</small>
                      </td>
                      <td>
                        <span
                          className={
                            'sex' +
                            (a.sex === 'FEMALE'
                              ? ' female'
                              : a.sex === 'MALE'
                                ? ' male'
                                : '')
                          }
                        >
                          {a.sex === 'FEMALE'
                            ? '♀ Hembra'
                            : a.sex === 'MALE'
                              ? '♂ Macho'
                              : 'Sin dato'}
                        </span>
                        <small>
                          {a.breed || 'Raza sin especificar'}
                          {a.color ? ` · ${a.color}` : ''}
                        </small>
                      </td>
                      <td>
                        {labelOf(a.lifeStage)}
                        <small>{labelOf(a.reproductiveStatus)}</small>
                      </td>
                      <td>
                        {a.latestWeightKg !== null && a.latestWeightKg !== undefined
                          ? `${a.latestWeightKg.toFixed(1)} kg`
                          : '—'}
                        <small>
                          {a.latestWeightDate ? formatDateEs(a.latestWeightDate) : 'Sin pesaje'}
                        </small>
                      </td>
                      <td>
                        <span
                          className={`state ${String(a.status || '').toLowerCase()}`}
                        >
                          {labelOf(a.status)}
                        </span>
                        {a.status === 'DECEASED' && a.mortalityDate && (
                          <small>{formatDateEs(a.mortalityDate)}</small>
                        )}
                      </td>
                      <td>
                        <a
                          className="open"
                          aria-label={`Abrir reseña de ${a.folioInterno || a.id}`}
                          href={`#/inventario/${encodeURIComponent(a.id)}`}
                        >
                          Ver →
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalElements > 0 && (
              <div className="pagination-bar">
                <label className="page-size-control">
                  <span>Por página</span>
                  <select
                    aria-label="Ejemplares por página"
                    value={size}
                    onChange={(e) => {
                      setSize(Number(e.target.value));
                      setPage(0);
                    }}
                  >
                    {PAGE_SIZES.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="pagination-actions">
                  <span className="pagination-status">
                    Página {totalPages === 0 ? 0 : currentPage + 1} de {totalPages}
                  </span>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={currentPage <= 0 || loading}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    ← Anterior
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={currentPage + 1 >= totalPages || loading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Siguiente →
                  </button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </section>
    </>
  );
}
