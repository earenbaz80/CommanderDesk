import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Laptop, Smartphone } from 'lucide-react';
import { buildApiUrl } from '../lib/runtime';
import { PlatformInfo, PlatformSourceFile } from '../types/remote';
import { PixelWindowControls } from './PixelGraphics';

export const PlatformsView: React.FC = () => {
  const [platforms, setPlatforms] = useState<PlatformInfo[]>([]);
  const [files, setFiles] = useState<PlatformSourceFile[]>([]);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('windows');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(buildApiUrl('/api/platforms'))
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setPlatforms(data.platforms || []);
        setFiles(data.files || []);
        if (data.files && data.files.length > 0) {
          setSelectedFilePath(data.files[0].path);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentPlatform = platforms.find((p) => p.id === selectedPlatform);
  const filteredFiles = currentPlatform
    ? files.filter((f) => f.path.startsWith(currentPlatform.prefix))
    : files;

  const activeFile =
    filteredFiles.find((f) => f.path === selectedFilePath) || filteredFiles[0] || null;

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)]">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--crt-border)] bg-[var(--crt-surface)]">
        <span className="font-terminal text-xs font-bold">
          C:\MULTIPLATAFORMA_SDK.EXE — WINDOWS · MACOS · LINUX · ANDROID · IOS
        </span>
        <PixelWindowControls />
      </div>

      <div className="p-4 sm:p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--crt-border-dim)] pb-4">
          <div>
            <h2 className="font-pixel text-xl sm:text-2xl crt-glow">
              CODIGO COMPLETO MULTIPLATAFORMA
            </h2>
            <p className="text-xs text-[var(--crt-ink-dim)] mt-1 max-w-2xl leading-relaxed">
              Inspecciona, copia o descarga los módulos nativos incluidos en el proyecto para compilar clientes de escritorio (Electron + captura nativa e inyección de ratón/teclado) y aplicaciones móviles (Capacitor + MediaProjection / ReplayKit).
            </p>
          </div>
          <div className="text-xs font-terminal text-[var(--crt-ink-dim)] shrink-0">
            {files.length} archivos fuente disponibles
          </div>
        </div>

        {/* Platform Selector Matrix */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {platforms.map((p) => {
            const active = p.id === selectedPlatform;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPlatform(p.id);
                  const first = files.find((f) => f.path.startsWith(p.prefix));
                  if (first) setSelectedFilePath(first.path);
                }}
                className={`p-3 border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)]'
                    : 'border-[var(--crt-border-dim)] bg-[var(--crt-surface)] hover:border-[var(--crt-border)]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs mb-1">
                  {p.kind === 'desktop' ? (
                    <Laptop className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{p.id.toUpperCase()}</span>
                </div>
                <div
                  className={`text-[11px] truncate ${
                    active ? 'opacity-90' : 'text-[var(--crt-ink-dim)]'
                  }`}
                >
                  {p.artifacts}
                </div>
              </button>
            );
          })}
        </div>

        {currentPlatform && (
          <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-bold text-sm">{currentPlatform.name}</div>
              <div className="text-xs text-[var(--crt-ink-dim)]">
                Motor: {currentPlatform.runtime} · Salida: {currentPlatform.artifacts}
              </div>
            </div>
            <div className="text-xs font-terminal border border-[var(--crt-border)] px-3 py-1.5 bg-[var(--crt-bg)] shrink-0">
              /platforms/{currentPlatform.prefix}
            </div>
          </div>
        )}

        {loading ? (
          <div className="border border-[var(--crt-border-dim)] p-8 text-center text-xs text-[var(--crt-ink-dim)]">
            Cargando árbol de código nativo...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 border border-[var(--crt-border)]">
            {/* File list */}
            <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--crt-border)] bg-[var(--crt-surface)]">
              <div className="px-3 py-2 border-b border-[var(--crt-border-dim)] text-xs font-bold text-[var(--crt-ink-dim)]">
                ARCHIVOS DEL PROYECTO
              </div>
              <div className="divide-y divide-[var(--crt-border-dim)] max-h-[420px] overflow-y-auto">
                {filteredFiles.map((f) => {
                  const selected = activeFile?.path === f.path;
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => setSelectedFilePath(f.path)}
                      className={`w-full text-left px-3 py-2.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                          : 'hover:bg-[var(--crt-bg)]'
                      }`}
                    >
                      <span className="truncate font-terminal">{f.path}</span>
                      <span className="text-[11px] tabular-nums shrink-0 opacity-80">
                        {f.size} B
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Code viewer */}
            <div className="lg:col-span-8 flex flex-col bg-[var(--crt-bg)] min-h-[380px]">
              {activeFile ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--crt-border-dim)] bg-[var(--crt-surface)]">
                    <span className="text-xs font-terminal font-bold truncate">
                      {activeFile.path}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        className="px-2.5 py-1 border border-[var(--crt-border)] text-xs flex items-center gap-1.5 hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] cursor-pointer"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copiado' : 'Copiar'}</span>
                      </button>
                      <a
                        href={buildApiUrl(`/api/platforms/file?path=${encodeURIComponent(activeFile.path)}`)}
                        download={activeFile.name}
                        className="px-2.5 py-1 border border-[var(--crt-border)] bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] text-xs font-bold flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar</span>
                      </a>
                    </div>
                  </div>
                  <pre className="p-4 text-xs font-terminal overflow-auto max-h-[420px] leading-relaxed text-[var(--crt-ink)]">
                    <code>{activeFile.content}</code>
                  </pre>
                </>
              ) : (
                <div className="p-8 text-center text-xs text-[var(--crt-ink-dim)]">
                  Selecciona un archivo para ver su código fuente.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
