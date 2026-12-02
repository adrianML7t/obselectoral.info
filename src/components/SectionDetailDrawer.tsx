import { useEffect } from 'react';
import { X } from 'lucide-react';
import { INE_VARIABLES, PARTIES, PARTY_LIST } from '../constants/parties';
import { getPartySharePct } from '../lib/stats';
import type { ElectionYear, IneVariableKey, MunicipalRecord, SectionRecord } from '../types/electoral';

interface SectionDetailDrawerProps {
  record: SectionRecord | MunicipalRecord | null;
  comparisonRecord?: SectionRecord | MunicipalRecord;
  activeYear: ElectionYear;
  onClose: () => void;
}

const INE_DISPLAY_ORDER: IneVariableKey[] = [
  'net_income_person',
  'net_income_household',
  'pct_age_18_29',
  'pct_age_65_plus',
  'pct_higher_ed',
  'pct_self_employed',
  'pct_unemployed',
  'pct_female',
];

export function SectionDetailDrawer({
  record,
  comparisonRecord,
  activeYear,
  onClose,
}: SectionDetailDrawerProps) {
  useEffect(() => {
    if (!record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [record, onClose]);

  if (!record) return null;

  const isSection = 'cusec' in record;
  const codeLabel = isSection ? `CUSEC ${record.cusec}` : `CUMUN ${record.cumun}`;
  const flipped = comparisonRecord && comparisonRecord.winner !== record.winner;

  const partyRows = PARTY_LIST.map((party) => {
    const votes = record.votes[party] ?? 0;
    const pct = getPartySharePct(record.votes, record.valid_votes, party);
    const compPct = comparisonRecord
      ? getPartySharePct(comparisonRecord.votes, comparisonRecord.valid_votes, party)
      : null;
    const delta = compPct == null ? null : activeYear === '2026' ? pct - compPct : compPct - pct;
    return { party, votes, pct, compPct, delta };
  })
    .filter((row) => row.votes > 0 || (row.compPct != null && row.compPct > 0.5))
    .sort((a, b) => {
      if (a.party === 'OTROS') return 1;
      if (b.party === 'OTROS') return -1;
      return b.pct - a.pct;
    });

  const turnoutDelta =
    comparisonRecord != null
      ? activeYear === '2026'
        ? record.turnout_pct - comparisonRecord.turnout_pct
        : comparisonRecord.turnout_pct - record.turnout_pct
      : null;

  return (
    <section
      id="territorial-detail-panel"
      role="dialog"
      aria-label={`Detalle territorial de ${record.municipality}`}
      className="border-t-2 border-t-slate-950 border-x border-b border-slate-300 bg-white"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
            {isSection ? 'Ficha de sección censal' : 'Ficha municipal'} · {codeLabel}
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold leading-tight text-slate-950 sm:text-2xl">
            {record.municipality}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            {record.province} · {record.ccaa}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center border border-slate-300 text-slate-700 transition-colors hover:border-slate-950 hover:bg-slate-100 hover:text-slate-950"
          aria-label="Cerrar panel de detalle"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        {flipped && comparisonRecord && (
          <div className="flex items-center justify-between border-y border-amber-400 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            <span className="font-semibold">Vuelco de ganador (23J a 29N)</span>
            <span className="font-mono font-bold">
              {PARTIES[activeYear === '2026' ? comparisonRecord.winner : record.winner].shortName} →{' '}
              {PARTIES[activeYear === '2026' ? record.winner : comparisonRecord.winner].shortName}
            </span>
          </div>
        )}

        <div className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 py-2.5">
          <div className="pr-2">
            <p className="font-mono text-[10px] uppercase text-slate-600">Censo</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums sm:text-base">
              {record.census.toLocaleString('es-ES')}
            </p>
          </div>
          <div className="px-2.5">
            <p className="font-mono text-[10px] uppercase text-slate-600">Votos válidos</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums sm:text-base">
              {record.valid_votes.toLocaleString('es-ES')}
            </p>
          </div>
          <div className="pl-2.5">
            <p className="font-mono text-[10px] uppercase text-slate-600">Participación</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-950 tabular-nums sm:text-base">
              {record.turnout_pct.toFixed(1)}%
            </p>
            {turnoutDelta != null && (
              <p
                className={`font-mono text-[10px] font-semibold tabular-nums ${
                  turnoutDelta >= 0 ? 'text-emerald-800' : 'text-rose-800'
                }`}
              >
                {turnoutDelta >= 0 ? '+' : ''}
                {turnoutDelta.toFixed(1)} pp
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="mb-2.5 flex items-baseline justify-between border-b border-slate-900 pb-1">
              <h4 className="font-serif text-sm font-bold text-slate-950 sm:text-base">
                Reparto de voto ({activeYear === '2026' ? '29N 2026' : '23J 2023'})
              </h4>
              {comparisonRecord && (
                <span className="font-mono text-[10px] uppercase text-slate-600">Δ 29N vs 23J</span>
              )}
            </div>

            <div className="space-y-2">
              {partyRows.map((row) => (
                <div key={row.party}>
                  <div className="mb-0.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0"
                        style={{ backgroundColor: PARTIES[row.party].color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-slate-900">{PARTIES[row.party].name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                      <span className="hidden text-[11px] text-slate-600 sm:inline">
                        {row.votes.toLocaleString('es-ES')}
                      </span>
                      <span className="w-11 text-right font-bold text-slate-950">{row.pct.toFixed(1)}%</span>
                      {row.delta != null && (
                        <span
                          className={`w-11 text-right text-[11px] font-semibold ${
                            row.delta > 0.1
                              ? 'text-emerald-800'
                              : row.delta < -0.1
                                ? 'text-rose-800'
                                : 'text-slate-600'
                          }`}
                        >
                          {row.delta >= 0 ? '+' : ''}
                          {row.delta.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100">
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{
                        width: `${Math.min(100, row.pct)}%`,
                        backgroundColor: PARTIES[row.party].color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <h4 className="mb-2 border-b border-slate-900 pb-1 font-serif text-sm font-bold text-slate-950 sm:text-base">
              Perfil socioeconómico (INE)
            </h4>
            <dl className="divide-y divide-slate-200 border-b border-slate-200">
              {INE_DISPLAY_ORDER.filter((key) => record.ine[key] != null).map((key) => {
                const meta = INE_VARIABLES[key];
                return (
                  <div key={key} className="flex items-baseline justify-between gap-2 py-1.5 text-xs">
                    <dt className="text-slate-700">{meta.label}</dt>
                    <dd className="shrink-0 font-mono font-semibold text-slate-950 tabular-nums">
                      {meta.format(record.ine[key])}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
