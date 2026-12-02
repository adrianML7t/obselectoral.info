import type { PhaseMode } from '../types/electoral';

interface PhaseUnavailableStateProps {
  title: string;
  description: string;
  calendarNote: string;
  onSwitchTo2023: () => void;
  nextPhase?: {
    phase: PhaseMode;
    label: string;
  };
  onSimulateNextPhase?: (phase: PhaseMode) => void;
  isDemoData?: boolean;
}

export function PhaseUnavailableState({
  title,
  description,
  calendarNote,
  onSwitchTo2023,
  nextPhase,
  onSimulateNextPhase,
  isDemoData,
}: PhaseUnavailableStateProps) {
  return (
    <section className="my-6 border-t-2 border-t-slate-950 border-b border-b-slate-300 bg-white px-5 py-7 sm:px-8">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
          Capa pendiente de publicación oficial
        </p>

        <h2 className="mt-2 font-serif text-2xl font-bold leading-snug text-slate-950 sm:text-[26px]">{title}</h2>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{description}</p>

        <p className="mt-4 border-l-2 border-slate-400 pl-3.5 text-xs leading-relaxed text-slate-600">
          <strong className="font-semibold text-slate-900">Calendario previsto:</strong> {calendarNote}
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={onSwitchTo2023}
            className="inline-flex min-h-[44px] items-center justify-center bg-slate-950 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-slate-800 active:bg-black"
          >
            Explorar histórico completo 23J 2023
          </button>

          {isDemoData && nextPhase && onSimulateNextPhase && (
            <button
              type="button"
              onClick={() => onSimulateNextPhase(nextPhase.phase)}
              className="inline-flex min-h-[44px] items-center justify-center border border-slate-900 bg-white px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-slate-100 active:bg-slate-200"
            >
              Simular {nextPhase.label}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
