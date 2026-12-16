from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler
import io
import json
import platform
import signal
import threading
import time
import traceback

MAX_CODE_BYTES = 32768
EXEC_TIMEOUT_SEC = 2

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
    raise RuntimeError(
        "Tahta hamleleri sırasında etkileşimli input() kullanılamaz. "
        "Bunun yerine choose_move(board, player) fonksiyonunu kullanın."
    )


def execute_move(code, board, player, check_only=False):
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

    use_alarm = (
        hasattr(signal, "SIGALRM")
        and threading.current_thread() is threading.main_thread()
    )
    prev_handler = None

    def _timeout_handler(_signum, _frame):
        raise TimeoutError(
            "Python yürütme süresi 2 saniye sınırını aştı. Sonsuz döngü olup olmadığını kontrol edin."
        )

    try:
        if use_alarm:
            prev_handler = signal.signal(signal.SIGALRM, _timeout_handler)
            signal.alarm(EXEC_TIMEOUT_SEC)

        with redirect_stdout(stdout_buf):
            compiled = compile(code, "tic_tac_toe.py", "exec")
            exec(compiled, ns, ns)

            winner = None
            winning_line = None
            if callable(ns.get("check_winner")):
                res = ns["check_winner"](list(board))
                if isinstance(res, tuple) and len(res) == 2:
                    winner, winning_line = (
                        res[0],
                        list(res[1]) if res[1] is not None else None,
                    )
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
                        result["scores"] = {
                            str(int(k)): int(v) for k, v in raw_scores.items()
                        }

                choose_fn = ns.get("choose_move")
                if not callable(choose_fn):
                    raise RuntimeError(
                        "Python kodunuzda şu fonksiyon tanımlı olmalıdır: choose_move(board, player)"
                    )

                chosen = choose_fn(list(board), player)
                if not isinstance(chosen, int) or isinstance(chosen, bool):
                    raise TypeError(
                        f"choose_move() {chosen!r} döndürdü; 0-8 arası bir tam sayı bekleniyordu."
                    )
                if chosen < 0 or chosen > 8:
                    raise ValueError(
                        f"choose_move() {chosen} indeksini döndürdü; değer 0-8 aralığında olmalıdır."
                    )
                if board[chosen] is not None:
                    raise ValueError(
                        f"choose_move() {chosen} numaralı kareyi seçti, ancak bu kare zaten {board[chosen]} ile dolu."
                    )

                result["move"] = chosen

                next_board = list(board)
                next_board[chosen] = player
                if callable(ns.get("check_winner")):
                    res = ns["check_winner"](next_board)
                    if isinstance(res, tuple) and len(res) == 2:
                        winner, winning_line = (
                            res[0],
                            list(res[1]) if res[1] is not None else None,
                        )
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
    finally:
        if use_alarm:
            signal.alarm(0)
            if prev_handler is not None:
                signal.signal(signal.SIGALRM, prev_handler)

    result["durationMs"] = round((time.perf_counter() - started) * 1000.0, 2)
    result["stdout"] = stdout_buf.getvalue()[:16000]
    return result


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status_code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            content_length = int(self.headers.get("Content-Length", 0))
            if content_length <= 0 or content_length > 102400:
                self._send_json(400, {"error": "Geçersiz istek boyutu."})
                return

            raw_body = self.rfile.read(content_length).decode("utf-8")
            payload = json.loads(raw_body)
        except Exception:
            self._send_json(400, {"error": "Geçersiz JSON verisi."})
            return

        code = payload.get("code")
        board = payload.get("board")
        player = payload.get("player")
        check_only = bool(payload.get("checkOnly", False))

        if (
            not isinstance(code, str)
            or len(code) == 0
            or len(code.encode("utf-8")) > MAX_CODE_BYTES
        ):
            self._send_json(
                400,
                {"error": "Python kodu boş olmamalı ve 32 KB boyutunu geçmemelidir."},
            )
            return

        if (
            not isinstance(board, list)
            or len(board) != 9
            or not all(cell in (None, "X", "O") for cell in board)
        ):
            self._send_json(
                400,
                {
                    "error": 'Tahta verisi "X", "O" veya null içeren 9 elemanlı bir dizi olmalıdır.'
                },
            )
            return

        if player not in ("X", "O"):
            self._send_json(400, {"error": 'Oyuncu değeri "X" veya "O" olmalıdır.'})
            return

        result = execute_move(code, board, player, check_only)
        self._send_json(200, result)
