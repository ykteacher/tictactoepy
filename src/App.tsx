import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Cpu,
  Equal,
  Eye,
  Lightbulb,
  RotateCcw,
  Undo2,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameBoard } from './components/GameBoard';
import type { CellValue } from './components/GameBoard';
import { PythonWorkspace } from './components/PythonWorkspace';
import type { ConsoleEntry } from './components/PythonWorkspace';
import { PYTHON_PRESETS } from './data/pythonPresets';
import type { PythonPreset } from './data/pythonPresets';
import { playDrawSound, playMoveSound, playWinSound } from './utils/sound';

type GameMode = 'python' | 'pvp';
type PlayerMark = 'X' | 'O';
type GameStatus = 'PLAYING' | 'WON' | 'DRAW';

interface MoveRecord {
  moveNumber: number;
  player: PlayerMark;
  square: number;
  actor: 'Siz' | 'Python' | '1. Oyuncu' | '2. Oyuncu';
  durationMs: number | null;
}

interface ScoreStats {
  xWins: number;
  oWins: number;
  draws: number;
  humanStreak: number;
}

interface PythonMoveResponse {
  move: number | null;
  winner: 'X' | 'O' | 'DRAW' | null;
  winningLine: number[] | null;
  scores: Record<string, number> | null;
  stdout: string;
  error: string | null;
  durationMs: number;
  pythonVersion?: string;
}

interface PythonRunResponse {
  stdout: string;
  error: string | null;
  durationMs: number;
  pythonVersion?: string;
}

const WIN_LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const STORAGE_STATS_KEY = 'pygrid_stats_v1';
const STORAGE_CODE_KEY = 'pygrid_code_tr_v1';
const STORAGE_PRESET_KEY = 'pygrid_preset_v1';

function checkLocalWinner(board: CellValue[]): {
  winner: 'X' | 'O' | 'DRAW' | null;
  winningLine: number[] | null;
} {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], winningLine: [a, b, c] };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'DRAW', winningLine: null };
  }
  return { winner: null, winningLine: null };
}

function nowTimeLabel(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function loadInitialStats(): ScoreStats {
  try {
    const raw = localStorage.getItem(STORAGE_STATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ScoreStats>;
      return {
        xWins: Number(parsed.xWins) || 0,
        oWins: Number(parsed.oWins) || 0,
        draws: Number(parsed.draws) || 0,
        humanStreak: Number(parsed.humanStreak) || 0,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { xWins: 0, oWins: 0, draws: 0, humanStreak: 0 };
}

export default function App() {
  const [mode, setMode] = useState<GameMode>('python');
  const [humanMark, setHumanMark] = useState<PlayerMark>('X');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showEval, setShowEval] = useState<boolean>(false);

  const [board, setBoard] = useState<CellValue[]>(() => Array<CellValue>(9).fill(null));
  const [history, setHistory] = useState<CellValue[][]>([]);
  const [moveLog, setMoveLog] = useState<MoveRecord[]>([]);
  const [currentTurn, setCurrentTurn] = useState<PlayerMark>('X');
  const [gameStatus, setGameStatus] = useState<GameStatus>('PLAYING');
  const [winner, setWinner] = useState<PlayerMark | null>(null);
  const [winningLine, setWinningLine] = useState<number[] | null>(null);
  const [lastMoveIndex, setLastMoveIndex] = useState<number | null>(null);
  const [hintIndex, setHintIndex] = useState<number | null>(null);
  const [evalScores, setEvalScores] = useState<Record<string, number> | null>(null);

  const [isPythonThinking, setIsPythonThinking] = useState<boolean>(false);
  const [isRunningScript, setIsRunningScript] = useState<boolean>(false);
  const [pythonErrorBanner, setPythonErrorBanner] = useState<string | null>(null);
  const [pythonVersion, setPythonVersion] = useState<string>('3.11');

  const [stats, setStats] = useState<ScoreStats>(loadInitialStats);

  const [activePresetId, setActivePresetId] = useState<PythonPreset['id'] | 'custom'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PRESET_KEY);
      if (saved === 'minimax' || saved === 'tactical' || saved === 'random' || saved === 'custom') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'minimax';
  });

  const [lastBasePresetId, setLastBasePresetId] = useState<PythonPreset['id']>('minimax');
  const [code, setCode] = useState<string>(() => {
    try {
      const savedCode = localStorage.getItem(STORAGE_CODE_KEY);
      if (savedCode && savedCode.trim().length > 0) {
        return savedCode;
      }
    } catch {
      // ignore
    }
    return PYTHON_PRESETS[0].code;
  });

  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);

  const matchIdRef = useRef<number>(1);
  const aiPlayer: PlayerMark = humanMark === 'X' ? 'O' : 'X';

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
    } catch {
      // ignore
    }
  }, [stats]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CODE_KEY, code);
      localStorage.setItem(STORAGE_PRESET_KEY, activePresetId);
    } catch {
      // ignore
    }
  }, [code, activePresetId]);

  const appendConsole = useCallback(
    (entry: Omit<ConsoleEntry, 'id' | 'timestamp'>) => {
      if (entry.pythonVersion) {
        setPythonVersion(entry.pythonVersion);
      }
      setConsoleEntries((prev) => [
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowTimeLabel(),
        },
        ...prev.slice(0, 24),
      ]);
    },
    [],
  );

  const finalizeMatchOutcome = useCallback(
    (outcome: 'X' | 'O' | 'DRAW', line: number[] | null) => {
      if (outcome === 'DRAW') {
        setGameStatus('DRAW');
        setWinner(null);
        setWinningLine(null);
        playDrawSound(soundEnabled);
        setStats((prev) => ({
          ...prev,
          draws: prev.draws + 1,
          humanStreak: 0,
        }));
      } else {
        setGameStatus('WON');
        setWinner(outcome);
        setWinningLine(line);
        playWinSound(soundEnabled);
        setStats((prev) => {
          const humanWon = mode === 'python' && outcome === humanMark;
          const aiWon = mode === 'python' && outcome === aiPlayer;
          return {
            xWins: outcome === 'X' ? prev.xWins + 1 : prev.xWins,
            oWins: outcome === 'O' ? prev.oWins + 1 : prev.oWins,
            draws: prev.draws,
            humanStreak: humanWon ? prev.humanStreak + 1 : aiWon ? 0 : prev.humanStreak,
          };
        });
      }
    },
    [aiPlayer, humanMark, mode, soundEnabled],
  );

  const callPythonMoveEndpoint = useCallback(
    async (
      targetBoard: CellValue[],
      player: PlayerMark,
      checkOnly = false,
    ): Promise<PythonMoveResponse> => {
      const response = await fetch('/api/python/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          board: targetBoard,
          player,
          checkOnly,
        }),
      });
      const data = (await response.json()) as PythonMoveResponse;
      if (!response.ok && !data.error) {
        throw new Error(`HTTP ${response.status}`);
      }
      return data;
    },
    [code],
  );

  const triggerPythonTurn = useCallback(
    async (boardBeforeAi: CellValue[], playerForAi: PlayerMark, expectedMatchId: number) => {
      setIsPythonThinking(true);
      setPythonErrorBanner(null);

      const started = performance.now();
      try {
        const result = await callPythonMoveEndpoint(boardBeforeAi, playerForAi, false);
        const elapsed = performance.now() - started;
        if (elapsed < 320) {
          await new Promise((r) => setTimeout(r, 320 - elapsed));
        }

        if (matchIdRef.current !== expectedMatchId) return;

        appendConsole({
          source: 'board',
          stdout: result.stdout || '',
          error: result.error,
          durationMs: result.durationMs ?? 0,
          pythonVersion: result.pythonVersion,
        });

        if (result.error) {
          setPythonErrorBanner('Python betiği hata verdi. Kodu düzeltip tekrar deneyin.');
          return;
        }

        if (result.scores) {
          setEvalScores(result.scores);
        }

        if (result.move !== null && boardBeforeAi[result.move] === null) {
          const nextBoard = [...boardBeforeAi];
          nextBoard[result.move] = playerForAi;

          setHistory((prev) => [...prev, boardBeforeAi]);
          setBoard(nextBoard);
          setLastMoveIndex(result.move);
          setHintIndex(null);
          setMoveLog((prev) => [
            ...prev,
            {
              moveNumber: prev.length + 1,
              player: playerForAi,
              square: result.move!,
              actor: 'Python',
              durationMs: result.durationMs,
            },
          ]);

          playMoveSound(playerForAi, soundEnabled);

          if (result.winner === 'X' || result.winner === 'O' || result.winner === 'DRAW') {
            finalizeMatchOutcome(result.winner, result.winningLine);
          } else {
            const localCheck = checkLocalWinner(nextBoard);
            if (localCheck.winner) {
              finalizeMatchOutcome(localCheck.winner, localCheck.winningLine);
            } else {
              setCurrentTurn(playerForAi === 'X' ? 'O' : 'X');
            }
          }
        }
      } catch (err) {
        if (matchIdRef.current !== expectedMatchId) return;
        const message = err instanceof Error ? err.message : 'Python çalıştırıcısına ulaşılamadı.';
        setPythonErrorBanner(message);
        appendConsole({
          source: 'board',
          stdout: '',
          error: message,
          durationMs: 0,
        });
      } finally {
        if (matchIdRef.current === expectedMatchId) {
          setIsPythonThinking(false);
        }
      }
    },
    [appendConsole, callPythonMoveEndpoint, finalizeMatchOutcome, soundEnabled],
  );

  const startNewMatch = useCallback(
    (nextMode: GameMode = mode, nextHumanMark: PlayerMark = humanMark) => {
      matchIdRef.current += 1;
      const newMatchId = matchIdRef.current;

      const freshBoard = Array<CellValue>(9).fill(null);
      setBoard(freshBoard);
      setHistory([]);
      setMoveLog([]);
      setCurrentTurn('X');
      setGameStatus('PLAYING');
      setWinner(null);
      setWinningLine(null);
      setLastMoveIndex(null);
      setHintIndex(null);
      setEvalScores(null);
      setIsPythonThinking(false);
      setPythonErrorBanner(null);

      // If human chose O against Python, Python (X) opens immediately
      if (nextMode === 'python' && nextHumanMark === 'O') {
        void triggerPythonTurn(freshBoard, 'X', newMatchId);
      }
    },
    [humanMark, mode, triggerPythonTurn],
  );

  const handleCellClick = async (index: number) => {
    if (gameStatus !== 'PLAYING' || isPythonThinking || board[index] !== null) return;
    if (mode === 'python' && currentTurn !== humanMark) return;

    const currentMatchId = matchIdRef.current;
    const prevBoard = [...board];
    const nextBoard = [...board];
    nextBoard[index] = currentTurn;

    setHistory((prev) => [...prev, prevBoard]);
    setBoard(nextBoard);
    setLastMoveIndex(index);
    setHintIndex(null);
    setPythonErrorBanner(null);

    const actorLabel =
      mode === 'python' ? 'Siz' : currentTurn === 'X' ? '1. Oyuncu' : '2. Oyuncu';

    setMoveLog((prev) => [
      ...prev,
      {
        moveNumber: prev.length + 1,
        player: currentTurn,
        square: index,
        actor: actorLabel,
        durationMs: null,
      },
    ]);

    playMoveSound(currentTurn, soundEnabled);

    const localOutcome = checkLocalWinner(nextBoard);
    if (localOutcome.winner) {
      finalizeMatchOutcome(localOutcome.winner, localOutcome.winningLine);
      // Also run check_winner in Python silently if user wants stdout/validation
      void callPythonMoveEndpoint(nextBoard, currentTurn, true)
        .then((res) => {
          if (matchIdRef.current === currentMatchId && (res.stdout || res.error)) {
            appendConsole({
              source: 'board',
              stdout: res.stdout || '',
              error: res.error,
              durationMs: res.durationMs ?? 0,
              pythonVersion: res.pythonVersion,
            });
          }
        })
        .catch(() => {});
      return;
    }

    const nextPlayer: PlayerMark = currentTurn === 'X' ? 'O' : 'X';
    setCurrentTurn(nextPlayer);

    if (mode === 'python') {
      await triggerPythonTurn(nextBoard, nextPlayer, currentMatchId);
    } else if (showEval) {
      // Refresh Python evaluation scores for the next player in 2-player mode
      try {
        const evalRes = await callPythonMoveEndpoint(nextBoard, nextPlayer, false);
        if (matchIdRef.current === currentMatchId && evalRes.scores) {
          setEvalScores(evalRes.scores);
        }
      } catch {
        // Non-blocking in 2-player mode
      }
    }
  };

  const handleUndo = () => {
    if (isPythonThinking || history.length === 0) return;

    matchIdRef.current += 1;
    // In vs Python mode, undo both the AI reply and the human's preceding move when possible
    const stepsBack =
      mode === 'python' && moveLog.length >= 2 && moveLog[moveLog.length - 1].actor === 'Python'
        ? 2
        : 1;

    const targetIndex = Math.max(0, history.length - stepsBack);
    const restoredBoard = history[targetIndex];
    const nextHistory = history.slice(0, targetIndex);
    const nextLog = moveLog.slice(0, targetIndex);
    const xCount = restoredBoard.filter((c) => c === 'X').length;
    const oCount = restoredBoard.filter((c) => c === 'O').length;
    const restoredTurn: PlayerMark = xCount <= oCount ? 'X' : 'O';

    setBoard(restoredBoard);
    setHistory(nextHistory);
    setMoveLog(nextLog);
    setCurrentTurn(restoredTurn);
    setGameStatus('PLAYING');
    setWinner(null);
    setWinningLine(null);
    setLastMoveIndex(nextLog.length > 0 ? nextLog[nextLog.length - 1].square : null);
    setHintIndex(null);
    setEvalScores(null);
    setPythonErrorBanner(null);
  };

  const handleAskHint = async () => {
    if (gameStatus !== 'PLAYING' || isPythonThinking) return;
    const currentMatchId = matchIdRef.current;
    setIsPythonThinking(true);
    setPythonErrorBanner(null);

    try {
      const res = await callPythonMoveEndpoint(board, currentTurn, false);
      if (matchIdRef.current !== currentMatchId) return;

      appendConsole({
        source: 'board',
        stdout: res.stdout || '',
        error: res.error,
        durationMs: res.durationMs ?? 0,
        pythonVersion: res.pythonVersion,
      });

      if (res.error) {
        setPythonErrorBanner('İpucu hesaplanırken Python betiği hata verdi.');
        return;
      }

      if (res.scores) {
        setEvalScores(res.scores);
      }
      if (res.move !== null) {
        setHintIndex(res.move);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Python ipucu alınamadı.';
      setPythonErrorBanner(msg);
    } finally {
      if (matchIdRef.current === currentMatchId) {
        setIsPythonThinking(false);
      }
    }
  };

  const handleRunScript = async () => {
    setIsRunningScript(true);
    setPythonErrorBanner(null);
    try {
      const response = await fetch('/api/python/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await response.json()) as PythonRunResponse;
      appendConsole({
        source: 'script',
        stdout: data.stdout || '',
        error: data.error,
        durationMs: data.durationMs ?? 0,
        pythonVersion: data.pythonVersion,
      });
      if (data.error) {
        setPythonErrorBanner('Python betiği hata ile sonlandı. Konsol çıktısını inceleyin.');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Python betiği çalıştırılamadı.';
      setPythonErrorBanner(message);
      appendConsole({
        source: 'script',
        stdout: '',
        error: message,
        durationMs: 0,
      });
    } finally {
      setIsRunningScript(false);
    }
  };

  const handleSelectPreset = (presetId: PythonPreset['id']) => {
    const preset = PYTHON_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setLastBasePresetId(preset.id);
    setCode(preset.code);
    setPythonErrorBanner(null);
    setEvalScores(null);
  };

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
    const matchingPreset = PYTHON_PRESETS.find((p) => p.code === nextCode);
    setActivePresetId(matchingPreset ? matchingPreset.id : 'custom');
  };

  const handleResetPreset = () => {
    handleSelectPreset(lastBasePresetId);
  };

  const handleModeChange = (nextMode: GameMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    startNewMatch(nextMode, humanMark);
  };

  const handleHumanMarkChange = (nextMark: PlayerMark) => {
    if (nextMark === humanMark) return;
    setHumanMark(nextMark);
    startNewMatch(mode, nextMark);
  };

  const handleToggleEval = async () => {
    const next = !showEval;
    setShowEval(next);
    if (next && gameStatus === 'PLAYING' && !evalScores && !isPythonThinking) {
      try {
        const res = await callPythonMoveEndpoint(board, currentTurn, false);
        if (res.scores) setEvalScores(res.scores);
      } catch {
        // ignore
      }
    }
  };

  const renderStatusBanner = () => {
    if (pythonErrorBanner) {
      return (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <Cpu className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            <span>{pythonErrorBanner}</span>
          </div>
        </div>
      );
    }

    if (gameStatus === 'WON' && winner) {
      const winnerLabel =
        mode === 'python'
          ? winner === humanMark
            ? `Maçı siz (${winner}) kazandınız`
            : `Maçı Python (${winner}) kazandı`
          : `Maçı ${winner} oyuncusu kazandı`;
      return (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${
            winner === 'X'
              ? 'bg-blue-50 border-blue-200 text-blue-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
          role="status"
        >
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <Award
              className={`w-4 h-4 shrink-0 ${winner === 'X' ? 'text-blue-600' : 'text-amber-600'}`}
              aria-hidden="true"
            />
            <span>{winnerLabel}</span>
          </div>
          <span className="text-xs font-mono tabular-nums opacity-80">
            {moveLog.length} hamle
          </span>
        </div>
      );
    }

    if (gameStatus === 'DRAW') {
      return (
        <div
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-900"
          role="status"
        >
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <Equal className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
            <span>Maç berabere — tahta doldu</span>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">9 hamle</span>
        </div>
      );
    }

    if (isPythonThinking) {
      return (
        <div
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-900"
          role="status"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <Cpu className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <span>Python {currentTurn} hamlesini hesaplıyor...</span>
          </div>
          <span className="text-xs font-mono text-slate-500">choose_move()</span>
        </div>
      );
    }

    const turnText =
      mode === 'python'
        ? `Sıra sizde · ${currentTurn} yerleştirin`
        : `Sıra ${currentTurn} oyuncusunda · Bir kare seçin`;

    return (
      <div
        className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
        role="status"
      >
        <div className="flex items-center gap-2.5 text-sm font-medium">
          {mode === 'python' ? (
            <User
              className={`w-4 h-4 shrink-0 ${
                currentTurn === 'X' ? 'text-blue-600' : 'text-amber-600'
              }`}
              aria-hidden="true"
            />
          ) : (
            <Users
              className={`w-4 h-4 shrink-0 ${
                currentTurn === 'X' ? 'text-blue-600' : 'text-amber-600'
              }`}
              aria-hidden="true"
            />
          )}
          <span>{turnText}</span>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500">
          {moveLog.length + 1} / 9. hamle
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] text-slate-900">
      {/* Three-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#arena"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            PyGrid
          </a>

          <nav
            aria-label="Ana gezinme"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#arena"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Oyun Alanı
            </a>
            <a
              href="#python-code"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Python Kodu
            </a>
            <a
              href="#move-history"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Hamle Geçmişi
            </a>
            <a
              href="#python-api"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Python API
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => startNewMatch()}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              Yeni Maç
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 sm:px-8 py-8 space-y-12">
        {/* Concise Editorial Intro */}
        <section className="max-w-3xl space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            Canlı Python 3 ile güçlendirilmiş XOX (Tic-Tac-Toe)
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            Tahtanın yanındaki{' '}
            <code className="text-[13px] px-1.5 py-0.5 bg-slate-200/70 rounded text-slate-800">
              tic_tac_toe.py
            </code>{' '}
            kodunu inceleyip düzenlerken Python motoruna veya bir arkadaşınıza karşı oynayın. Her bot hamlesi, kazanan kontrolü ve çalıştırma komutu sunucuda gerçek Python yürütür.
          </p>
        </section>

        {/* Primary Two-Column Interactive Split */}
        <div
          id="arena"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
        >
          {/* Left Column: Playable Game Arena */}
          <section
            aria-label="XOX Oyun Tahtası Alanı"
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              {/* Arena Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Mode Selector */}
                <div
                  className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                  role="group"
                  aria-label="Rakip modu"
                >
                  <button
                    type="button"
                    onClick={() => handleModeChange('python')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      mode === 'python'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Python&apos;a Karşı
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange('pvp')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      mode === 'pvp'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    2 Oyuncu
                  </button>
                </div>

                {/* Mark / Utility Controls */}
                <div className="flex items-center gap-1.5">
                  {mode === 'python' && (
                    <div
                      className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                      role="group"
                      aria-label="İşaretinizi seçin"
                    >
                      <button
                        type="button"
                        onClick={() => handleHumanMarkChange('X')}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          humanMark === 'X'
                            ? 'bg-white text-blue-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        X Oyna
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHumanMarkChange('O')}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          humanMark === 'O'
                            ? 'bg-white text-amber-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        O Oyna
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleEval}
                    aria-pressed={showEval}
                    title="Boş karelerde Python evaluate_moves() puanlarını göster"
                    className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      showEval
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Skorlar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSoundEnabled((prev) => !prev)}
                    aria-pressed={soundEnabled}
                    aria-label={soundEnabled ? 'Ses efektlerini kapat' : 'Ses efektlerini aç'}
                    className="p-2 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Explicit Turn / Match Banner */}
              {renderStatusBanner()}

              {/* 3x3 Board */}
              <GameBoard
                board={board}
                winningLine={winningLine}
                lastMoveIndex={lastMoveIndex}
                hintIndex={hintIndex}
                evalScores={evalScores}
                showEval={showEval}
                currentTurn={currentTurn}
                disabled={isPythonThinking || (mode === 'python' && currentTurn !== humanMark)}
                isGameOver={gameStatus !== 'PLAYING'}
                onCellClick={handleCellClick}
              />
            </div>

            {/* Bottom Controls & Unboxed Scoreboard */}
            <div className="space-y-4 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={history.length === 0 || isPythonThinking}
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-default transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Geri Al</span>
                  </button>
                  <button
                    type="button"
                    disabled={gameStatus !== 'PLAYING' || isPythonThinking}
                    onClick={handleAskHint}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-default transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Python İpucu</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => startNewMatch()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    gameStatus !== 'PLAYING'
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{gameStatus !== 'PLAYING' ? 'Tekrar Oyna' : 'Tahtayı Sıfırla'}</span>
                </button>
              </div>

              {/* Clean Unboxed Metadata Scoreboard */}
              <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                  <span>
                    <strong className="font-semibold text-blue-700">X</strong> Galibiyet:{' '}
                    {stats.xWins}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>Berabere: {stats.draws}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>
                    <strong className="font-semibold text-amber-700">O</strong> Galibiyet:{' '}
                    {stats.oWins}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>Seri: {stats.humanStreak}</span>
                </div>

                {(stats.xWins > 0 || stats.oWins > 0 || stats.draws > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      setStats({ xWins: 0, oWins: 0, draws: 0, humanStreak: 0 })
                    }
                    className="text-xs text-slate-500 hover:text-slate-800 underline underline-offset-2 cursor-pointer"
                  >
                    İstatistikleri temizle
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Right Column: Interactive Python Editor & Console */}
          <div className="lg:col-span-7">
            <PythonWorkspace
              code={code}
              activePresetId={activePresetId}
              isRunning={isRunningScript}
              consoleEntries={consoleEntries}
              pythonVersion={pythonVersion}
              onCodeChange={handleCodeChange}
              onSelectPreset={handleSelectPreset}
              onResetPreset={handleResetPreset}
              onRunScript={handleRunScript}
              onClearConsole={() => setConsoleEntries([])}
            />
          </div>
        </div>

        {/* Section 2: Move History & Python Execution Log */}
        <section
          id="move-history"
          className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Maç Hamle Geçmişi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tahta indekslerini ve gerçek Python çalışma süresini gösteren hamle kaydı.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
              {moveLog.length} / 9 hamle
            </span>
          </div>

          {moveLog.length === 0 ? (
            <div className="px-6 py-8 text-sm text-slate-500">
              Henüz hamle yapılmadı. Maça başlamak için tahtadaki herhangi bir kareye tıklayın.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6">Hamle</th>
                    <th className="py-2.5 px-4">İşaret</th>
                    <th className="py-2.5 px-4">Kare İndeksi</th>
                    <th className="py-2.5 px-4">Tahta Konumu</th>
                    <th className="py-2.5 px-4">Oyuncu</th>
                    <th className="py-2.5 px-6 text-right">Python Süresi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums">
                  {moveLog.map((entry) => {
                    const row = Math.floor(entry.square / 3) + 1;
                    const col = (entry.square % 3) + 1;
                    return (
                      <tr key={entry.moveNumber} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-6 text-slate-700">#{entry.moveNumber}</td>
                        <td
                          className={`py-2.5 px-4 font-semibold ${
                            entry.player === 'X' ? 'text-blue-700' : 'text-amber-700'
                          }`}
                        >
                          {entry.player}
                        </td>
                        <td className="py-2.5 px-4 text-slate-900">board[{entry.square}]</td>
                        <td className="py-2.5 px-4 font-sans text-slate-600">
                          Satır {row}, Sütun {col}
                        </td>
                        <td className="py-2.5 px-4 font-sans text-slate-700">{entry.actor}</td>
                        <td className="py-2.5 px-6 text-right text-slate-600">
                          {entry.durationMs !== null ? `${entry.durationMs.toFixed(1)} ms` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Section 3: Python Engine Contract */}
        <section id="python-api" className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              Python kodu tahtaya nasıl bağlanır?
            </h2>
            <p className="text-sm text-slate-600">
              Yukarıdaki <code className="text-xs font-mono">tic_tac_toe.py</code> dosyasındaki
              fonksiyonları düzenleyip hemen oynayın. Web tahtası üç Python fonksiyonuyla haberleşir.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="font-mono text-sm font-semibold text-slate-900">
                choose_move(board, player)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                İçinde <code className="font-mono text-xs">&quot;X&quot;</code>,{' '}
                <code className="font-mono text-xs">&quot;O&quot;</code> veya{' '}
                <code className="font-mono text-xs">None</code> bulunan 9 elemanlı listeyi alır ve
                boş bir karenin <code className="font-mono text-xs">0–8</code> arası indeksini döndürür.
              </p>
            </article>

            <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="font-mono text-sm font-semibold text-slate-900">
                check_winner(board)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Satır, sütun ve çaprazları kontrol ederek kazanan üçlüyü vurgulamak için{' '}
                <code className="font-mono text-xs">(&quot;X&quot;|&quot;O&quot;|&quot;DRAW&quot;|None, line)</code>{' '}
                demeti döndürür.
              </p>
            </article>

            <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
              <h3 className="font-mono text-sm font-semibold text-slate-900">
                evaluate_moves(board, player)
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Her boş kare indeksini sayısal bir puanla eşleyen isteğe bağlı sözlüktür. Puanları
                tahta üzerinde görmek için <strong className="font-medium text-slate-800">Skorlar</strong>{' '}
                düğmesini açın.
              </p>
            </article>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1360px] mx-auto px-6 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>PyGrid — Canlı Python Kodlu XOX</span>
          <span>Python 3.11 Ortamı · İstatistikler tarayıcıda saklanır</span>
        </div>
      </footer>
    </div>
  );
}
