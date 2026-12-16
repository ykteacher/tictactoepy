import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Play,
  RotateCcw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { PYTHON_PRESETS } from '../data/pythonPresets';
import type { PythonPreset } from '../data/pythonPresets';

export interface ConsoleEntry {
  id: string;
  timestamp: string;
  source: 'board' | 'script';
  stdout: string;
  error: string | null;
  durationMs: number;
  pythonVersion?: string;
}

interface PythonWorkspaceProps {
  code: string;
  activePresetId: PythonPreset['id'] | 'custom';
  isRunning: boolean;
  consoleEntries: ConsoleEntry[];
  pythonVersion: string;
  onCodeChange: (nextCode: string) => void;
  onSelectPreset: (presetId: PythonPreset['id']) => void;
  onResetPreset: () => void;
  onRunScript: () => void;
  onClearConsole: () => void;
}

export function PythonWorkspace({
  code,
  activePresetId,
  isRunning,
  consoleEntries,
  pythonVersion,
  onCodeChange,
  onSelectPreset,
  onResetPreset,
  onRunScript,
  onClearConsole,
}: PythonWorkspaceProps) {
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lines = code.split('\n');
  const lineCount = lines.length;

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      onCodeChange(next);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 4;
          textareaRef.current.selectionEnd = start + 4;
        }
      });
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked in restricted context; fallback silently
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tic_tac_toe.py';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const activePresetSummary =
    PYTHON_PRESETS.find((p) => p.id === activePresetId)?.summary ??
    'Özel Python betiği — choose_move(board, player) veya check_winner(board) işlevlerini canlı düzenleyin.';

  return (
    <section
      id="python-code"
      aria-label="Python Kod Düzenleyici ve Çıktı Konsolu"
      className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col h-full"
    >
      {/* Editor Controls Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 whitespace-nowrap">
              tic_tac_toe.py
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              Python {pythonVersion} · {lineCount} satır
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 truncate">{activePresetSummary}</p>
        </div>

        {/* Strategy Segmented Tabs */}
        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          role="tablist"
          aria-label="Python strateji şablonları"
        >
          {PYTHON_PRESETS.map((preset) => {
            const selected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelectPreset(preset.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  selected
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Editor Action Bar */}
      <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>
            {activePresetId === 'custom'
              ? 'Özel düzenlemeler etkin — hamleler sizin Python kodunuzu kullanır'
              : 'Canlı motor — her yapay zeka hamlesi bu Python dosyasını çalıştırır'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activePresetId === 'custom' && (
            <button
              type="button"
              onClick={onResetPreset}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sıfırla</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Kopyalandı</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kopyala</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>.py İndir</span>
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={onRunScript}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isRunning ? 'Çalışıyor...' : 'Kodu Çalıştır'}</span>
          </button>
        </div>
      </div>

      {/* Code Editor Canvas */}
      <div className="relative flex bg-[#0f172a] text-slate-100 min-h-[340px] lg:min-h-[380px] max-h-[420px]">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="py-4 px-3 text-right select-none overflow-hidden bg-[#0b1120] border-r border-slate-800 font-mono text-[12.5px] leading-[1.6] text-slate-500 tabular-nums shrink-0 w-11"
        >
          {lines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          value={code}
          onChange={(e) => onCodeChange(e.target.value)}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          aria-label="Python XOX kaynak kodu düzenleyicisi"
          className="code-editor flex-1 w-full py-4 px-4 bg-transparent text-slate-100 font-mono text-[12.5px] leading-[1.6] tracking-[0.01em] resize-none focus:outline-none overflow-auto whitespace-pre"
        />
      </div>

      {/* Python Execution Console */}
      <div className="border-t border-slate-800 bg-[#0b1120] text-slate-200 flex flex-col">
        <div className="px-4 py-2.5 border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Terminal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Python Çıktı Konsolu</span>
          </div>
          {consoleEntries.length > 0 && (
            <button
              type="button"
              onClick={onClearConsole}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              <span>Temizle</span>
            </button>
          )}
        </div>

        <div className="p-4 font-mono text-xs leading-relaxed max-h-[190px] overflow-y-auto space-y-3">
          {consoleEntries.length === 0 ? (
            <p className="text-slate-500">
              Canlı Python 3 çıktısını görmek için tahtada bir hamle yapın veya Kodu Çalıştır butonuna basın.
            </p>
          ) : (
            consoleEntries.map((entry) => (
              <div key={entry.id} className="space-y-1">
                <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                  <span>{entry.timestamp}</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.source === 'script' ? 'python3 tic_tac_toe.py' : 'choose_move()'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.durationMs.toFixed(1)} ms</span>
                </div>
                {entry.stdout && (
                  <pre className="text-emerald-300 whitespace-pre-wrap break-words">
                    {entry.stdout.trimEnd()}
                  </pre>
                )}
                {entry.error && (
                  <div className="flex items-start gap-2 text-rose-300 bg-rose-950/40 border border-rose-900/60 rounded-lg p-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <pre className="whitespace-pre-wrap break-words text-[11.5px] leading-snug">
                      {entry.error.trimEnd()}
                    </pre>
                  </div>
                )}
                {!entry.stdout && !entry.error && (
                  <p className="text-slate-500 italic">(yazdırılan stdout çıktısı yok)</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
