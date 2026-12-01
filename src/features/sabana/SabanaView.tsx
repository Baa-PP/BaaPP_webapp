import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnPinningState,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { RanchContextNotice } from "../../components/RanchContextNotice";
import {
  getTodayIsoDate,
  parseIsoCalendarDateUtcMs,
  sabanaColumns,
  type SabanaColumnMeta,
  type SabanaRow,
} from "./SabanaColumns";
import {
  applyCutoffDateToRows,
  downloadSabanaXlsx,
  EMPTY_SABANA_FILTERS,
  fetchSabanaReport,
  formatByteSize,
  formatSabanaExportError,
  isAbortError,
  type SabanaExportProgress,
  type SabanaFilters,
} from "./sabanaApi";

interface SabanaViewProps {
  username: string;
  multiRanch: boolean;
  activeRanchId: string | null;
  ranchName?: string;
  canExport?: boolean;
  ranchesLoading: boolean;
  ranchesError?: string;
  onRetryRanches: () => void;
}

type ExportState =
  | { status: "idle" }
  | { status: "exporting"; progress: SabanaExportProgress }
  | { status: "success"; filename: string; bytes: number }
  | { status: "error"; message: string };

type PinPreset = "folio" | "identificadores" | "none";

const PIN_PRESETS: Record<PinPreset, string[]> = {
  folio: ["folio"],
  identificadores: ["folio", "adn", "chipSiniiga"],
  none: [],
};

const ROW_HEIGHT_PX = 40;
const VIRTUAL_OVERSCAN = 12;

export function SabanaView({
  username,
  multiRanch,
  activeRanchId,
  ranchName,
  canExport = false,
  ranchesLoading,
  ranchesError,
  onRetryRanches,
}: SabanaViewProps) {
  const [draftFilters, setDraftFilters] = useState<SabanaFilters>(EMPTY_SABANA_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<SabanaFilters>(EMPTY_SABANA_FILTERS);
  const [quickFilter, setQuickFilter] = useState("");
  const [cutoffDateOverride, setCutoffDateOverride] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "folio", desc: false }]);
  const [pinPreset, setPinPreset] = useState<PinPreset>("folio");
  const [showTableOptions, setShowTableOptions] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({ status: "idle" });

  const tableContainerRef = useRef<HTMLDivElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Cancel any in-flight export and reset export feedback when ranch changes or view unmounts
  useEffect(() => {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setExportState({ status: "idle" });

    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
    };
  }, [activeRanchId]);

  // Reset scroll position when ranch, filters, or sorting change
  useEffect(() => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollTop = 0;
    }
  }, [activeRanchId, appliedFilters, quickFilter, sorting]);

  const sabanaQuery = useQuery({
    queryKey: ["sabana", username, activeRanchId, appliedFilters] as const,
    queryFn: async ({ queryKey, signal }) => {
      const ranchId = queryKey[2];
      if (!ranchId) {
        return {
          rows: [] as SabanaRow[],
          totalElements: 0,
          serverCutoffIso: getTodayIsoDate(),
          truncated: false,
        };
      }
      return fetchSabanaReport(queryKey[3], ranchId, signal);
    },
    enabled: Boolean(activeRanchId),
    placeholderData: (prev, prevQuery) =>
      prevQuery?.queryKey?.[2] === activeRanchId ? prev : undefined,
  });

  const serverCutoffIso = sabanaQuery.data?.serverCutoffIso ?? getTodayIsoDate();
  const hasValidCustomCutoff =
    cutoffDateOverride.length > 0 &&
    parseIsoCalendarDateUtcMs(cutoffDateOverride) !== null;
  const effectiveCutoffIso = hasValidCustomCutoff
    ? cutoffDateOverride
    : serverCutoffIso;
  const hasCustomCutoff =
    hasValidCustomCutoff && cutoffDateOverride !== serverCutoffIso;
  const activeOptionsCount =
    (quickFilter.trim() ? 1 : 0) +
    (hasCustomCutoff ? 1 : 0) +
    (pinPreset !== "folio" ? 1 : 0);

  const computedRows = useMemo(() => {
    const baseRows = sabanaQuery.data?.rows ?? [];
    if (!hasValidCustomCutoff || cutoffDateOverride === serverCutoffIso) {
      return baseRows;
    }
    return applyCutoffDateToRows(baseRows, cutoffDateOverride);
  }, [sabanaQuery.data?.rows, hasValidCustomCutoff, cutoffDateOverride, serverCutoffIso]);

  const columnPinning = useMemo<ColumnPinningState>(
    () => ({ left: PIN_PRESETS[pinPreset], right: [] }),
    [pinPreset]
  );

  const table = useReactTable({
    data: computedRows,
    columns: sabanaColumns,
    state: {
      sorting,
      globalFilter: quickFilter,
      columnPinning,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setQuickFilter,
    getColumnCanGlobalFilter: (column) => column.id === "folio",
    globalFilterFn: (row, _columnId, filterValue) => {
      const needle = String(filterValue ?? "").trim().toLowerCase();
      if (!needle) return true;
      const r = row.original;
      return (
        r.folio.toLowerCase().includes(needle) ||
        (r.adn?.toLowerCase().includes(needle) ?? false) ||
        (r.chipSiniiga?.toLowerCase().includes(needle) ?? false) ||
        r.raza.toLowerCase().includes(needle) ||
        r.color.toLowerCase().includes(needle) ||
        (r.padreFolioInterno?.toLowerCase().includes(needle) ?? false) ||
        (r.madreFolioInterno?.toLowerCase().includes(needle) ?? false)
      );
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const { rows } = table.getRowModel();

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: () => ROW_HEIGHT_PX,
    overscan: VIRTUAL_OVERSCAN,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalVirtualHeight = rowVirtualizer.getTotalSize();

  const visibleLeafColumns = table.getVisibleLeafColumns();
  const totalTableWidth = useMemo(
    () => visibleLeafColumns.reduce((sum, col) => sum + col.getSize(), 0),
    [visibleLeafColumns]
  );

  const pinnedLeftOffsets = useMemo(() => {
    const offsets = new Map<string, number>();
    let acc = 0;
    for (const col of visibleLeafColumns) {
      if (col.getIsPinned() === "left") {
        offsets.set(col.id, acc);
        acc += col.getSize();
      }
    }
    return offsets;
  }, [visibleLeafColumns, columnPinning]);

  const lastPinnedLeftId = useMemo(() => {
    const pinned = PIN_PRESETS[pinPreset];
    return pinned.length > 0 ? pinned[pinned.length - 1] : null;
  }, [pinPreset]);

  const hasActiveServerFilters = Boolean(
    appliedFilters.q.trim() ||
      appliedFilters.sexo ||
      appliedFilters.raza.trim() ||
      appliedFilters.estado
  );

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    setAppliedFilters({
      q: draftFilters.q.trim(),
      sexo: draftFilters.sexo,
      raza: draftFilters.raza.trim(),
      estado: draftFilters.estado,
    });
  }

  function handleClearFilters() {
    setDraftFilters(EMPTY_SABANA_FILTERS);
    setAppliedFilters(EMPTY_SABANA_FILTERS);
    setQuickFilter("");
  }

  async function handleExportXlsx() {
    if (!canExport || !activeRanchId || exportAbortRef.current) return;

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportState({
      status: "exporting",
      progress: {
        phase: "requesting",
        loadedBytes: 0,
        totalBytes: null,
        percent: null,
      },
    });

    try {
      const result = await downloadSabanaXlsx({
        filters: appliedFilters,
        ranchId: activeRanchId,
        ranchName,
        signal: controller.signal,
        onProgress: (progress) => {
          if (exportAbortRef.current !== controller) return;
          setExportState({ status: "exporting", progress });
        },
      });
      if (exportAbortRef.current !== controller) return;
      exportAbortRef.current = null;
      setExportState({
        status: "success",
        filename: result.filename,
        bytes: result.bytes,
      });
    } catch (err) {
      if (exportAbortRef.current !== controller) return;
      exportAbortRef.current = null;
      if (isAbortError(err) || controller.signal.aborted) {
        setExportState({ status: "idle" });
        return;
      }
      setExportState({
        status: "error",
        message: formatSabanaExportError(err),
      });
    }
  }

  function handleCancelExport() {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setExportState({ status: "idle" });
  }

  if (!activeRanchId) {
    return (
      <RanchContextNotice
        eyebrow="Tabla general"
        multiRanch={multiRanch}
        loading={ranchesLoading}
        error={ranchesError}
        onRetry={onRetryRanches}
        contextLabel="la tabla general"
      />
    );
  }

  const totalElements = sabanaQuery.data?.totalElements ?? 0;
  const loadedCount = computedRows.length;
  const displayedCount = rows.length;
  const isInitialLoading = sabanaQuery.isLoading && !sabanaQuery.data;
  const errorMessage =
    sabanaQuery.isError && sabanaQuery.error instanceof Error
      ? sabanaQuery.error.message
      : sabanaQuery.isError
        ? "No se pudo cargar la tabla general del rancho."
        : "";

  const isExporting = exportState.status === "exporting";
  const exportButtonLabel =
    exportState.status === "exporting"
      ? exportState.progress.phase === "saving"
        ? "Guardando Excel…"
        : exportState.progress.percent !== null
          ? `Descargando ${exportState.progress.percent}%…`
          : exportState.progress.loadedBytes > 0
            ? `Descargando (${formatByteSize(exportState.progress.loadedBytes)})…`
            : "Generando Excel…"
      : "Exportar Excel (.xlsx)";

  return (
    <section className="sabana-section">
      <div className="page-head">
        <div>
          <p className="eyebrow">Reporte completo (24 columnas A–X)</p>
          <h1>{ranchName ? `Tabla general · ${ranchName}` : "Tabla general del rebaño"}</h1>
          <p className="intro">
            Vista completa del rebaño en formato de hoja de cálculo con exportación
            a Excel (.xlsx) y edades calculadas a la fecha de corte.
          </p>
        </div>
        <div className="sabana-head-right">
          <div className="sabana-head-badges">
            <span className="sabana-metric-pill">
              <strong>{displayedCount.toLocaleString("es-MX")}</strong>{" "}
              {displayedCount === 1 ? "ejemplar" : "ejemplares"}
              {displayedCount !== totalElements && totalElements > 0
                ? ` de ${totalElements.toLocaleString("es-MX")}`
                : ""}
            </span>
            <span className="sabana-metric-pill">
              Corte: <strong>{effectiveCutoffIso}</strong>
            </span>
            <span className="sabana-metric-pill">
              <strong>{visibleLeafColumns.length}</strong> cols (A–X)
            </span>
          </div>
          {canExport && (
            <div className="sabana-head-actions">
              <button
                type="button"
                className="primary sabana-export-btn"
                disabled={isExporting}
                aria-busy={isExporting}
                title={
                  hasActiveServerFilters
                    ? "Descargar archivo .xlsx del rancho activo con los filtros aplicados"
                    : "Descargar archivo .xlsx completo del rancho activo"
                }
                onClick={() => {
                  void handleExportXlsx();
                }}
              >
                {isExporting && (
                  <span className="sabana-spinner" aria-hidden="true" />
                )}
                <span>{exportButtonLabel}</span>
              </button>
              {isExporting && (
                <button
                  type="button"
                  className="secondary-button sabana-cancel-export-btn"
                  onClick={handleCancelExport}
                >
                  Cancelar
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {canExport && exportState.status === "exporting" && (
        <div
          className="sabana-export-banner is-progress"
          role="status"
          aria-live="polite"
        >
          <div className="sabana-export-banner-row">
            <strong>
              {exportState.progress.phase === "requesting"
                ? "Preparando archivo Excel (.xlsx) en el servidor…"
                : exportState.progress.phase === "saving"
                  ? "Archivo generado, iniciando descarga…"
                  : "Descargando tabla general en Excel (.xlsx)…"}
            </strong>
            <span className="sabana-export-meta">
              {exportState.progress.percent !== null &&
              exportState.progress.totalBytes !== null
                ? `${exportState.progress.percent}% · ${formatByteSize(exportState.progress.loadedBytes)} de ${formatByteSize(exportState.progress.totalBytes)}`
                : exportState.progress.loadedBytes > 0
                  ? `${formatByteSize(exportState.progress.loadedBytes)} recibidos (streaming)`
                  : hasActiveServerFilters
                    ? "Aplicando filtros del rancho activo"
                    : "Rancho activo completo"}
            </span>
          </div>
          <div
            className="sabana-progress-track"
            role="progressbar"
            aria-label="Progreso de exportación de tabla general en Excel"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={exportState.progress.percent ?? undefined}
          >
            <div
              className={
                exportState.progress.percent !== null
                  ? "sabana-progress-fill"
                  : "sabana-progress-fill is-indeterminate"
              }
              style={
                exportState.progress.percent !== null
                  ? { width: `${exportState.progress.percent}%` }
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {canExport && exportState.status === "success" && (
        <div
          className="sabana-export-banner is-success"
          role="status"
          aria-live="polite"
        >
          <div className="sabana-export-banner-row">
            <span>
              Tabla general exportada correctamente:{" "}
              <code>{exportState.filename}</code> (
              {formatByteSize(exportState.bytes)}).
            </span>
            <button
              type="button"
              className="link-button"
              onClick={() => setExportState({ status: "idle" })}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {canExport && exportState.status === "error" && (
        <div className="sabana-export-banner is-error" role="alert">
          <div className="sabana-export-banner-body">
            <strong>No se pudo descargar la tabla general en Excel</strong>
            <p>{exportState.message}</p>
          </div>
          <div className="sabana-export-banner-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                void handleExportXlsx();
              }}
            >
              Reintentar descarga
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => setExportState({ status: "idle" })}
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      <form className="sabana-filters-card" onSubmit={handleFilterSubmit}>
        <div className="sabana-primary-row">
          <label className="sabana-field">
            <span>Buscar ejemplar</span>
            <input
              type="search"
              placeholder="Folio, chip SINIIGA, ADN, padre o madre…"
              value={draftFilters.q}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, q: e.target.value }))
              }
            />
          </label>

          <label className="sabana-field">
            <span>Sexo</span>
            <select
              value={draftFilters.sexo}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  sexo: e.target.value as SabanaFilters["sexo"],
                }))
              }
            >
              <option value="">Todos</option>
              <option value="FEMALE">Hembra</option>
              <option value="MALE">Macho</option>
            </select>
          </label>

          <label className="sabana-field">
            <span>Raza</span>
            <input
              type="text"
              placeholder="Ej. Dorper, Katahdin…"
              value={draftFilters.raza}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, raza: e.target.value }))
              }
            />
          </label>

          <label className="sabana-field">
            <span>Estado</span>
            <select
              value={draftFilters.estado}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  estado: e.target.value as SabanaFilters["estado"],
                }))
              }
            >
              <option value="">Todos</option>
              <option value="ACTIVE">Activo</option>
              <option value="SOLD">Vendido</option>
              <option value="DECEASED">Fallecido</option>
            </select>
          </label>

          <div className="sabana-primary-actions">
            <button
              type="submit"
              className="primary sabana-submit-btn"
              disabled={sabanaQuery.isFetching}
            >
              {sabanaQuery.isFetching ? "Consultando…" : "Aplicar"}
            </button>
            <button
              type="button"
              className={
                "sabana-options-toggle" + (showTableOptions ? " is-open" : "")
              }
              aria-expanded={showTableOptions}
              aria-controls="sabana-table-options"
              onClick={() => setShowTableOptions((prev) => !prev)}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="4" y1="21" x2="4" y2="14" />
                <line x1="4" y1="10" x2="4" y2="3" />
                <line x1="12" y1="21" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12" y2="3" />
                <line x1="20" y1="21" x2="20" y2="16" />
                <line x1="20" y1="12" x2="20" y2="3" />
                <line x1="1" y1="14" x2="7" y2="14" />
                <line x1="9" y1="8" x2="15" y2="8" />
                <line x1="17" y1="16" x2="23" y2="16" />
              </svg>
              <span>Opciones</span>
              {activeOptionsCount > 0 && (
                <span className="sabana-options-badge">{activeOptionsCount}</span>
              )}
              <svg
                className="sabana-options-chevron"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {(hasActiveServerFilters || quickFilter) && (
              <button
                type="button"
                className="link-button sabana-clear-btn"
                onClick={handleClearFilters}
              >
                Limpiar
              </button>
            )}
          </div>
        </div>

        {showTableOptions && (
          <div id="sabana-table-options" className="sabana-options-drawer">
            <label className="sabana-inline-control sabana-quick-control">
              <span>Filtro rápido en tabla</span>
              <input
                type="search"
                placeholder="Filtrar filas visibles al instante…"
                value={quickFilter}
                onChange={(e) => setQuickFilter(e.target.value)}
              />
            </label>

            <label className="sabana-inline-control">
              <span>Fecha de corte (edad)</span>
              <input
                type="date"
                aria-label="Fecha de corte para cálculo de edad"
                value={cutoffDateOverride || serverCutoffIso}
                onChange={(e) => setCutoffDateOverride(e.target.value)}
              />
            </label>

            {hasCustomCutoff && (
              <button
                type="button"
                className="link-button"
                onClick={() => setCutoffDateOverride("")}
              >
                Usar fecha servidor ({serverCutoffIso})
              </button>
            )}

            <label className="sabana-inline-control">
              <span>Columnas fijas</span>
              <select
                aria-label="Columnas fijas a la izquierda"
                value={pinPreset}
                onChange={(e) => setPinPreset(e.target.value as PinPreset)}
              >
                <option value="folio">Fijar A (Folio)</option>
                <option value="identificadores">Fijar A–C (Folio, ADN, CHIP)</option>
                <option value="none">Sin columnas fijas</option>
              </select>
            </label>
          </div>
        )}
      </form>

      {sabanaQuery.data?.truncated && (
        <div className="sabana-notice" role="status">
          Se cargaron los primeros {loadedCount.toLocaleString("es-MX")} de{" "}
          {totalElements.toLocaleString("es-MX")} ejemplares. Usa los filtros
          superiores para acotar la consulta.
        </div>
      )}

      {isInitialLoading ? (
        <section className="empty-panel" role="status" aria-live="polite">
          <p className="muted">Cargando tabla general de 24 columnas…</p>
        </section>
      ) : errorMessage ? (
        <section className="empty-panel">
          <p className="eyebrow">Error al consultar tabla general</p>
          <h2>No se pudo cargar el reporte</h2>
          <p className="error" role="alert">
            {errorMessage}
          </p>
          <button
            type="button"
            className="secondary-button"
            disabled={sabanaQuery.isFetching}
            onClick={() => {
              void sabanaQuery.refetch();
            }}
          >
            {sabanaQuery.isFetching ? "Reintentando…" : "Reintentar"}
          </button>
        </section>
      ) : displayedCount === 0 ? (
        <section className="empty-panel">
          <p className="eyebrow">Sin resultados</p>
          <h2>No hay ejemplares para mostrar en la tabla general</h2>
          <p className="intro">
            {hasActiveServerFilters || quickFilter
              ? "Prueba ajustando o limpiando los filtros activos."
              : "Este rancho aún no tiene ejemplares registrados."}
          </p>
          {(hasActiveServerFilters || quickFilter) && (
            <button
              type="button"
              className="secondary-button"
              onClick={handleClearFilters}
            >
              Limpiar filtros
            </button>
          )}
        </section>
      ) : (
        <div className="sabana-card">
          <div className="sabana-status-bar">
            <span>
              Mostrando{" "}
              <strong>{displayedCount.toLocaleString("es-MX")}</strong>{" "}
              {displayedCount === 1 ? "fila" : "filas"} · Corte:{" "}
              <strong>{effectiveCutoffIso}</strong>
            </span>
            {sabanaQuery.isFetching && (
              <span className="muted" role="status" aria-live="polite">
                Actualizando datos…
              </span>
            )}
          </div>

          <div
            ref={tableContainerRef}
            className="sabana-scroll-container"
            tabIndex={0}
            aria-label="Tabla general de 24 columnas A a X"
          >
            <table
              className="sabana-table"
              aria-rowcount={displayedCount + 1}
              style={{ width: `${totalTableWidth}px` }}
            >
              <thead className="sabana-thead">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className="sabana-tr sabana-header-row">
                    {headerGroup.headers.map((header) => {
                      const colId = header.column.id;
                      const isPinnedLeft = header.column.getIsPinned() === "left";
                      const leftOffset = pinnedLeftOffsets.get(colId);
                      const isLastPinned = colId === lastPinnedLeftId;
                      const meta = header.column.columnDef.meta as
                        | SabanaColumnMeta
                        | undefined;
                      const sortDir = header.column.getIsSorted();
                      const ariaSort =
                        sortDir === "asc"
                          ? "ascending"
                          : sortDir === "desc"
                            ? "descending"
                            : "none";

                      return (
                        <th
                          key={header.id}
                          scope="col"
                          aria-sort={ariaSort}
                          title={
                            meta
                              ? `Columna ${meta.letter} · ${meta.srsHeader}`
                              : undefined
                          }
                          className={[
                            "sabana-th",
                            meta?.align === "right" ? "is-numeric" : "",
                            isPinnedLeft ? "is-pinned" : "",
                            isLastPinned ? "is-last-pinned" : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          style={{
                            width: `${header.getSize()}px`,
                            left: isPinnedLeft ? `${leftOffset ?? 0}px` : undefined,
                          }}
                        >
                          <button
                            type="button"
                            className="sabana-sort-button"
                            onClick={header.column.getToggleSortingHandler()}
                          >
                            <span className="sabana-header-label">
                              {flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                            </span>
                            <span className="sabana-sort-indicator" aria-hidden="true">
                              {sortDir === "asc"
                                ? "▲"
                                : sortDir === "desc"
                                  ? "▼"
                                  : "↕"}
                            </span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>

              <tbody
                className="sabana-tbody"
                style={{ height: `${totalVirtualHeight}px` }}
              >
                {virtualRows.map((virtualRow) => {
                  const row = rows[virtualRow.index];
                  const isEven = virtualRow.index % 2 === 1;
                  return (
                    <tr
                      key={row.id}
                      aria-rowindex={virtualRow.index + 2}
                      className={
                        isEven
                          ? "sabana-tr sabana-body-row is-striped"
                          : "sabana-tr sabana-body-row"
                      }
                      style={{
                        height: `${virtualRow.size}px`,
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const colId = cell.column.id;
                        const isPinnedLeft = cell.column.getIsPinned() === "left";
                        const leftOffset = pinnedLeftOffsets.get(colId);
                        const isLastPinned = colId === lastPinnedLeftId;
                        const meta = cell.column.columnDef.meta as
                          | SabanaColumnMeta
                          | undefined;
                        const isSexCol = colId === "sexo";
                        const sexValue = isSexCol ? cell.row.original.sexo : "";

                        return (
                          <td
                            key={cell.id}
                            className={[
                              "sabana-td",
                              meta?.align === "right" ? "is-numeric" : "",
                              colId === "folio" ? "is-folio" : "",
                              isPinnedLeft ? "is-pinned" : "",
                              isLastPinned ? "is-last-pinned" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={{
                              width: `${cell.column.getSize()}px`,
                              left: isPinnedLeft
                                ? `${leftOffset ?? 0}px`
                                : undefined,
                            }}
                          >
                            {isSexCol ? (
                              <span
                                className={
                                  sexValue === "MACHO"
                                    ? "sabana-sex-pill is-male"
                                    : "sabana-sex-pill is-female"
                                }
                              >
                                {sexValue}
                              </span>
                            ) : (
                              flexRender(
                                cell.column.columnDef.cell,
                                cell.getContext()
                              )
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
