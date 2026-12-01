import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { getSessionGeneration } from '../../api/client';
import { isSafeMediaUrl } from '../../api/config';
import { labelOf } from '../../utils/domainLabels';
import { formatDateEs } from '../../utils/formatters';
import { asNonEmptyString } from '../../utils/normalize';
import { AnimalWeightsSection } from './AnimalWeightsSection';
import {
  fetchPresignedAnimalPhoto,
  normalizeAnimalDetail,
  type AnimalDetail,
  type AnimalWeight,
} from './inventoryApi';

export { normalizeAnimalDetail, type AnimalDetail, type AnimalWeight };

const PedigreeTreeSection = lazy(() => import('../pedigree/PedigreeTreeSection'));

/**
 * Calcula la edad dinámica en meses y días calendario a partir de birthDate.
 * Si se provee referenceDate (p. ej. mortalityDate en DECEASED), detiene el cálculo en esa fecha.
 * Si no hay birthDate válida, usa ageDays del backend como respaldo.
 */
export function formatDynamicAge(
  birthDate?: string | null,
  fallbackAgeDays?: number,
  referenceDate?: string | null
): string {
  if (birthDate) {
    const birth = new Date(birthDate + (birthDate.length === 10 ? 'T00:00:00' : ''));
    if (!Number.isNaN(birth.getTime())) {
      const refParsed = referenceDate
        ? new Date(referenceDate + (referenceDate.length === 10 ? 'T00:00:00' : ''))
        : null;
      const refNow = refParsed && !Number.isNaN(refParsed.getTime()) ? refParsed : new Date();
      const today = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate());
      const birthDay = new Date(birth.getFullYear(), birth.getMonth(), birth.getDate());
      if (today < birthDay) {
        return '0 meses, 0 días';
      }
      const buildMonthAnchor = (monthOffset: number) => {
        const rawMonth = birthDay.getMonth() + monthOffset;
        const targetYear = birthDay.getFullYear() + Math.floor(rawMonth / 12);
        const targetMonth = ((rawMonth % 12) + 12) % 12;
        const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
        return new Date(targetYear, targetMonth, Math.min(birthDay.getDate(), lastDayOfTargetMonth));
      };
      let months =
        (today.getFullYear() - birthDay.getFullYear()) * 12 +
        (today.getMonth() - birthDay.getMonth());
      if (today < buildMonthAnchor(months)) {
        months -= 1;
      }
      const adjustedAnchor = buildMonthAnchor(months);
      const days = Math.max(
        0,
        Math.round((today.getTime() - adjustedAnchor.getTime()) / 86400000)
      );
      return `${months} ${months === 1 ? 'mes' : 'meses'}, ${days} ${days === 1 ? 'día' : 'días'}`;
    }
  }
  if (typeof fallbackAgeDays === 'number' && Number.isFinite(fallbackAgeDays) && fallbackAgeDays >= 0) {
    const months = Math.floor(fallbackAgeDays / 30);
    const days = fallbackAgeDays % 30;
    return `${months} ${months === 1 ? 'mes' : 'meses'}, ${days} ${days === 1 ? 'día' : 'días'}`;
  }
  return '—';
}

interface AnimalPhotoProps {
  animalId: string;
  initialUrl?: string | null;
  s3Key?: string | null;
  ranchId?: string | null;
  altText: string;
}

function AnimalPhoto({ animalId, initialUrl, s3Key, ranchId, altText }: AnimalPhotoProps) {
  const safeInitial = isSafeMediaUrl(initialUrl) ? initialUrl.trim() : null;
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(safeInitial);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [fetchError, setFetchError] = useState('');

  const autoRetriedRef = useRef(false);
  const reqSeqRef = useRef(0);

  const requestPresignedDownload = useCallback(async () => {
    if (!s3Key || !ranchId) return;
    const seq = ++reqSeqRef.current;
    const sessionGen = getSessionGeneration();
    setLoadingUrl(true);
    setFetchError('');
    try {
      const nextUrl = await fetchPresignedAnimalPhoto(s3Key, ranchId);
      if (seq !== reqSeqRef.current || getSessionGeneration() !== sessionGen) return;
      if (nextUrl) {
        setResolvedUrl(nextUrl);
        setImgError(false);
      } else {
        setImgError(true);
        setFetchError('No se recibió una URL pre-firmada válida para la fotografía.');
      }
    } catch (err) {
      if (seq !== reqSeqRef.current || getSessionGeneration() !== sessionGen) return;
      setImgError(true);
      setFetchError(
        err instanceof Error ? err.message : 'No se pudo obtener la fotografía desde S3.'
      );
    } finally {
      if (seq === reqSeqRef.current) {
        setLoadingUrl(false);
      }
    }
  }, [s3Key, ranchId]);

  useEffect(() => {
    reqSeqRef.current += 1;
    autoRetriedRef.current = false;
    setResolvedUrl(safeInitial);
    setImgError(false);
    setFetchError('');
    setLoadingUrl(false);

    if (!safeInitial && s3Key && ranchId) {
      autoRetriedRef.current = true;
      void requestPresignedDownload();
    }

    return () => {
      reqSeqRef.current += 1;
    };
  }, [animalId, safeInitial, s3Key, ranchId, requestPresignedDownload]);

  function handleImageError() {
    if (s3Key && ranchId && !autoRetriedRef.current) {
      autoRetriedRef.current = true;
      void requestPresignedDownload();
      return;
    }
    setImgError(true);
  }

  return (
    <figure className="photo-frame">
      <div className="photo">
        {loadingUrl ? (
          <div className="photo-placeholder">
            <span aria-hidden="true">◎</span>
            <small>Cargando fotografía S3…</small>
          </div>
        ) : resolvedUrl && !imgError ? (
          <img
            src={resolvedUrl}
            alt={altText}
            loading="eager"
            onError={handleImageError}
          />
        ) : imgError || fetchError ? (
          <div className="photo-placeholder photo-placeholder-error">
            <span aria-hidden="true">!</span>
            <small>{fetchError || 'No se pudo cargar la fotografía.'}</small>
            {s3Key && (
              <button
                type="button"
                className="link-button photo-retry-btn"
                onClick={() => {
                  autoRetriedRef.current = true;
                  void requestPresignedDownload();
                }}
              >
                Reintentar foto
              </button>
            )}
          </div>
        ) : (
          <div className="photo-placeholder">
            <span aria-hidden="true">◉</span>
            <small>Sin fotografía registrada</small>
          </div>
        )}
      </div>
      <figcaption className="photo-caption">
        {resolvedUrl && !imgError
          ? 'Fotografía S3 (URL pre-firmada)'
          : s3Key
            ? 'Archivo S3 vinculado'
            : 'Sin fotografía en S3'}
      </figcaption>
    </figure>
  );
}

interface AnimalCertificateProps {
  animal: AnimalDetail;
  activeRanchId: string | null;
  activeRanchOwner?: string;
  username?: string | null;
}

export function AnimalCertificate({
  animal,
  activeRanchId,
  activeRanchOwner,
  username,
}: AnimalCertificateProps) {
  const isFemale = animal.sex === 'FEMALE';
  const isMale = animal.sex === 'MALE';
  const variantClass = isFemale ? 'pink' : isMale ? 'blue' : 'neutral';
  const sexSymbol = isFemale ? '♀' : isMale ? '♂' : '◎';
  const sexTitle = isFemale ? 'HEMBRA' : isMale ? 'MACHO' : 'SIN ESPECIFICAR';
  const sheetLabel = isFemale ? 'HOJA ROSA' : isMale ? 'HOJA AZUL' : 'FICHA INDIVIDUAL';

  const criadorValue = animal.criador || 'No especificado';
  const effectiveOwner =
    asNonEmptyString(animal.propietario) ?? asNonEmptyString(activeRanchOwner);
  const propietarioValue = effectiveOwner || 'Sin dato';
  const differentOrigin = Boolean(
    animal.criador &&
      effectiveOwner &&
      animal.criador.trim().toLowerCase() !== effectiveOwner.toLowerCase()
  );

  const hasGenealogy = Boolean(
    animal.sireLabel ||
      animal.sireUno ||
      animal.damLabel ||
      animal.damUno ||
      animal.conceptionMethod ||
      animal.parturitionType
  );

  const isDeceased = animal.status === 'DECEASED';
  const isSold = animal.status === 'SOLD';
  const isExited = isDeceased || isSold;

  return (
    <article
      className={`certificate ${variantClass}`}
      aria-label={`Certificado individual de ${animal.folioInterno || 'ejemplar'} (${sexTitle})`}
    >
      <header className="cert-head">
        <div>
          <small>BAAPP (OVIAPP) · CERTIFICADO OFICIAL DE REBAÑO</small>
          <h1>
            Reseña individual
            {animal.folioInterno ? ` · Arete ${animal.folioInterno}` : ''}
          </h1>
          <p>Identificación oficial, origen, propiedad y seguimiento productivo</p>
        </div>
        <div
          className="seal"
          aria-label={`Sexo: ${sexTitle} (${sheetLabel})`}
        >
          <b>
            <span className="seal-icon" aria-hidden="true">
              {sexSymbol}
            </span>{' '}
            {sexTitle}
          </b>
          <small>{sheetLabel}</small>
        </div>
      </header>

      {isExited && (
        <section
          className={`life-alert ${isSold ? 'sold' : 'deceased'}`}
          role="status"
          aria-label={`Registro de baja: ${labelOf(animal.status)}`}
        >
          <div className="life-alert-head">
            <span className="baja-badge">
              {isDeceased ? 'BAJA · FALLECIDO (DECEASED)' : 'BAJA · VENDIDO (SOLD)'}
            </span>
            <span className="baja-note">
              Registro histórico preservado · sin borrado físico
            </span>
          </div>
          <dl className="baja-grid">
            {(isDeceased || animal.mortalityDate) && (
              <div>
                <dt>{isDeceased ? 'Fecha de fallecimiento' : 'Fecha de venta / baja'}</dt>
                <dd>{animal.mortalityDate ? formatDateEs(animal.mortalityDate) : 'No registrada'}</dd>
              </div>
            )}
            {(isDeceased || animal.mortalityCause) && (
              <div>
                <dt>{isDeceased ? 'Causa de muerte' : 'Causa / motivo de baja'}</dt>
                <dd>{animal.mortalityCause || 'No especificada'}</dd>
              </div>
            )}
            <div>
              <dt>{isDeceased ? 'Etapa al morir' : 'Etapa al causar baja'}</dt>
              <dd>
                {labelOf(
                  isDeceased
                    ? animal.lifeStageAtDeath || animal.lifeStage
                    : animal.lifeStage
                )}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div className="cert-body">
        <AnimalPhoto
          animalId={animal.id}
          initialUrl={animal.photoUrl}
          s3Key={animal.photoS3Key}
          ranchId={activeRanchId}
          altText={`Fotografía del ejemplar ${animal.folioInterno || animal.id}`}
        />

        <div className="cert-primary-col">
          <small className="section-label">IDENTIFICACIÓN OFICIAL</small>
          <dl className="id-grid">
            <div>
              <dt>Folio de registro UNO</dt>
              <dd>{animal.registroUno || 'Sin registro'}</dd>
            </div>
            <div>
              <dt>Número SINIIGA (484…)</dt>
              <dd>{animal.siniigaChip || 'Sin chip SINIIGA'}</dd>
            </div>
            <div>
              <dt>Folio interno de rancho</dt>
              <dd>{animal.folioInterno || '—'}</dd>
            </div>
            <div>
              <dt>ADN</dt>
              <dd>{animal.adn || 'Sin registro'}</dd>
            </div>
            <div>
              <dt>Fecha de nacimiento</dt>
              <dd>{formatDateEs(animal.birthDate)}</dd>
            </div>
            <div>
              <dt>{isDeceased && animal.mortalityDate ? 'Edad al fallecer' : 'Edad actual'}</dt>
              <dd>
                {formatDynamicAge(
                  animal.birthDate,
                  animal.ageDays,
                  isDeceased ? animal.mortalityDate : null
                )}
              </dd>
            </div>
          </dl>

          <div className="ownership-section">
            <div className="ownership-header">
              <small className="section-label">ORIGEN Y PROPIEDAD VIGENTE</small>
              {differentOrigin && (
                <span className="origin-diff-badge">
                  Criador distinto al propietario actual
                </span>
              )}
            </div>
            <div className="owners">
              <div className="owner-box owner-box-breeder">
                <div className="owner-box-top">
                  <small>Criador (Rancho de origen)</small>
                  <span className="owner-role-tag">Origen</span>
                </div>
                <b>{criadorValue}</b>
                <span className="owner-box-hint">Rancho donde nació el ejemplar</span>
              </div>
              <div className="owner-box owner-box-current">
                <div className="owner-box-top">
                  <small>Propietario actual</small>
                  <span className="owner-role-tag current">Vigente</span>
                </div>
                <b>{propietarioValue}</b>
                <span className="owner-box-hint">Dueño actual registrado</span>
              </div>
            </div>
          </div>

          <div className="genealogy-block">
            <small className="section-label">GENEALOGÍA</small>
            {hasGenealogy ? (
              <div className="id-grid">
                <div>
                  <small>Semental</small>
                  <b>
                    {animal.sireLabel || '—'}
                    {animal.sireUno ? ` (UNO: ${animal.sireUno})` : ''}
                  </b>
                </div>
                <div>
                  <small>Madre (Vientre)</small>
                  <b>
                    {animal.damLabel || '—'}
                    {animal.damUno ? ` (UNO: ${animal.damUno})` : ''}
                  </b>
                </div>
                {animal.conceptionMethod && (
                  <div>
                    <small>Concepción</small>
                    <b>{labelOf(animal.conceptionMethod)}</b>
                  </div>
                )}
                {animal.parturitionType && (
                  <div>
                    <small>Tipo de parto</small>
                    <b>{labelOf(animal.parturitionType)}</b>
                  </div>
                )}
              </div>
            ) : (
              <p className="muted genealogy-empty">Sin datos genealógicos registrados</p>
            )}
          </div>
        </div>
      </div>

      <div className="badges">
        <span>
          <span aria-hidden="true">{sexSymbol}</span> {labelOf(animal.sex)} ({sheetLabel})
        </span>
        <span>
          <span aria-hidden="true">◇</span> {animal.breed || 'Raza sin especificar'}
          {animal.color ? ` · ${animal.color}` : ''}
        </span>
        <span>
          <span aria-hidden="true">◷</span> {labelOf(animal.lifeStage)}
        </span>
        <span>
          <span aria-hidden="true">♡</span> {labelOf(animal.reproductiveStatus)}
        </span>
        {animal.entryReason && (
          <span>
            <span aria-hidden="true">↳</span> Alta: {labelOf(animal.entryReason)}
          </span>
        )}
      </div>

      <AnimalWeightsSection animal={animal} activeRanchId={activeRanchId} />

      <Suspense
        fallback={
          <section className="cert-section pedigree-section" aria-label="Árbol genealógico">
            <div className="pedigree-state-box">
              <p className="muted">Cargando visor del árbol genealógico…</p>
            </div>
          </section>
        }
      >
        <PedigreeTreeSection
          animal={animal}
          activeRanchId={activeRanchId}
          username={username}
        />
      </Suspense>

      <footer>
        <span>
          Criador: <b>{criadorValue}</b> · Propietario actual: <b>{propietarioValue}</b>
        </span>
        <span>BAAPP (OVIAPP) · {sheetLabel}</span>
      </footer>
    </article>
  );
}
