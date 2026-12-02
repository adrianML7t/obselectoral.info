import type { KeyboardEvent } from 'react';
import { Lock } from 'lucide-react';
import type { ElectionMode, ManifestData, PhaseMode, ViewTab } from '../types/electoral';

interface HeaderProps {
  activeTab: ViewTab;
  onTabChange: (tab: ViewTab) => void;
  electionMode: ElectionMode;
  onElectionModeChange: (mode: ElectionMode) => void;
  phaseMode: PhaseMode;
  onPhaseModeChange: (phase: PhaseMode) => void;
  manifest: ManifestData | null;
}

const BASE_TABS: Array<{ id: ViewTab; label: string; shortLabel: string }> = [
  { id: 'provinces', label: 'Mapa de España', shortLabel: 'Mapa España' },
  { id: 'territorial', label: 'Voto por situación', shortLabel: 'Voto por situación' },
  { id: 'abstention', label: 'Abstención y Blanco', shortLabel: 'Abstención' },
  { id: 'demographic', label: 'Demografía del Votante (CIS)', shortLabel: 'Demografía CIS' },
  { id: 'methodology', label: 'Fuentes y Metodología', shortLabel: 'Metodología' },
];

const ELECTION_OPTIONS: Array<{ id: ElectionMode; label: string; shortLabel: string }> = [
  { id: '2026', label: '29N 2026', shortLabel: '29N' },
  { id: '2023', label: '23J 2023', shortLabel: '23J' },
  { id: 'compare', label: '29N vs 23J', shortLabel: '29N vs 23J' },
];

const PHASE_OPTIONS: Array<{ id: PhaseMode; label: string; hint: string }> = [
  {
    id: 'noche_29n',
    label: 'Fase 1: Noche 29N',
    hint: 'Escrutinio municipal 29N + histórico 23J completo',
  },
  {
    id: 'post_infoelectoral',
    label: 'Fase 2: Infoelectoral + INE',
    hint: 'Secciones censales 29N activas; CIS 29N pendiente',
  },
  {
    id: 'post_cis',
    label: 'Fase 3: CIS Postelectoral',
    hint: 'Todas las capas 29N y 23J activas',
  },
];

export function Header({
  activeTab,
  onTabChange,
  electionMode,
  onElectionModeChange,
  phaseMode,
  onPhaseModeChange,
  manifest,
}: HeaderProps) {
  const has2026 = Boolean(manifest?.elections['2026'].municipal_ready);
  const hasCis = Boolean(manifest?.elections['2023'].cis_ready || manifest?.elections['2026'].cis_ready);
  const visibleElections = has2026 ? ELECTION_OPTIONS : ELECTION_OPTIONS.filter((opt) => opt.id === '2023');
  const visibleTabs = BASE_TABS.filter((tab) => tab.id !== 'demographic' || hasCis || manifest == null).map(
    (tab, idx) => ({
      ...tab,
      num: String(idx + 1).padStart(2, '0'),
    }),
  );

  const isTabDisabled = (tabId: ViewTab) =>
    electionMode === 'compare' && tabId !== 'provinces' && tabId !== 'methodology';

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    for (let offset = 1; offset <= visibleTabs.length; offset += 1) {
      const candidate = visibleTabs[(index + step * offset + visibleTabs.length) % visibleTabs.length];
      if (!isTabDisabled(candidate.id)) {
        onTabChange(candidate.id);
        break;
      }
    }
  };

  return (
    <header className="bg-white lg:sticky lg:top-0 lg:z-30">
      <div className="bg-slate-950 text-slate-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1 text-[11px] sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 font-mono tracking-tight">
            <span className="font-semibold text-white">
              {has2026 ? 'ESPAÑA · GENERALES 29N / 23J' : 'ESPAÑA · CONGRESO 23J 2023 · INFOELECTORAL (OFICIAL)'}
            </span>
            {manifest?.is_demo_data && (
              <span
                className="border-l border-slate-700 pl-3 font-semibold text-amber-200"
                title="Dataset sintético determinista preprocesado para demostración y verificación"
              >
                EDICIÓN DEMO (DATOS SINTÉTICOS)
              </span>
            )}
          </div>

          {manifest?.is_demo_data ? (
            <label className="inline-flex min-h-[44px] items-center gap-2 font-mono text-[11px] text-slate-200 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-white sm:min-h-[32px]">
              <span>Fase:</span>
              <select
                aria-label="Fase de disponibilidad de datos"
                value={phaseMode}
                onChange={(e) => onPhaseModeChange(e.target.value as PhaseMode)}
                className="min-h-[36px] border-b border-slate-500 bg-slate-950 py-0.5 pr-1 font-sans text-xs font-medium text-white focus:border-white focus:outline-none sm:min-h-0"
              >
                {PHASE_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id} title={p.hint} className="bg-slate-950 text-white">
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="py-1 font-mono text-[11px] text-slate-300">
              {has2026
                ? '29N 2026 (Provisional 99,99%) · 23J 2023 (Definitivo) · 350 escaños'
                : 'Escrutinio definitivo · 52 provincias · 350 escaños'}
            </span>
          )}
        </div>
      </div>

      <div className="border-b border-slate-300">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 py-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="font-serif text-[clamp(1.65rem,3vw,2.1rem)] font-bold leading-none tracking-tight text-slate-950">
                {has2026 ? 'Observatorio Electoral 29N' : 'Observatorio Electoral España · 23J'}
              </h1>
              <p className="mt-1.5 text-xs text-slate-600 sm:text-[13px]">
                {hasCis
                  ? 'Escrutinio oficial de Infoelectoral, indicadores censales del INE y microdatos postelectorales del CIS'
                  : 'Resultados oficiales de Infoelectoral e indicadores socioeconómicos del INE (2023)'}
              </p>
            </div>

            {visibleElections.length > 1 && (
              <div id="tour-elections" className="inline-flex w-fit self-start items-center gap-2.5 lg:self-auto">
                <span className="hidden font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:inline">
                  Convocatoria
                </span>
                <div
                  className="inline-flex border border-slate-900 bg-white"
                  role="group"
                  aria-label="Selector de convocatoria electoral"
                >
                  {visibleElections.map((opt, idx) => {
                    const active = electionMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onElectionModeChange(opt.id)}
                        className={`min-h-[44px] px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[36px] sm:px-3 ${
                          idx > 0 ? 'border-l border-slate-300' : ''
                        } ${
                          active
                            ? 'bg-slate-950 text-white'
                            : 'bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200'
                        }`}
                      >
                        <span className="hidden sm:inline">{opt.label}</span>
                        <span className="sm:hidden">{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <nav aria-label="Vistas del observatorio">
            <div className="editorial-double-rule -mb-px flex gap-5 overflow-x-auto pt-1" role="tablist">
              {visibleTabs.map((tab, idx) => {
                const active = activeTab === tab.id;
                const disabled = isTabDisabled(tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={active}
                    aria-disabled={disabled}
                    disabled={disabled}
                    title={disabled ? 'Disponible al seleccionar 29N 2026 o 23J 2023' : undefined}
                    onClick={() => {
                      if (!disabled) onTabChange(tab.id);
                    }}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 border-b-[3px] px-0.5 py-2.5 text-sm transition-colors ${
                      disabled
                        ? 'cursor-not-allowed border-transparent font-medium text-slate-400 opacity-60'
                        : active
                          ? 'border-[#B91C1C] font-bold text-slate-950'
                          : 'border-transparent font-medium text-slate-600 hover:border-slate-400 hover:text-slate-950'
                    }`}
                  >
                    <span
                      className={`font-mono text-[11px] ${
                        disabled ? 'text-slate-400' : active ? 'font-bold text-[#B91C1C]' : 'text-slate-600'
                      }`}
                      aria-hidden="true"
                    >
                      {tab.num}
                    </span>
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    {disabled && <Lock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}
