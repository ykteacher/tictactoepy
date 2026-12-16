import type { KeyboardEvent } from 'react';

export type CellValue = 'X' | 'O' | null;

interface GameBoardProps {
  board: CellValue[];
  winningLine: number[] | null;
  lastMoveIndex: number | null;
  hintIndex: number | null;
  evalScores: Record<string, number> | null;
  showEval: boolean;
  currentTurn: 'X' | 'O';
  disabled: boolean;
  isGameOver: boolean;
  onCellClick: (index: number) => void;
}

function XMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M16 16L48 48M48 16L16 48"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function OMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="32"
        r="17"
        stroke="currentColor"
        strokeWidth="6.5"
      />
    </svg>
  );
}

export function GameBoard({
  board,
  winningLine,
  lastMoveIndex,
  hintIndex,
  evalScores,
  showEval,
  currentTurn,
  disabled,
  isGameOver,
  onCellClick,
}: GameBoardProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const row = Math.floor(index / 3);
    const col = index % 3;
    let targetIndex: number | null = null;

    if (e.key === 'ArrowRight') targetIndex = row * 3 + ((col + 1) % 3);
    else if (e.key === 'ArrowLeft') targetIndex = row * 3 + ((col + 2) % 3);
    else if (e.key === 'ArrowDown') targetIndex = ((row + 1) % 3) * 3 + col;
    else if (e.key === 'ArrowUp') targetIndex = ((row + 2) % 3) * 3 + col;

    if (targetIndex !== null) {
      e.preventDefault();
      const nextBtn = document.querySelector<HTMLButtonElement>(`[data-board-cell="${targetIndex}"]`);
      nextBtn?.focus();
    }
  };

  return (
    <div
      className="grid grid-cols-3 gap-2.5 sm:gap-3 bg-slate-200/80 p-2.5 sm:p-3 rounded-2xl border border-slate-200"
      role="grid"
      aria-label="3x3 XOX oyun tahtası"
    >
      {board.map((cell, index) => {
        const isWinningCell = winningLine?.includes(index) ?? false;
        const isLastMove = lastMoveIndex === index;
        const isHint = hintIndex === index && cell === null;
        const canPlay = cell === null && !disabled && !isGameOver;
        const evalValue = evalScores ? evalScores[String(index)] : undefined;

        let cellBg = 'bg-white';
        let cellBorder = 'border-slate-200/90';
        if (isWinningCell) {
          cellBg = cell === 'X' ? 'bg-blue-50' : 'bg-amber-50';
          cellBorder = cell === 'X' ? 'border-blue-400' : 'border-amber-400';
        } else if (isHint) {
          cellBg = 'bg-emerald-50/70';
          cellBorder = 'border-emerald-400';
        } else if (canPlay) {
          cellBg = 'bg-white hover:bg-slate-50';
        } else if (isGameOver && !isWinningCell) {
          cellBg = 'bg-slate-50/70';
        }

        return (
          <button
            key={index}
            type="button"
            data-board-cell={index}
            disabled={!canPlay}
            onClick={() => onCellClick(index)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            aria-label={`Kare ${index}${cell ? `, ${cell} ile dolu` : ', boş'}`}
            className={`group relative aspect-square min-h-[88px] sm:min-h-[108px] rounded-xl border ${cellBg} ${cellBorder} flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
              canPlay ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'
            }`}
          >
            {/* Subtle square index coordinate in top-left */}
            <span className="absolute top-2 left-2.5 font-mono text-[11px] tabular-nums text-slate-400 select-none">
              {index}
            </span>

            {/* Last move indicator */}
            {isLastMove && !isWinningCell && (
              <span
                className="absolute top-2.5 right-2.5 text-[10px] font-mono text-slate-400 select-none"
                title="Son hamle"
              >
                son
              </span>
            )}

            {/* Python evaluation score overlay on empty squares */}
            {showEval && cell === null && evalValue !== undefined && (
              <span
                className={`absolute bottom-2 right-2.5 font-mono text-[11px] font-medium tabular-nums select-none ${
                  evalValue > 0
                    ? 'text-emerald-700'
                    : evalValue < 0
                    ? 'text-rose-600'
                    : 'text-slate-500'
                }`}
              >
                {evalValue > 0 ? `+${evalValue}` : evalValue}
              </span>
            )}

            {/* Hint label */}
            {isHint && (
              <span className="absolute bottom-2 left-2.5 font-mono text-[11px] font-medium text-emerald-700 select-none">
                ipucu
              </span>
            )}

            {/* Played mark */}
            {cell === 'X' && (
              <XMark
                className={`w-12 h-12 sm:w-14 sm:h-14 animate-mark-in ${
                  isWinningCell ? 'text-blue-700' : 'text-blue-600'
                }`}
              />
            )}
            {cell === 'O' && (
              <OMark
                className={`w-12 h-12 sm:w-14 sm:h-14 animate-mark-in ${
                  isWinningCell ? 'text-amber-700' : 'text-amber-600'
                }`}
              />
            )}

            {/* Subtle hover preview on empty playable square */}
            {canPlay && (
              <span className="opacity-0 group-hover:opacity-20 transition-opacity duration-150 pointer-events-none">
                {currentTurn === 'X' ? (
                  <XMark className="w-12 h-12 sm:w-14 sm:h-14 text-blue-600" />
                ) : (
                  <OMark className="w-12 h-12 sm:w-14 sm:h-14 text-amber-600" />
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
