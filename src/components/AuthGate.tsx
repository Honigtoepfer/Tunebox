import React from 'react';
import {
  AudioWaveform,
  Cloud,
  Layers,
  Loader2,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { TuneboxLogo } from './TuneboxLogo';

interface AuthGateProps {
  isConnecting: boolean;
  error: string | null;
  bffConfigured: boolean;
  hasLegacyClientId: boolean;
  onConnectGoogleDrive: () => void;
  onStartDemoMode: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  isConnecting,
  error,
  bffConfigured,
  hasLegacyClientId,
  onConnectGoogleDrive,
  onStartDemoMode,
}) => {
  const showSetupWarning = !bffConfigured && !hasLegacyClientId && Boolean(error);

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
            <div>{error}</div>
            {showSetupWarning && (
              <div className="mt-1.5 text-[11px] text-rose-200/80">
                Für das Produktions-Hosting auf Vercel müssen{' '}
                <code className="rounded bg-white/10 px-1 py-0.5">GOOGLE_CLIENT_ID</code>,{' '}
                <code className="rounded bg-white/10 px-1 py-0.5">GOOGLE_CLIENT_SECRET</code> und{' '}
                <code className="rounded bg-white/10 px-1 py-0.5">SESSION_SECRET</code>{' '}
                konfiguriert sein (siehe <code className="rounded bg-white/10 px-1 py-0.5">VERCEL_AUTH_SETUP.md</code>).
              </div>
            )}
          </div>
        )}

        {/* Primary Actions */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onConnectGoogleDrive}
            disabled={isConnecting}
            className="primary-button flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isConnecting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Cloud className="h-4 w-4" />
            )}
            {isConnecting ? 'Verbinde mit Google…' : 'Mit Google anmelden'}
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

        <div className="mt-5 flex items-start gap-2 border-t border-white/8 pt-4 text-[11px] leading-relaxed text-[#8b94a8]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>
            Einfach mit deinem Google-Konto anmelden — deine Dateien bleiben privat in deinem
            Google Drive und du bleibst automatisch eingeloggt.
          </span>
        </div>
      </div>
    </div>
  );
};
