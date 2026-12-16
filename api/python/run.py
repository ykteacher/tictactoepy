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


def safe_input(_prompt=""):
    raise RuntimeError(
        "Web çalıştırıcısında etkileşimli input() kullanılamaz. "
        "__main__ bloğunda örnek tahta veya simülasyon çalıştırın."
    )


def execute_script(code):
    stdout_buf = io.StringIO()
    started = time.perf_counter()
    error_text = None

    ns = {"__name__": "__main__", "input": safe_input}

    use_alarm = (
        hasattr(signal, "SIGALRM")
        and threading.current_thread() is threading.main_thread()
    )
    prev_handler = None

    def _timeout_handler(_signum, _frame):
        raise TimeoutError("Python betiği 2 saniye süre sınırını aştı.")

    try:
        if use_alarm:
            prev_handler = signal.signal(signal.SIGALRM, _timeout_handler)
            signal.alarm(EXEC_TIMEOUT_SEC)

        with redirect_stdout(stdout_buf):
            compiled = compile(code, "tic_tac_toe.py", "exec")
            exec(compiled, ns, ns)
    except Exception:
        error_text = traceback.format_exc(limit=8)
    finally:
        if use_alarm:
            signal.alarm(0)
            if prev_handler is not None:
                signal.signal(signal.SIGALRM, prev_handler)

    duration_ms = round((time.perf_counter() - started) * 1000.0, 2)
    return {
        "stdout": stdout_buf.getvalue()[:32000],
        "error": error_text,
        "durationMs": duration_ms,
        "pythonVersion": platform.python_version(),
    }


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

        result = execute_script(code)
        self._send_json(200, result)
