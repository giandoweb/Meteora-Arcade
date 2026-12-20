import { Trophy, X } from 'lucide-react';
import { LeaderboardEntry, LeaderboardScope } from '../firebase/leaderboard';

interface LeaderboardModalProps {
  open: boolean;
  scope: LeaderboardScope;
  entries: LeaderboardEntry[];
  totalCount: number | null;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  currentPlayerKey: string | null;
  onScopeChange: (scope: LeaderboardScope) => void;
  onLoadMore: () => void;
  onClose: () => void;
  onRetry: () => void;
}

const SCOPE_OPTIONS: ReadonlyArray<{ id: LeaderboardScope; label: string }> = [
  { id: 'top10', label: 'Top 10' },
  { id: 'top100', label: 'Top 100' },
  { id: 'all', label: 'Generale' },
];

export function LeaderboardModal({
  open,
  scope,
  entries,
  totalCount,
  hasMore,
  loading,
  loadingMore,
  error,
  currentPlayerKey,
  onScopeChange,
  onLoadMore,
  onClose,
  onRetry,
}: LeaderboardModalProps) {
  if (!open) return null;

  const footerLabel =
    scope === 'top10'
      ? `Top 10${totalCount !== null && totalCount > 0 ? ` · ${totalCount.toLocaleString('it-IT')} totali` : ''}`
      : scope === 'top100'
      ? `Top 100${totalCount !== null && totalCount > 0 ? ` · ${totalCount.toLocaleString('it-IT')} totali` : ''}`
      : totalCount !== null && totalCount > 0
      ? `${entries.length.toLocaleString('it-IT')} di ${totalCount.toLocaleString('it-IT')} giocatori`
      : `${entries.length.toLocaleString('it-IT')} giocatori`;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#07090D]/78 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
      onClick={onClose}
    >
      <div
        className="animate-overlay-reveal flex max-h-[84vh] w-full max-w-lg flex-col rounded-xl border border-white/12 bg-[#121720] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
            <h2
              id="leaderboard-title"
              className="font-display text-2xl font-bold tracking-[0.06em] text-[#F4F1EA]"
            >
              Classifica
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi classifica"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9C968A] hover:bg-white/5 hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Filter Control: Top 10 | Top 100 | Generale */}
        <div className="border-b border-white/10 px-6 py-3">
          <div
            className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0E14] p-1"
            role="tablist"
            aria-label="Filtra classifica"
          >
            {SCOPE_OPTIONS.map((opt) => {
              const active = scope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onScopeChange(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] cursor-pointer ${
                    active
                      ? 'bg-[#F59E0B] text-[#0B0E14] font-semibold'
                      : 'text-[#B8B2A6] hover:text-[#F4F1EA]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain px-6 py-4"
          style={{ touchAction: 'pan-y' }}
        >
          {loading ? (
            <div className="py-10 text-center text-sm text-[#9C968A]">
              Caricamento classifica...
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm text-[#F87171]">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-[#E5E0D5] hover:border-white/25 hover:bg-white/5 transition-colors cursor-pointer"
              >
                Riprova
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#9C968A]">
              Nessun punteggio registrato. Gioca per entrare in classifica.
            </div>
          ) : (
            <>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-medium tracking-[0.05em] text-[#9C968A]">
                    <th className="w-10 pb-2.5 pr-2">#</th>
                    <th className="pb-2.5 pr-3">Giocatore</th>
                    <th className="w-14 pb-2.5 pr-3 text-right">Liv.</th>
                    <th className="w-24 pb-2.5 text-right">Punti</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {entries.map((entry, idx) => {
                    const isMe = currentPlayerKey === entry.playerKey;
                    const rank = idx + 1;
                    return (
                      <tr
                        key={entry.playerKey}
                        className={isMe ? 'bg-amber-500/[0.08]' : ''}
                      >
                        <td
                          className={`py-2.5 pr-2 font-mono text-xs tabular-nums ${
                            rank === 1
                              ? 'font-semibold text-[#FDE047]'
                              : rank <= 3
                              ? 'font-semibold text-[#E5E0D5]'
                              : 'text-[#8E897E]'
                          }`}
                        >
                          {rank}
                        </td>
                        <td
                          className={`max-w-[180px] truncate py-2.5 pr-3 font-medium ${
                            isMe ? 'text-[#FDE68A]' : 'text-[#F4F1EA]'
                          }`}
                        >
                          {entry.displayName}
                          {isMe && (
                            <span className="ml-2 font-mono text-[11px] font-normal text-[#F59E0B]">
                              (tu)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-xs text-[#9C968A] tabular-nums">
                          {entry.bestLevel}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold text-[#F4F1EA] tabular-nums">
                          {entry.bestScore.toLocaleString('it-IT')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {scope === 'all' && hasMore && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={onLoadMore}
                    className="rounded-lg border border-white/12 px-5 py-2 text-xs font-medium text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {loadingMore ? 'Caricamento...' : 'Carica altri giocatori'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-3">
          <span className="font-mono text-[11px] text-[#8E897E] tabular-nums">
            {footerLabel}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-1.5 text-xs font-medium text-[#E5E0D5] hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
