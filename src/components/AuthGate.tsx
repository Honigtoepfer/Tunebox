import React, { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  FolderGit2,
  Layers,
  Play,
} from 'lucide-react';
import { TuneboxLogo } from './TuneboxLogo';

interface AuthGateProps {
  clientId: string;
  isConnecting: boolean;
  error: string | null;
  onSaveClientId: (id: string) => void;
  onConnectGoogleDrive: (overrideClientId?: string) => void;
  onStartDemoMode: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  clientId,
  isConnecting,
  error,
  onSaveClientId,
  onConnectGoogleDrive,
  onStartDemoMode,
}) => {
  const [showSetup, setShowSetup] = useState(!clientId);
  const [draftClientId, setDraftClientId] = useState(clientId);
  const [savedFlash, setSavedFlash] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';

  useEffect(() => {
    setDraftClientId(clientId);
  }, [clientId]);

  const handleSave = () => {
    const trimmed = draftClientId.trim();
    onSaveClientId(trimmed);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 2000);
  };

  const handleConnectClick = () => {
    const trimmed = draftClientId.trim();
    if (!trimmed) {
      setShowSetup(true);
      window.setTimeout(() => inputRef.current?.focus(), 0);
      onConnectGoogleDrive('');
      return;
    }
    if (trimmed !== clientId) {
      onSaveClientId(trimmed);
    }
    onConnectGoogleDrive(trimmed);
  };

  return (
    <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="studio-surface w-full max-w-2xl rounded-2xl p-7 shadow-2xl shadow-black/70 sm:p-10">
        {/* Brand Header */}
        <div className="mb-6 flex items-center gap-3.5">
          <TuneboxLogo size={44} />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#f5f7fa] sm:text-3xl">
                Tunebox
              </h1>
            </div>
            <p className="text-xs text-[#98a1b3] sm:text-sm">
              Dein Google Drive als moderner Music Manager
            </p>
          </div>
        </div>

        <p className="mb-7 text-sm leading-relaxed text-[#cbd2df] sm:text-base">
          Die schnelle, übersichtliche Alternative zu Boombox.io — direkt auf deinem eigenen Google
          Drive Account. Organisiere Releases, Stems und Beats wie in einem Dateimanager, verwalte
          Mix-Versionen und höre deine Tracks direkt im Browser an.
        </p>

        {/* Feature Highlights */}
        <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/8 bg-[#0a0b0e]/60 p-3.5">
            <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
              <Cloud className="h-4 w-4" />
            </div>
            <div className="text-xs font-semibold text-[#f5f7fa]">100% Dein Drive</div>
            <div className="mt-0.5 text-[11px] text-[#98a1b3]">
              Alle Ordner &amp; Audio-Dateien liegen sicher in deinem Google Drive.
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#0a0b0e]/60 p-3.5">
            <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Layers className="h-4 w-4" />
            </div>
            <div className="text-xs font-semibold text-[#f5f7fa]">Einfache Versionen</div>
            <div className="mt-0.5 text-[11px] text-[#98a1b3]">
              Mix v1, v2, Master — A/B anhören, beschriften &amp; wiederherstellen.
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#0a0b0e]/60 p-3.5">
            <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <AudioWaveform className="h-4 w-4" />
            </div>
            <div className="text-xs font-semibold text-[#f5f7fa]">Sofort abspielen</div>
            <div className="mt-0.5 text-[11px] text-[#98a1b3]">
              Waveform-Player mit Playlist-Queue für nahtloses Durchhören.
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Primary Actions */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={handleConnectClick}
            disabled={isConnecting}
            className="primary-button flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Cloud className="h-4 w-4" />
            {isConnecting ? 'Verbinde mit Google Drive…' : 'Mit Google Drive verbinden'}
          </button>

          <button
            type="button"
            onClick={onStartDemoMode}
            className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/14 bg-white/[0.05] px-5 py-3 text-sm font-semibold text-[#f5f7fa] transition hover:border-white/25 hover:bg-white/[0.09]"
          >
            <Play className="h-4 w-4 text-blue-400" />
            Im Studio-Demo-Modus starten
          </button>
        </div>

        {/* Google Cloud OAuth Setup Accordion */}
        <div className="mt-6 border-t border-white/8 pt-4">
          <button
            type="button"
            onClick={() => setShowSetup((s) => !s)}
            className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-medium text-[#98a1b3] transition hover:text-white"
          >
            <span className="flex items-center gap-2">
              <FolderGit2 className="h-3.5 w-3.5 text-blue-400" />
              Google Drive OAuth Client-ID einrichten
              {clientId && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> Konfiguriert
                </span>
              )}
            </span>
            {showSetup ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showSetup && (
            <div className="mt-3.5 space-y-3 rounded-xl border border-white/8 bg-[#0a0b0e]/75 p-4 text-xs text-[#98a1b3]">
              <div>
                <label
                  htmlFor="google-client-id"
                  className="mb-1.5 block font-medium text-[#e5e9f2]"
                >
                  Google OAuth 2.0 Client-ID
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    ref={inputRef}
                    id="google-client-id"
                    type="text"
                    value={draftClientId}
                    onChange={(e) => setDraftClientId(e.target.value)}
                    placeholder="1234567890-abc...apps.googleusercontent.com"
                    className="flex-1 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 font-mono text-xs text-white placeholder-[#5c6578] focus:border-blue-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSave}
                    className="cursor-pointer rounded-lg border border-white/15 bg-white/[0.07] px-4 py-2 font-medium text-[#f5f7fa] transition hover:bg-white/[0.12]"
                  >
                    {savedFlash ? 'Gespeichert ✓' : 'Speichern'}
                  </button>
                </div>
              </div>

              <ol className="list-inside list-decimal space-y-1 text-[11px] leading-relaxed text-[#98a1b3]">
                <li>
                  Öffne die Google Cloud Console und aktiviere die{' '}
                  <strong className="text-[#f5f7fa]">Google Drive API</strong>.
                </li>
                <li>
                  Erstelle unter <em>APIs &amp; Dienste → Anmeldedaten</em> eine{' '}
                  <strong className="text-[#f5f7fa]">OAuth-Client-ID (Webanwendung)</strong>.
                </li>
                <li>
                  Füge unter <em>Autorisierte JavaScript-Quellen</em> diese URL hinzu:{' '}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 text-blue-300">
                    {originUrl}
                  </code>
                </li>
                <li>
                  Füge deine E-Mail unter <em>OAuth-Zustimmungsbildschirm → Testnutzer</em> hinzu
                  und füge die Client-ID oben ein (oder starte direkt den Studio-Demo-Modus).
                </li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
