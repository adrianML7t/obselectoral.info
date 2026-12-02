import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { getDataBaseUrl } from '../lib/dataLoader';
import type { ManifestData } from '../types/electoral';

interface MethodologyViewProps {
  manifest: ManifestData;
}

export function MethodologyView({ manifest }: MethodologyViewProps) {
  const dataOrigin = getDataBaseUrl();
  const has2026 = Boolean(manifest.elections['2026'].municipal_ready);
  const hasCis = Boolean(manifest.elections['2023'].cis_ready || manifest.elections['2026'].cis_ready);
  const [showTechOps, setShowTechOps] = useState(manifest.is_demo_data);

  const visibleYears: Array<'2026' | '2023'> = has2026 ? ['2026', '2023'] : ['2023'];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 border-b-2 border-slate-950 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
            {hasCis ? 'Vista 05' : 'Vista 04'} · Fuentes y metodología
          </p>
          <h2 className="mt-1 font-serif text-[clamp(1.5rem,2.6vw,2rem)] font-bold leading-tight text-slate-950">
            {manifest.is_demo_data
              ? 'Metodología estadística y estado del pipeline de datos'
              : 'Fuentes oficiales y criterios de lectura'}
          </h2>
          <p className="mt-1.5 text-xs text-slate-600">
            Datos actualizados el <span className="font-mono text-slate-950">{manifest.generated_at.slice(0, 10)}</span>
            {manifest.is_demo_data && (
              <>
                {' '}
                · Origen activo: <code className="border-b border-slate-400 font-mono text-slate-950">{dataOrigin}</code>
              </>
            )}
          </p>
        </div>

        <span
          className={`inline-block shrink-0 self-start border px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wide sm:self-end ${
            manifest.is_demo_data
              ? 'border-[#92400E] bg-[#FFFBEB] text-[#92400E]'
              : 'border-[#065F46] bg-[#ECFDF5] text-[#065F46]'
          }`}
        >
          {manifest.is_demo_data ? 'Modo demostración · Dataset sintético' : 'Datos oficiales verificados'}
        </span>
      </div>

      <section aria-label="Fuentes y cobertura activa">
        <div className="mb-3">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Tabla 01 · Cobertura cargada
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
            Conjuntos oficiales disponibles en la aplicación
          </h3>
        </div>

        <div className="overflow-x-auto border-y border-slate-300 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-900 bg-[#F8FAFC] font-mono text-[10px] uppercase tracking-wide text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Convocatoria</th>
                <th className="px-3.5 py-2.5 font-semibold">Municipios (Infoelectoral)</th>
                <th className="px-3.5 py-2.5 font-semibold">Secciones censales</th>
                {hasCis && <th className="px-3.5 py-2.5 font-semibold">Microdatos CIS</th>}
                <th className="px-3.5 py-2.5 font-semibold">Indicadores INE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleYears.map((year) => {
                const entry = manifest.elections[year];
                return (
                  <tr key={year} className="hover:bg-[#F8FAFC]">
                    <td className="px-3.5 py-3 font-semibold text-slate-950">{entry.label}</td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      <span className={entry.municipal_ready ? 'font-semibold text-[#065F46]' : 'text-[#92400E]'}>
                        {entry.municipal_ready
                          ? `${(entry.municipalities_count ?? 0).toLocaleString('es-ES')} municipios`
                          : 'Pendiente'}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums">
                      <span className={entry.sections_ready ? 'font-semibold text-[#065F46]' : 'text-[#92400E]'}>
                        {entry.sections_ready
                          ? `${(entry.sections_count ?? 0).toLocaleString('es-ES')} secciones`
                          : 'Pendiente'}
                      </span>
                    </td>
                    {hasCis && (
                      <td className="px-3.5 py-3 font-mono tabular-nums">
                        <span className={entry.cis_ready ? 'font-semibold text-[#065F46]' : 'text-[#92400E]'}>
                          {entry.cis_ready
                            ? `Estudio ${entry.cis_study_id} (N=${entry.cis_sample_size.toLocaleString('es-ES')})`
                            : 'Pendiente'}
                        </span>
                      </td>
                    )}
                    <td className="px-3.5 py-3 font-mono text-slate-700 tabular-nums">
                      Renta ADRH {manifest.ine_reference.adrh_year} · Paro y autónomos ({manifest.ine_reference.census_year})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Fuentes oficiales contrastadas">
        <div className="mb-3">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Tabla 02 · Trazabilidad de fuentes
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
            De dónde sale cada dato (fuentes oficiales contrastadas)
          </h3>
        </div>

        <div className="overflow-x-auto border-y border-slate-300 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-900 bg-[#F8FAFC] font-mono text-[10px] uppercase tracking-wide text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Información mostrada</th>
                <th className="px-3.5 py-2.5 font-semibold">Organismo oficial</th>
                <th className="px-3.5 py-2.5 font-semibold">Tabla o fichero de origen</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Enlace oficial</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {has2026 && (
                <tr className="hover:bg-[#F8FAFC]">
                  <td className="px-3.5 py-3 font-semibold text-slate-950">
                    Resultados provisionales del Congreso (29N 2026, 99,99% escrutado)
                  </td>
                  <td className="px-3.5 py-3 text-slate-800">Ministerio del Interior · Dirección General de Política Interior</td>
                  <td className="px-3.5 py-3 font-mono text-[11px] text-slate-700">
                    Informe oficial de Resultados Provisionales 29N 2026 (52 provincias, 350 escaños y municipios; sin CERA ni secciones)
                  </td>
                  <td className="px-3.5 py-3 text-right">
                    <a
                      href="https://resultados.29neleccionesgenerales.es"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center border-b border-slate-900 font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
                    >
                      Resultados 29N
                    </a>
                  </td>
                </tr>
              )}
              <tr className="hover:bg-[#F8FAFC]">
                <td className="px-3.5 py-3 font-semibold text-slate-950">
                  Votos, censo, participación y 350 escaños del Congreso (23J 2023)
                </td>
                <td className="px-3.5 py-3 text-slate-800">Ministerio del Interior · Infoelectoral</td>
                <td className="px-3.5 py-3 font-mono text-[11px] text-slate-700">
                  Escrutinio definitivo 02202307 (provincias con CERA, 8.131 municipios y 36.460 secciones censales)
                </td>
                <td className="px-3.5 py-3 text-right">
                  <a
                    href="https://infoelectoral.interior.gob.es/es/elecciones-celebradas/area-de-descargas/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center border-b border-slate-900 font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
                  >
                    Infoelectoral
                  </a>
                </td>
              </tr>
              <tr className="hover:bg-[#F8FAFC]">
                <td className="px-3.5 py-3 font-semibold text-slate-950">
                  Renta neta media por persona y por hogar (2023 y 2024)
                </td>
                <td className="px-3.5 py-3 text-slate-800">Instituto Nacional de Estadística (INE)</td>
                <td className="px-3.5 py-3 font-mono text-[11px] text-slate-700">
                  Atlas de Distribución de Renta de los Hogares (ADRH), tabla 30824 (último publicado: 2024)
                </td>
                <td className="px-3.5 py-3 text-right">
                  <a
                    href="https://www.ine.es/jaxiT3/Tabla.htm?t=30824"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center border-b border-slate-900 font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
                  >
                    INE · 30824
                  </a>
                </td>
              </tr>
              <tr className="hover:bg-[#F8FAFC]">
                <td className="px-3.5 py-3 font-semibold text-slate-950">
                  Tasa de paro por provincia, municipio y sección (2023)
                </td>
                <td className="px-3.5 py-3 text-slate-800">Instituto Nacional de Estadística (INE)</td>
                <td className="px-3.5 py-3 font-mono text-[11px] text-slate-700">
                  Censo Anual de Población 2023 (relación con la actividad), tabla 66595
                </td>
                <td className="px-3.5 py-3 text-right">
                  <a
                    href="https://www.ine.es/jaxiT3/Tabla.htm?t=66595"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center border-b border-slate-900 font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
                  >
                    INE · 66595
                  </a>
                </td>
              </tr>
              <tr className="hover:bg-[#F8FAFC]">
                <td className="px-3.5 py-3 font-semibold text-slate-950">
                  Porcentaje de trabajadores autónomos (2023)
                </td>
                <td className="px-3.5 py-3 text-slate-800">Instituto Nacional de Estadística (INE)</td>
                <td className="px-3.5 py-3 font-mono text-[11px] text-slate-700">
                  Censo Anual de Población 2023 (situación profesional), tabla 70006
                </td>
                <td className="px-3.5 py-3 text-right">
                  <a
                    href="https://www.ine.es/jaxiT3/Tabla.htm?t=70006"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center border-b border-slate-900 font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
                  >
                    INE · 70006
                  </a>
                </td>
              </tr>
              <tr className="hover:bg-[#F8FAFC]">
                <td className="px-3.5 py-3 font-semibold text-slate-950">
                  Mapa de las 52 provincias y delimitación censal (2023)
                </td>
                <td className="px-3.5 py-3 text-slate-800">IGN e Instituto Nacional de Estadística (INE)</td>
                <td className="px-3.5 py-3 font-mono text-[11px] text-slate-700">
                  Contornos provinciales oficiales IGN y Seccionado Censal INE a 01/01/2023 (ETRS89)
                </td>
                <td className="px-3.5 py-3 text-right">
                  <a
                    href="https://www.ine.es/ss/Satellite?L=es_ES&c=Page&cid=1259952026632&p=1259952026632&pagename=ProductosYServicios%2FPYSLayout"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center border-b border-slate-900 font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
                  >
                    Cartografía INE
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
          <strong className="font-semibold text-slate-900">Verificación e integridad:</strong>{' '}
          {has2026
            ? 'las 52 circunscripciones reproducen exactamente los 350 escaños del 29N 2026 (28.290.539 votos válidos provisionales al 99,99%, sin voto CERA) y del escrutinio definitivo 23J 2023 (37.469.458 electores y 24.688.087 votos válidos). '
            : 'la suma de las 52 circunscripciones coincide exactamente con los 350 escaños y los totales nacionales del escrutinio definitivo del 23J (37.469.458 electores y 24.688.087 votos válidos). '}
          Ningún valor socioeconómico censurado por el INE por secreto estadístico se estima ni se rellena
          artificialmente.
        </p>
      </section>

      <div className="grid gap-8 border-t-2 border-slate-950 pt-6 lg:grid-cols-12">
        <section className="lg:col-span-7">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Criterio editorial · Rigor e interpretación
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">Cómo interpretar los datos</h3>
          <div className="mt-4 space-y-4 text-sm leading-relaxed text-slate-800">
            <p>
              <strong className="font-semibold text-slate-950">1. Resultados electorales oficiales:</strong> todos los
              votos, censos, participación y los 350 escaños del Congreso proceden del escrutinio definitivo publicado
              por el Ministerio del Interior (Infoelectoral), incluyendo voto CERA en los totales provinciales.
            </p>
            <p>
              <strong className="font-semibold text-slate-950">2. Análisis territorial (sin falacia ecológica):</strong>{' '}
              los cruces por municipio y sección censal (<code className="font-mono text-xs">CUSEC</code>) relacionan
              el voto del territorio con promedios del INE (renta neta, paro y autónomos). Permiten describir patrones
              geográficos, pero nunca deducir a quién vota un ciudadano concreto.
            </p>
            {hasCis && (
              <p>
                <strong className="font-semibold text-slate-950">3. Encuesta postelectoral (CIS):</strong> los perfiles
                individuales aplican calibración Raking (<code className="font-mono text-xs">rw</code>) y bloquean
                automáticamente cualquier cruce con base inferior a <code className="font-mono text-xs">n &lt; 50</code>.
              </p>
            )}
          </div>
        </section>

        <section className="border-t border-slate-300 pt-5 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Cálculo transparente
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">Fórmulas empleadas</h3>

          <dl className="mt-4 divide-y divide-slate-300 border-y border-slate-300 bg-white">
            <div className="px-4 py-3">
              <dt className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                Reparto de escaños por circunscripción
              </dt>
              <dd className="mt-1 font-mono text-xs font-semibold text-slate-950">
                Ley D&apos;Hondt (barrera legal del 3% sobre voto válido)
              </dd>
            </div>
            <div className="px-4 py-3">
              <dt className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                Regresión lineal ponderada por censo electoral (c_i)
              </dt>
              <dd className="mt-1 font-mono text-xs font-semibold leading-relaxed text-slate-950">
                β₁ = Σ c_i(x_i - x̄_w)(y_i - ȳ_w) / Σ c_i(x_i - x̄_w)² · R²_w = 1 - SS_res,w / SS_tot,w
              </dd>
            </div>
            {hasCis && (
              <div className="px-4 py-3">
                <dt className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  Tamaño efectivo de Kish y margen al 95%
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-slate-950">
                  n_eff = (Σ w_i)² / Σ (w_i²) · ME_95% = 1.96 × √(p·(1 - p) / n_eff)
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section className="border-t border-slate-300 pt-5">
        <button
          type="button"
          onClick={() => setShowTechOps((prev) => !prev)}
          aria-expanded={showTechOps}
          className="inline-flex min-h-[44px] items-center gap-2 border-b border-slate-900 py-1 text-xs font-semibold text-slate-900 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-[34px]"
        >
          <span>{showTechOps ? 'Ocultar documentación técnica de actualización' : 'Ver documentación técnica de actualización'}</span>
          {showTechOps ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {showTechOps && (
          <div className="mt-5 space-y-5">
            <div className="max-w-3xl">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
                Ingesta ETL y despliegue estático
              </p>
              <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
                Flujo de actualización de datos y publicación
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                El despliegue compila únicamente el frontend Vite/React sin ejecutar Python en build. La caché
                revalida <code className="font-mono text-slate-950">/data/manifest.json</code> y versiona los datasets
                automáticamente con <code className="font-mono text-slate-950">?v=manifest.generated_at</code>.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h4 className="font-serif text-base font-bold text-slate-950">
                  Opción A · Actualización directa vía Git
                </h4>
                <p className="mt-1 text-xs text-slate-600">
                  Ejecuta el pipeline oficial sobre los ficheros descargados en{' '}
                  <code className="font-mono text-slate-900">raw_data/</code> y publica{' '}
                  <code className="font-mono text-slate-900">public/data/</code>:
                </p>
                <pre className="mt-2.5 overflow-x-auto border border-slate-300 border-l-2 border-l-slate-950 bg-white p-3.5 font-mono text-[11px] leading-relaxed text-slate-950">
{`python etl/build_official_2023.py --skip-geo
git add public/data && git commit -m "data: actualización oficial" && git push`}
                </pre>
              </div>

              <div>
                <h4 className="font-serif text-base font-bold text-slate-950">
                  Opción B · Almacenamiento externo de datasets
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Para servir los ficheros particionados desde un bucket estático externo, define la variable de entorno
                  al compilar:
                </p>
                <pre className="mt-2.5 overflow-x-auto border border-slate-300 border-l-2 border-l-slate-950 bg-white p-3.5 font-mono text-[11px] leading-relaxed text-slate-950">
{`VITE_DATA_BASE_URL=https://<store>.public.blob.vercel-storage.com/observatorio`}
                </pre>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
