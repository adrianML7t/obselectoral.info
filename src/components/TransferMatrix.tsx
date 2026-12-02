import { PARTIES } from '../constants/parties';
import type { CisPartyCode, TransferMatrixRow } from '../types/electoral';

interface TransferMatrixProps {
  rows: TransferMatrixRow[];
  fromLabel: string;
  toLabel: string;
}

function cellStyling(pct: number, isDiagonal: boolean): { bg: string; fg: string } {
  if (pct < 0.5) return { bg: 'transparent', fg: '#475569' };
  if (isDiagonal) {
    if (pct >= 50) return { bg: '#0F172A', fg: '#FFFFFF' };
    if (pct >= 30) return { bg: '#334155', fg: '#FFFFFF' };
    return { bg: '#CBD5E1', fg: '#0F172A' };
  }
  if (pct >= 25) return { bg: '#075985', fg: '#FFFFFF' };
  if (pct >= 12) return { bg: '#BAE6FD', fg: '#0F172A' };
  if (pct >= 5) return { bg: '#E0F2FE', fg: '#0F172A' };
  return { bg: '#F8FAFC', fg: '#334155' };
}

export function TransferMatrix({ rows, fromLabel, toLabel }: TransferMatrixProps) {
  const activeColumns: CisPartyCode[] = rows.map((r) => r.fromParty);
  const columns: CisPartyCode[] =
    activeColumns.length > 0 ? activeColumns : ['PP', 'PSOE', 'VOX', 'SUMAR', 'OTROS', 'ABST'];

  return (
    <section className="border-t-2 border-slate-950 pt-5">
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Tabla 01 · Flujos de electorado ({fromLabel} → {toLabel})
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
            Matriz de transferencia de voto
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Porcentaje por fila (cada fila suma 100%). La diagonal en tinta oscura marca la fidelidad; las filas con{' '}
            <span className="font-mono text-slate-950">n &lt; 50</span> se señalan por baja fiabilidad.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 bg-slate-950" aria-hidden="true" />
            Fidelidad (diagonal)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 border border-sky-400 bg-sky-200" aria-hidden="true" />
            Fuga / transferencia
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="border-y border-slate-300 bg-white px-6 py-10 text-center text-xs text-slate-700">
          No hay entrevistas disponibles para calcular la matriz con los filtros actuales. Limpia algún filtro para
          recuperar los flujos de transferencia.
        </div>
      ) : (
        <div className="overflow-x-auto border-y border-slate-300 bg-white p-3 sm:p-4">
          <table className="w-full min-w-[680px] border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th className="border-b border-slate-900 px-2 py-2 text-left font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                  Origen {fromLabel} ↓ / Destino {toLabel} →
                </th>
                {columns.map((col) => (
                  <th key={col} className="border-b border-slate-900 px-1.5 py-2 text-center font-semibold text-slate-900">
                    <div className="flex flex-col items-center gap-1">
                      <span
                        className="h-1.5 w-5"
                        style={{ backgroundColor: PARTIES[col].color }}
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[11px]">{PARTIES[col].shortName}</span>
                    </div>
                  </th>
                ))}
                <th className="border-b border-slate-900 px-2 py-2 text-right font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                  Base n
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const lowBase = row.status === 'insufficient';
                const cautionBase = row.status === 'caution';
                return (
                  <tr key={row.fromParty} className={lowBase ? 'opacity-80' : ''}>
                    <th scope="row" className="whitespace-nowrap px-2 py-1.5 text-left font-semibold text-slate-950">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0"
                          style={{ backgroundColor: PARTIES[row.fromParty].color }}
                          aria-hidden="true"
                        />
                        <span>{PARTIES[row.fromParty].shortName}</span>
                        {lowBase && (
                          <span
                            className="border border-[#9F1239] bg-[#FFF1F2] px-1 py-0.5 font-mono text-[10px] font-bold text-[#9F1239]"
                            title={`Fila con base insuficiente (n=${row.n} < 50)`}
                          >
                            n&lt;50
                          </span>
                        )}
                        {cautionBase && (
                          <span
                            className="border border-[#92400E] bg-[#FFFBEB] px-1 py-0.5 font-mono text-[10px] font-bold text-[#92400E]"
                            title={`Fila con margen elevado (n=${row.n})`}
                          >
                            n&lt;100
                          </span>
                        )}
                      </div>
                    </th>

                    {columns.map((col) => {
                      const pct = row.cells[col] ?? 0;
                      const isDiag = col === row.fromParty;
                      const { bg, fg } = cellStyling(pct, isDiag);
                      return (
                        <td
                          key={col}
                          className={`px-1.5 py-2 text-center font-mono text-[11px] tabular-nums ${
                            isDiag ? 'font-bold outline outline-1 outline-slate-950/30' : 'font-medium'
                          }`}
                          style={{ backgroundColor: bg, color: fg }}
                          title={`${PARTIES[row.fromParty].name} (${fromLabel}) → ${PARTIES[col].name} (${toLabel}): ${pct.toFixed(1)}%`}
                        >
                          {pct >= 0.5 ? `${pct.toFixed(1)}%` : '·'}
                        </td>
                      );
                    })}

                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono text-[11px] text-slate-700 tabular-nums">
                      n={row.n}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
