import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface MethodologicalBannerProps {
  variant: 'ecological' | 'survey';
  onOpenDemographic?: () => void;
}

export function MethodologicalBanner({ variant, onOpenDemographic }: MethodologicalBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (variant === 'ecological') {
    return (
      <section
        aria-label="Aviso metodológico sobre análisis territorial ecológico"
        className="border-y border-slate-300 bg-white px-4 py-3"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-4xl text-xs leading-relaxed text-slate-700">
            <span className="mr-2 font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
              Cómo leer estos datos
            </span>
            <strong className="font-semibold text-slate-950">
              Lectura territorial agregada (no individual):
            </strong>{' '}
            compara el resultado electoral oficial con promedios del barrio o municipio (INE). Indica cómo varía el
            voto según el perfil medio del territorio, nunca el voto individual de un vecino.
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 self-start border-b border-slate-900 py-1 text-xs font-semibold text-slate-900 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-[34px]"
            aria-expanded={expanded}
          >
            <span>{expanded ? 'Ocultar nota' : 'Leer nota técnica'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {expanded && (
          <div className="mt-3 grid gap-4 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-700 sm:grid-cols-2">
            <p>
              <strong className="font-semibold text-slate-950">Cruce por código CUSEC (10 dígitos):</strong> cada mesa
              electoral de Infoelectoral se agrega a su sección censal (<code className="font-mono">PP+MMM+DD+SSS</code>)
              y se enlaza por clave exacta con la renta neta (ADRH) y pirámide censal del INE.
            </p>
            <p>
              <strong className="font-semibold text-slate-950">¿Buscas voto individual por edad, sexo o empleo?</strong>{' '}
              {onOpenDemographic ? (
                <>
                  Abre la vista{' '}
                  <button
                    type="button"
                    onClick={onOpenDemographic}
                    className="inline font-semibold text-slate-950 underline decoration-[#B91C1C] underline-offset-2 hover:text-[#B91C1C]"
                  >
                    03 · Demografía del Votante (CIS)
                  </button>
                  , calculada sobre microdatos individuales con intervalos de confianza y semáforos muestrales.
                </>
              ) : (
                <>
                  El voto secreto impide inferir el comportamiento individual a partir de datos por barrio; ese análisis
                  requiere microdatos de encuesta postelectoral (CIS).
                </>
              )}
            </p>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Aviso metodológico sobre microdatos CIS"
      className="border-y border-slate-300 bg-white px-4 py-3"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-4xl text-xs leading-relaxed text-slate-700">
          <span className="mr-2 font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
            Nota metodológica · Rigor muestral
          </span>
          <strong className="font-semibold text-slate-950">Estimación sobre entrevistas individuales (CIS):</strong>{' '}
          los porcentajes e intervalos al 95% se recalculan en tiempo real usando el tamaño efectivo de Kish (
          <span className="font-mono">n_eff</span>). Si al combinar filtros la base cae por debajo de{' '}
          <strong className="font-semibold text-slate-950">n &lt; 50</strong>, los resultados quedan bloqueados por
          defecto para evitar sobreinterpretar ruido muestral.
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 self-start border-b border-slate-900 py-1 text-xs font-semibold text-slate-900 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-[34px]"
          aria-expanded={expanded}
        >
          <span>{expanded ? 'Ocultar nota' : 'Leer nota técnica'}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 grid gap-4 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-700 sm:grid-cols-2">
          <p>
            <strong className="font-semibold text-slate-950">Ponderación CIS (w) frente a Raking (rw):</strong> las
            encuestas postelectorales suelen subdeclarar la abstención. La calibración IPF (
            <code className="font-mono">rw</code>) repondera al escrutinio real recortando pesos extremos en{' '}
            <code className="font-mono">[0.2, 5.0]</code>.
          </p>
          <p>
            <strong className="font-semibold text-slate-950">Umbrales estrictos de publicación:</strong> Fiable (
            <code className="font-mono">n ≥ 100</code>), Precaución (<code className="font-mono">50 ≤ n &lt; 100</code>)
            y Bloqueado por defecto (<code className="font-mono">n &lt; 50</code>).
          </p>
        </div>
      )}
    </section>
  );
}
