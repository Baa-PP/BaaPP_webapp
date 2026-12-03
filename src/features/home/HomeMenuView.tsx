import { translateRoleLabel } from '../../api/errorMessages';
import {
  canAnalytics,
  canEditRanch,
  canInventory,
  canManageWorkers,
  canSabana,
  isAuditRole,
} from '../../auth/permissions';
import type { Session } from '../../auth/session';
import { RanchContextNotice } from '../../components/RanchContextNotice';
import { formatPct } from '../../utils/formatters';
import { MORTALITY_ALERT_THRESHOLD_PCT } from '../analytics/types';
import { useAnalyticsOverview } from '../analytics/useAnalyticsOverview';

export interface HomeMenuViewProps {
  session: Session;
  multiRanch: boolean;
  activeRanchId: string | null;
  ranchName?: string;
  ranchesLoading: boolean;
  ranchesError?: string;
  onRetryRanches?: () => void;
}

interface ModuleCardItem {
  href: string;
  title: string;
  description: string;
  badge?: string;
  badgeTone?: 'neutral' | 'ok' | 'warning' | 'danger';
  visible: boolean;
}

interface ModuleGroup {
  id: string;
  title: string;
  items: ModuleCardItem[];
}

export function HomeMenuView({
  session,
  multiRanch,
  activeRanchId,
  ranchName,
  ranchesLoading,
  ranchesError,
  onRetryRanches,
}: HomeMenuViewProps) {
  const showInventory = canInventory(session);
  const showSabana = canSabana(session);
  const showAnalytics = canAnalytics(session);
  const showEditRanch = canEditRanch(session);
  const showWorkers = canManageWorkers(session);
  const showAudit = isAuditRole(session.role);
  const showOwnerBirths = session.role === 'OWNER';

  const { overview, loading, errorMessage } = useAnalyticsOverview(
    session.username,
    activeRanchId,
    'el resumen del rancho',
    showAnalytics
  );

  const herd = overview?.herd ?? null;
  const mortality = overview?.mortalityWeaning ?? null;
  const pendingWeanings = overview?.pendingWeanings ?? null;
  const unproductive = overview?.unproductive ?? null;

  const pendingTotal = pendingWeanings?.items.length ?? 0;
  const overdueWeanings = pendingWeanings?.overdueCount ?? 0;
  const unproductiveAlerts = unproductive?.alertItems.length ?? 0;

  const groups: ModuleGroup[] = [
    {
      id: 'operacion',
      title: 'Gestión del rebaño',
      items: [
        {
          href: '#/inventario',
          title: 'Inventario y Reseña',
          description:
            'Consulta ejemplares, fichas individuales Rosa/Azul, pesajes y árbol genealógico.',
          badge:
            herd?.activeAnimals != null
              ? `${herd.activeAnimals} activos`
              : undefined,
          visible: showInventory,
        },
        {
          href: '#/sabana',
          title: 'Tabla general',
          description:
            'Sábana oficial de 24 columnas con filtros combinados y exportación a Excel (.xlsx).',
          visible: showSabana,
        },
        {
          href: '#/auditoria-nacimientos',
          title: 'Bandeja de auditoría',
          description:
            'Revisión de partos bloqueados (>30 días), evidencia fotográfica y conciliación SINIIGA.',
          visible: showAudit,
        },
        {
          href: '#/partos',
          title: 'Partos del rancho',
          description:
            'Historial de nacimientos, evidencia fotográfica y seguimiento de aretes SINIIGA.',
          visible: showOwnerBirths,
        },
      ],
    },
    {
      id: 'analitica',
      title: 'Analítica zootécnica',
      items: [
        {
          href: '#/indicadores',
          title: 'Indicadores reproductivos',
          description:
            'Preñez, partos por temporada, prolificidad y seguimiento de borregas cargadas.',
          badge:
            overview?.overallPregnancyPct != null
              ? `${formatPct(overview.overallPregnancyPct)} preñez`
              : undefined,
          visible: showAnalytics,
        },
        {
          href: '#/mortalidad-destete',
          title: 'Mortalidad y destete',
          description:
            'Supervivencia al destete, mortalidad por temporada y peso promedio al destete.',
          badge:
            mortality?.overallMortalityPct != null
              ? mortality.mortalityAlert
                ? `${formatPct(mortality.overallMortalityPct)} · Alerta`
                : `${formatPct(mortality.overallMortalityPct)} · En meta`
              : undefined,
          badgeTone:
            mortality?.overallMortalityPct != null
              ? mortality.mortalityAlert
                ? 'danger'
                : 'ok'
              : 'neutral',
          visible: showAnalytics,
        },
        {
          href: '#/crecimiento',
          title: 'Crecimiento y GDP',
          description:
            'Curvas de peso por hito y ranking de Ganancia Diaria de Peso en corderos.',
          visible: showAnalytics,
        },
        {
          href: '#/destetes-pendientes',
          title: 'Destetes pendientes',
          description:
            'Corderos lactantes vencidos o próximos a cumplir la meta de días de destete.',
          badge:
            pendingTotal > 0
              ? overdueWeanings > 0
                ? `${overdueWeanings} vencidos`
                : `${pendingTotal} próximos`
              : undefined,
          badgeTone: overdueWeanings > 0 ? 'warning' : 'neutral',
          visible: showAnalytics,
        },
        {
          href: '#/vientres-improductivos',
          title: 'Vientres improductivos',
          description:
            'Detección de hembras por baja fertilidad o mortalidad crítica en camadas.',
          badge:
            unproductiveAlerts > 0
              ? `${unproductiveAlerts} ${unproductiveAlerts === 1 ? 'alerta' : 'alertas'}`
              : overview
                ? 'Sin alertas'
                : undefined,
          badgeTone:
            unproductiveAlerts > 0 ? 'danger' : overview ? 'ok' : 'neutral',
          visible: showAnalytics,
        },
      ],
    },
    {
      id: 'administracion',
      title: 'Administración del rancho',
      items: [
        {
          href: '#/rancho',
          title: 'Perfil del rancho',
          description:
            'Edita datos generales del rancho, propietario y meta de días para el destete.',
          visible: showEditRanch,
        },
        {
          href: '#/cuentas-rama',
          title: 'Cuentas rama',
          description:
            'Administra encargados de corral, permisos por módulo y estado de acceso.',
          visible: showWorkers,
        },
      ],
    },
  ];

  const visibleGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.visible),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="home-menu">
      <section className="home-hero">
        <div>
          <p className="eyebrow">
            {ranchName ? `${ranchName} · ` : ''}
            Portal BaaPP (OviApp)
          </p>
          <h1>Menú principal</h1>
          <p className="intro">
            Bienvenido, <strong>{session.username}</strong> (
            {translateRoleLabel(session.role)}). Elige un módulo para comenzar.
          </p>
        </div>
        {ranchName && (
          <div className="home-hero-badge">
            <span>Rancho activo</span>
            <strong>{ranchName}</strong>
          </div>
        )}
      </section>

      {showAnalytics && !activeRanchId && (
        <RanchContextNotice
          eyebrow="Resumen del rancho"
          multiRanch={multiRanch}
          loading={ranchesLoading}
          error={ranchesError}
          onRetry={onRetryRanches}
          contextLabel="el resumen del rancho"
        />
      )}

      {showAnalytics && activeRanchId && (
        <section
          className="analytics-kpi-grid"
          aria-label="Resumen rápido del rancho activo"
        >
          <article className="analytics-kpi-card">
            <span className="analytics-kpi-label">Animales activos</span>
            <strong className="analytics-kpi-value">
              {loading && !herd
                ? '…'
                : herd?.activeAnimals != null
                  ? herd.activeAnimals
                  : '—'}
            </strong>
            <small className="analytics-kpi-meta">
              {herd
                ? `${herd.females ?? 0} hembras · ${herd.studRams ?? 0} sementales`
                : errorMessage || 'Rebaño activo en inventario'}
            </small>
          </article>

          <article className="analytics-kpi-card">
            <span className="analytics-kpi-label">Borregas cargadas</span>
            <strong className="analytics-kpi-value">
              {loading && !herd
                ? '…'
                : herd?.pregnant != null
                  ? herd.pregnant
                  : '—'}
            </strong>
            <small className="analytics-kpi-meta">
              {overview?.overallPregnancyPct != null
                ? `Preñez global: ${formatPct(overview.overallPregnancyPct)}`
                : 'Seguimiento reproductivo activo'}
            </small>
          </article>

          <article className="analytics-kpi-card">
            <span className="analytics-kpi-label">Corderos activos</span>
            <strong className="analytics-kpi-value">
              {loading && !herd
                ? '…'
                : herd?.lambs != null
                  ? herd.lambs
                  : '—'}
            </strong>
            <small className="analytics-kpi-meta">
              {pendingTotal > 0
                ? `${pendingTotal} por destetar (${overdueWeanings} vencidos)`
                : 'Sin destetes pendientes'}
            </small>
          </article>

          <article
            className={`analytics-kpi-card${mortality?.mortalityAlert ? ' analytics-kpi-danger' : ''}`}
          >
            <span className="analytics-kpi-label">Mortalidad en crías</span>
            <strong className="analytics-kpi-value">
              {loading && !mortality
                ? '…'
                : mortality?.overallMortalityPct != null
                  ? formatPct(mortality.overallMortalityPct)
                  : '—'}
            </strong>
            <small className="analytics-kpi-meta">
              {mortality?.overallMortalityPct != null
                ? mortality.mortalityAlert
                  ? `Supera la meta de ${MORTALITY_ALERT_THRESHOLD_PCT}%`
                  : `En meta (≤ ${MORTALITY_ALERT_THRESHOLD_PCT}%)`
                : `Meta recomendada ≤ ${MORTALITY_ALERT_THRESHOLD_PCT}%`}
            </small>
          </article>
        </section>
      )}

      {visibleGroups.map((group) => (
        <section
          key={group.id}
          className="home-section"
          aria-labelledby={`home-group-${group.id}`}
        >
          <div className="home-section-head">
            <h2 id={`home-group-${group.id}`}>{group.title}</h2>
            <span>
              {group.items.length}{' '}
              {group.items.length === 1 ? 'módulo' : 'módulos'}
            </span>
          </div>

          <div className="home-module-grid">
            {group.items.map((item) => (
              <a key={item.href} className="home-module-card" href={item.href}>
                <div className="home-module-card-top">
                  <strong>{item.title}</strong>
                  {item.badge && (
                    <span
                      className={`home-module-badge tone-${item.badgeTone ?? 'neutral'}`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <p>{item.description}</p>
                <span className="home-module-cta" aria-hidden="true">
                  Abrir módulo →
                </span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
