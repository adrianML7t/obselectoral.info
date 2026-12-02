import type { CisAnalysisResult, WeightMode } from '../types/electoral';

interface SampleGuardrailBadgeProps {
  analysis: CisAnalysisResult;
  weightMode: WeightMode;
}

export function SampleGuardrailBadge({ analysis, weightMode }: SampleGuardrailBadgeProps) {
  const { n, nEff, maxMe95Pct, status } = analysis;

  const config =
    status === 'reliable'
      ? {
          surface: 'border-t-2 border-t-[#065F46] border-b border-b-slate-300 bg-white',
          stamp: 'bg-[#065F46] text-white',
          nAccent: 'text-slate-950',
          label: 'Fiable (n ≥ 100)',
          message:
            'Submuestra con tamaño suficiente para publicar estimaciones completas con intervalos de confianza al 95%.',
        }
      : status === 'caution'
        ? {
            surface: 'border-t-2 border-t-[#92400E] border-b border-b-amber-300 bg-[#FFFBEB]',
            stamp: 'bg-[#92400E] text-white',
            nAccent: 'text-[#92400E]',
            label: 'Precaución (50 ≤ n < 100)',
            message:
              'Margen de error elevado por base muestral reducida. Interpreta las diferencias pequeñas entre partidos con cautela.',
          }
        : {
            surface: 'embargo-hatch border-t-2 border-t-[#9F1239] border-b border-b-rose-300 bg-[#FFF1F2]',
            stamp: 'bg-[#9F1239] text-white',
            nAccent: 'text-[#9F1239]',
            label: 'Muestra insuficiente (n < 50)',
            message:
              'Base muestral demasiado pequeña para estimar porcentajes fiables. Visualización bloqueada por defecto; relaja uno o más filtros.',
          };

  return (
    <section
      aria-label="Indicador de fiabilidad muestral"
      data-guardrail-status={status}
      className={`px-4 py-4 sm:px-5 ${config.surface}`}
    >
      <div className="grid gap-5 lg:grid-cols-12 lg:items-center">
        <div className="space-y-1.5 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`inline-block px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${config.stamp}`}>
              {config.label}
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              Pesos: <strong className="text-slate-950">{weightMode === 'rw' ? 'Raking rw' : 'CIS w'}</strong>
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-800">{config.message}</p>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-300 border-t border-slate-300 pt-3 font-mono tabular-nums lg:col-span-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="pr-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Entrevistas (n)
            </span>
            <p className={`mt-0.5 text-xl font-bold sm:text-2xl ${config.nAccent}`}>{n.toLocaleString('es-ES')}</p>
          </div>
          <div className="px-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600">Kish n_eff</span>
            <p className="mt-0.5 text-xl font-bold text-slate-950 sm:text-2xl">{nEff.toFixed(1)}</p>
          </div>
          <div className="pl-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              ± ME 95% (máx.)
            </span>
            <p className="mt-0.5 text-xl font-bold text-slate-950 sm:text-2xl">
              {nEff > 0 ? `±${maxMe95Pct.toFixed(1)} pp` : 'N/D'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
