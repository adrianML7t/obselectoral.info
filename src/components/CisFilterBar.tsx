import { useState } from 'react';
import type { CisDimensionKey, CisFilters, CisMetaData, WeightMode } from '../types/electoral';

interface CisFilterBarProps {
  meta: CisMetaData;
  filters: CisFilters;
  onFilterChange: (dim: CisDimensionKey, value: string) => void;
  onClearFilters: () => void;
  weightMode: WeightMode;
  onWeightModeChange: (mode: WeightMode) => void;
  includeAbstention: boolean;
  onIncludeAbstentionChange: (val: boolean) => void;
}

const DIMENSION_ORDER: CisDimensionKey[] = ['sex', 'age', 'edu', 'lab', 'cls', 'ccaa'];

export function CisFilterBar({
  meta,
  filters,
  onFilterChange,
  onClearFilters,
  weightMode,
  onWeightModeChange,
  includeAbstention,
  onIncludeAbstentionChange,
}: CisFilterBarProps) {
  const [showRakingHelp, setShowRakingHelp] = useState(false);
  const activeCount = Object.values(filters).filter(Boolean).length;

  return (
    <section aria-label="Filtros demográficos y ponderación muestral" className="border-y border-slate-300 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="font-serif text-base font-bold text-slate-950">Segmentación demográfica combinable</h3>
          {activeCount > 0 && (
            <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
              {activeCount} {activeCount === 1 ? 'filtro activo' : 'filtros activos'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-medium text-slate-800 sm:min-h-[34px]">
            <input
              type="checkbox"
              checked={includeAbstention}
              onChange={(e) => onIncludeAbstentionChange(e.target.checked)}
              className="h-4 w-4 accent-slate-950"
            />
            <span>Incluir abstención</span>
          </label>

          <button
            type="button"
            onClick={onClearFilters}
            disabled={activeCount === 0}
            className="inline-flex min-h-[44px] items-center border border-slate-900 bg-white px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-slate-100 active:bg-slate-200 disabled:border-slate-300 disabled:text-slate-500 disabled:hover:bg-white sm:min-h-[34px]"
          >
            Limpiar filtros
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-px border border-slate-300 bg-slate-300 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
        {DIMENSION_ORDER.map((dimKey) => {
          const dim = meta.dimensions[dimKey];
          const val = filters[dimKey] ?? '';
          return (
            <label
              key={dimKey}
              className={`flex min-h-[58px] flex-col justify-center bg-white px-3 py-2 transition-colors focus-within:relative focus-within:z-10 focus-within:outline focus-within:outline-2 focus-within:outline-offset-[-2px] focus-within:outline-slate-950 ${
                val ? 'border-t-2 border-t-[#B91C1C] bg-[#F8FAFC]' : ''
              }`}
            >
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                {dim.label}
              </span>
              <select
                aria-label={dim.label}
                value={val}
                onChange={(e) => onFilterChange(dimKey, e.target.value)}
                className="mt-1 bg-transparent text-xs font-semibold text-slate-950 focus:outline-none"
              >
                <option value="">Todos</option>
                {dim.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>

      <div className="mt-3.5 flex flex-col gap-3 border-t border-slate-200 pt-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-700">
            Calibración muestral
          </span>
          <button
            type="button"
            onClick={() => setShowRakingHelp((prev) => !prev)}
            aria-expanded={showRakingHelp}
            className="inline-flex min-h-[44px] items-center border-b border-slate-900 py-0.5 text-xs font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-[30px]"
          >
            {showRakingHelp ? 'Ocultar explicación' : '¿Qué cambia con Raking?'}
          </button>
        </div>

        <div
          className="inline-flex flex-wrap border border-slate-900 bg-white text-xs"
          role="group"
          aria-label="Modo de ponderación muestral"
        >
          <button
            type="button"
            aria-pressed={weightMode === 'w'}
            onClick={() => onWeightModeChange('w')}
            className={`min-h-[44px] px-3 py-1.5 font-semibold transition-colors sm:min-h-[34px] ${
              weightMode === 'w'
                ? 'bg-slate-950 text-white'
                : 'bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200'
            }`}
          >
            Ponderación CIS original (w)
          </button>
          <button
            type="button"
            aria-pressed={weightMode === 'rw'}
            onClick={() => onWeightModeChange('rw')}
            className={`min-h-[44px] border-t border-slate-300 px-3 py-1.5 font-semibold transition-colors sm:min-h-[34px] sm:border-l sm:border-t-0 ${
              weightMode === 'rw'
                ? 'bg-slate-950 text-white'
                : 'bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200'
            }`}
          >
            Calibrado al escrutinio (Raking rw)
          </button>
        </div>
      </div>

      {showRakingHelp && (
        <p className="mt-3 border-t border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
          La ponderación original del CIS (<code className="font-mono text-slate-950">w</code>) ajusta cuotas
          sociodemográficas pero suele infrarrepresentar la abstención. La calibración Raking IPF (
          <code className="font-mono text-slate-950">rw</code>) repondera las entrevistas al escrutinio oficial por
          partido y abstención recortando pesos extremos en{' '}
          <code className="font-mono text-slate-950">[0.2, 5.0]</code>, lo que también recalcula el tamaño efectivo de
          Kish (<code className="font-mono text-slate-950">n_eff</code>).
        </p>
      )}
    </section>
  );
}
