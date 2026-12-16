import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PYTHON_TIMEOUT_MS = 2500;
const MAX_CODE_BYTES = 32768;
const MAX_OUTPUT_BYTES = 262144;

type CellValue = 'X' | 'O' | null;

interface MoveRequestBody {
  code?: unknown;
  board?: unknown;
  player?: unknown;
  checkOnly?: unknown;
}

interface RunRequestBody {
  code?: unknown;
}

interface PythonProcessResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
}

const MOVE_HARNESS = `
import io
import json
import platform
import sys
import time
import traceback
from contextlib import redirect_stdout

WIN_LINES = [
    (0, 1, 2), (3, 4, 5), (6, 7, 8),
    (0, 3, 6), (1, 4, 7), (2, 5, 8),
    (0, 4, 8), (2, 4, 6),
]

def builtin_check_winner(board):
    for a, b, c in WIN_LINES:
        if board[a] is not None and board[a] == board[b] == board[c]:
            return board[a], [a, b, c]
    if all(cell is not None for cell in board):
        return "DRAW", None
    return None, None

def safe_input(_prompt=""):
    raise RuntimeError("Tahta hamleleri sırasında etkileşimli input() kullanılamaz. Bunun yerine choose_move(board, player) fonksiyonunu kullanın.")

def main():
    raw = sys.stdin.read()
    payload = json.loads(raw)
    code = payload["code"]
    board = payload["board"]
    player = payload["player"]
    check_only = bool(payload.get("checkOnly", False))

    stdout_buf = io.StringIO()
    started = time.perf_counter()

    result = {
        "move": None,
        "winner": None,
        "winningLine": None,
        "scores": None,
        "stdout": "",
        "error": None,
        "durationMs": 0.0,
        "pythonVersion": platform.python_version(),
    }

    ns = {"__name__": "tic_tac_toe_web", "input": safe_input}

    try:
        with redirect_stdout(stdout_buf):
            compiled = compile(code, "tic_tac_toe.py", "exec")
            exec(compiled, ns, ns)

            # Determine winner using user's check_winner if available
            winner = None
            winning_line = None
            if callable(ns.get("check_winner")):
                res = ns["check_winner"](list(board))
                if isinstance(res, tuple) and len(res) == 2:
                    winner, winning_line = res[0], list(res[1]) if res[1] is not None else None
                else:
                    winner = res
                    _, winning_line = builtin_check_winner(board)
                    if winner == "DRAW":
                        winning_line = None
            else:
                winner, winning_line = builtin_check_winner(board)

            result["winner"] = winner
            result["winningLine"] = winning_line

            if not check_only and winner is None:
                if callable(ns.get("evaluate_moves")):
                    raw_scores = ns["evaluate_moves"](list(board), player)
                    if isinstance(raw_scores, dict):
                        result["scores"] = {str(int(k)): int(v) for k, v in raw_scores.items()}

                choose_fn = ns.get("choose_move")
                if not callable(choose_fn):
                    raise RuntimeError("Python kodunuzda şu fonksiyon tanımlı olmalıdır: choose_move(board, player)")

                chosen = choose_fn(list(board), player)
                if not isinstance(chosen, int) or isinstance(chosen, bool):
                    raise TypeError(f"choose_move() {chosen!r} döndürdü; 0-8 arası bir tam sayı bekleniyordu.")
                if chosen < 0 or chosen > 8:
                    raise ValueError(f"choose_move() {chosen} indeksini döndürdü; değer 0-8 aralığında olmalıdır.")
                if board[chosen] is not None:
                    raise ValueError(f"choose_move() {chosen} numaralı kareyi seçti, ancak bu kare zaten {board[chosen]} ile dolu.")

                result["move"] = chosen

                # Re-check winner after applying move
                next_board = list(board)
                next_board[chosen] = player
                if callable(ns.get("check_winner")):
                    res = ns["check_winner"](next_board)
                    if isinstance(res, tuple) and len(res) == 2:
                        winner, winning_line = res[0], list(res[1]) if res[1] is not None else None
                    else:
                        winner = res
                        _, winning_line = builtin_check_winner(next_board)
                        if winner == "DRAW":
                            winning_line = None
                else:
                    winner, winning_line = builtin_check_winner(next_board)

                result["winner"] = winner
                result["winningLine"] = winning_line

    except Exception:
        result["error"] = traceback.format_exc(limit=6)

    result["durationMs"] = round((time.perf_counter() - started) * 1000.0, 2)
    result["stdout"] = stdout_buf.getvalue()[:16000]
    sys.stdout.write(json.dumps(result))

if __name__ == "__main__":
    main()
`;

const RUN_HARNESS = `
import io
import json
import platform
import sys
import time
import traceback
from contextlib import redirect_stdout

def safe_input(_prompt=""):
    raise RuntimeError("Web çalıştırıcısında etkileşimli input() kullanılamaz. __main__ bloğunda örnek tahta veya simülasyon çalıştırın.")

def main():
    raw = sys.stdin.read()
    payload = json.loads(raw)
    code = payload["code"]

    stdout_buf = io.StringIO()
    started = time.perf_counter()
    error_text = None

    ns = {"__name__": "__main__", "input": safe_input}
    try:
        with redirect_stdout(stdout_buf):
            compiled = compile(code, "tic_tac_toe.py", "exec")
            exec(compiled, ns, ns)
    except Exception:
        error_text = traceback.format_exc(limit=8)

    duration_ms = round((time.perf_counter() - started) * 1000.0, 2)
    sys.stdout.write(json.dumps({
        "stdout": stdout_buf.getvalue()[:32000],
        "error": error_text,
        "durationMs": duration_ms,
        "pythonVersion": platform.python_version(),
    }))

if __name__ == "__main__":
    main()
`;

function runPythonHarness(harness: string, inputJson: string): Promise<PythonProcessResult> {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    const child = spawn('python3', ['-I', '-u', '-c', harness], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PYTHONIOENCODING: 'utf-8',
        PYTHONDONTWRITEBYTECODE: '1',
      },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, PYTHON_TIMEOUT_MS);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: err.message,
        exitCode: -1,
        timedOut: false,
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
      });
    });

    child.on('close', (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode,
        timedOut,
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
      });
    });

    child.stdin.write(inputJson);
    child.stdin.end();
  });
}

function isValidBoard(board: unknown): board is CellValue[] {
  if (!Array.isArray(board) || board.length !== 9) return false;
  return board.every((cell) => cell === null || cell === 'X' || cell === 'O');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/python/move', async (req: Request, res: Response) => {
    const body = req.body as MoveRequestBody;
    const code = body?.code;
    const board = body?.board;
    const player = body?.player;
    const checkOnly = Boolean(body?.checkOnly);

    if (typeof code !== 'string' || code.length === 0 || Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
      res.status(400).json({ error: 'Python kodu boş olmamalı ve 32 KB boyutunu geçmemelidir.' });
      return;
    }

    if (!isValidBoard(board)) {
      res.status(400).json({ error: 'Tahta verisi "X", "O" veya null içeren 9 elemanlı bir dizi olmalıdır.' });
      return;
    }

    if (player !== 'X' && player !== 'O') {
      res.status(400).json({ error: 'Oyuncu değeri "X" veya "O" olmalıdır.' });
      return;
    }

    const proc = await runPythonHarness(
      MOVE_HARNESS,
      JSON.stringify({ code, board, player, checkOnly }),
    );

    if (proc.timedOut) {
      res.status(408).json({
        error: `Python yürütme süresi ${PYTHON_TIMEOUT_MS}ms sınırını aştı. Sonsuz döngü olup olmadığını kontrol edin.`,
        durationMs: proc.durationMs,
      });
      return;
    }

    try {
      const parsed = JSON.parse(proc.stdout);
      res.json(parsed);
    } catch {
      res.status(500).json({
        error: proc.stderr || 'Python çalıştırıcı çıktısı ayrıştırılamadı.',
        stdout: proc.stdout,
        durationMs: proc.durationMs,
      });
    }
  });

  app.post('/api/python/run', async (req: Request, res: Response) => {
    const body = req.body as RunRequestBody;
    const code = body?.code;

    if (typeof code !== 'string' || code.length === 0 || Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
      res.status(400).json({ error: 'Python kodu boş olmamalı ve 32 KB boyutunu geçmemelidir.' });
      return;
    }

    const proc = await runPythonHarness(RUN_HARNESS, JSON.stringify({ code }));

    if (proc.timedOut) {
      res.status(408).json({
        error: `Python betiği ${PYTHON_TIMEOUT_MS}ms süre sınırını aştı.`,
        durationMs: proc.durationMs,
      });
      return;
    }

    try {
      const parsed = JSON.parse(proc.stdout);
      res.json(parsed);
    } catch {
      res.status(500).json({
        error: proc.stderr || 'Python betiği çalıştırılamadı.',
        stdout: proc.stdout,
        durationMs: proc.durationMs,
      });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PyGrid server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
