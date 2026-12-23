import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import { LeaderboardModal } from './components/LeaderboardModal';
import { LevelCompleteModal } from './components/LevelCompleteModal';
import { LifeLostModal } from './components/LifeLostModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TitleLockup } from './components/TitleLockup';
import { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  checkPlayerHasPassword,
  fetchLeaderboardCount,
  fetchLeaderboardPage,
  getSavedDevicePlayers,
  hydrateDevicePlayers,
  LeaderboardEntry,
  LeaderboardScope,
  PlayerIdentity,
  protectPlayerWithPassword,
  readActiveDevicePlayer,
  recordRunScore,
  registerPlayerName,
  rememberDevicePlayer,
} from './firebase/leaderboard';
import { getCelestialForLevel } from './game/celestial';
import { MeteoraEngine } from './game/engine';
import {
  BONUS_SUN_CONFIG,
  HudSnapshot,
  LEVEL_DURATION_SEC,
  METEOR_LEGEND,
  STARTING_LIVES,
  STORAGE_KEYS,
  TRIPLE_CANNON_DURATION_SEC,
} from './game/types';

import backdropImg from './assets/images/orbital_backdrop_1797797777713.jpg';

const BACKDROP_URL = backdropImg;

function readInitialHighScore(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.highScore);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function readSavedPlayer(): PlayerIdentity | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.player);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerIdentity>;
    if (
      typeof parsed?.playerKey === 'string' &&
      parsed.playerKey.length >= 2 &&
      typeof parsed?.displayName === 'string' &&
      parsed.displayName.length >= 2
    ) {
      return {
        playerKey: parsed.playerKey,
        displayName: parsed.displayName,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function savePlayer(player: PlayerIdentity | null): void {
  try {
    if (player) {
      window.localStorage.setItem(STORAGE_KEYS.player, JSON.stringify(player));
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.player);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  score: 0,
  highScore: 0,
  isNewRecord: false,
  lives: STARTING_LIVES,
  level: 1,
  currentDestination: getCelestialForLevel(1),
  justReachedBody: null,
  levelRewardedLife: false,
  nextLevelSpeed: 1.14,
  levelTimeRemainingSec: LEVEL_DURATION_SEC,
  levelProgress: 0,
  speedMultiplier: 1,
  maxSpeedMultiplier: 1,
  tripleCannonSec: 0,
  destroyed: 0,
  destroyedByTier: {
    colosso: 0,
    grande: 0,
    medio: 0,
    piccolo: 0,
  },
  destroyedCelestials: 0,
  destroyedSuns: 0,
  elapsedSec: 0,
  levelBanner: null,
  levelBannerTone: 'amber',
  muted: false,
  dangerActive: false,
  lifeLostFlash: false,
  extraLifeFlash: false,
};

function LifeIcon({
  active,
  highlight,
}: {
  active: boolean;
  highlight: 'none' | 'lost' | 'gain';
}) {
  const fill = !active
    ? 'rgba(244,241,234,0.08)'
    : highlight === 'lost'
    ? '#F87171'
    : highlight === 'gain'
    ? '#FDE68A'
    : '#F4F1EA';
  const stroke = !active
    ? 'rgba(244,241,234,0.2)'
    : highlight === 'lost'
    ? '#EF4444'
    : highlight === 'gain'
    ? '#F59E0B'
    : '#F59E0B';
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      <path
        d="M9 1.8L14.5 13.8L11.2 15.2L9 13.2L6.8 15.2L3.5 13.8L9 1.8Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MeteoraEngine | null>(null);
  const submittedRunRef = useRef<boolean>(false);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    highScore: readInitialHighScore(),
  }));
  const [bgFailed, setBgFailed] = useState(false);

  // Player registration & multi-layer device-remembered profiles
  const [savedPlayers, setSavedPlayers] = useState<PlayerIdentity[]>(() => {
    const existing = getSavedDevicePlayers();
    const active = readActiveDevicePlayer() ?? readSavedPlayer();
    if (active && !existing.some((p) => p.playerKey === active.playerKey)) {
      return rememberDevicePlayer(active);
    }
    return existing;
  });
  const [player, setPlayer] = useState<PlayerIdentity | null>(
    () => readActiveDevicePlayer() ?? readSavedPlayer()
  );
  const [nameInput, setNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [editingName, setEditingName] = useState(
    () => (readActiveDevicePlayer() ?? readSavedPlayer()) === null
  );
  const [registering, setRegistering] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [welcomeBackName, setWelcomeBackName] = useState<string | null>(null);

  // Protect existing device profile with a recovery password
  const [protectOpen, setProtectOpen] = useState(false);
  const [protectPassword, setProtectPassword] = useState('');
  const [protectSaving, setProtectSaving] = useState(false);
  const [protectMessage, setProtectMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Global leaderboard modal state
  const [boardOpen, setBoardOpen] = useState(false);
  const [boardScope, setBoardScope] = useState<LeaderboardScope>('top10');
  const [boardEntries, setBoardEntries] = useState<LeaderboardEntry[]>([]);
  const [boardTotalCount, setBoardTotalCount] = useState<number | null>(null);
  const [boardHasMore, setBoardHasMore] = useState(false);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardLoadingMore, setBoardLoadingMore] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const boardLastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new MeteoraEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setAllowStart(player !== null && !editingName && !protectOpen);
  }, [player, editingName, protectOpen]);

  // Recover saved profiles from IndexedDB/cookie backup if localStorage was wiped on update
  useEffect(() => {
    let cancelled = false;
    void hydrateDevicePlayers().then(({ active, list }) => {
      if (cancelled) return;
      if (list.length > 0) setSavedPlayers(list);
      if (active) {
        setPlayer((prev) => prev ?? active);
        setEditingName((prev) => (prev && active ? false : prev));
        if (!active.hasPassword) {
          void checkPlayerHasPassword(active.playerKey).then((hasPw) => {
            if (!cancelled && hasPw) {
              const updated = { ...active, hasPassword: true };
              setSavedPlayers(rememberDevicePlayer(updated));
              setPlayer((prev) =>
                prev?.playerKey === active.playerKey ? updated : prev
              );
            }
          });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadLeaderboard = useCallback(async (scope: LeaderboardScope) => {
    setBoardLoading(true);
    setBoardError(null);
    boardLastDocRef.current = null;
    const pageSize = scope === 'top10' ? 10 : 100;
    try {
      const [page, count] = await Promise.all([
        fetchLeaderboardPage(pageSize, null),
        fetchLeaderboardCount(),
      ]);
      setBoardEntries(page.entries);
      boardLastDocRef.current = page.lastDoc;
      setBoardHasMore(scope === 'all' ? page.hasMore : false);
      setBoardTotalCount(count > 0 ? count : page.entries.length);
    } catch {
      setBoardError('Impossibile caricare la classifica. Riprova tra poco.');
    } finally {
      setBoardLoading(false);
    }
  }, []);

  const handleLoadMoreLeaderboard = useCallback(async () => {
    if (boardScope !== 'all' || !boardLastDocRef.current || boardLoadingMore) return;
    setBoardLoadingMore(true);
    try {
      const page = await fetchLeaderboardPage(100, boardLastDocRef.current);
      setBoardEntries((prev) => [...prev, ...page.entries]);
      boardLastDocRef.current = page.lastDoc;
      setBoardHasMore(page.hasMore);
    } catch {
      setBoardError('Impossibile caricare altri giocatori. Riprova.');
    } finally {
      setBoardLoadingMore(false);
    }
  }, [boardScope, boardLoadingMore]);

  const handleScopeChange = (nextScope: LeaderboardScope) => {
    if (nextScope === boardScope) return;
    setBoardScope(nextScope);
    void loadLeaderboard(nextScope);
  };

  const handleOpenLeaderboard = () => {
    setBoardOpen(true);
    void loadLeaderboard(boardScope);
  };

  // Automatically record score to global Firestore leaderboard once per completed run
  useEffect(() => {
    if (hud.state === 'PLAYING') {
      submittedRunRef.current = false;
      setSaveStatus(null);
      return;
    }

    if (hud.state === 'GAME_OVER' && !submittedRunRef.current && player) {
      submittedRunRef.current = true;
      setSaveStatus('Salvataggio in classifica...');
      void recordRunScore(player, hud.score, hud.level)
        .then((res) => {
          if (res?.improved) {
            setSaveStatus('Nuovo record salvato in classifica generale');
          } else {
            setSaveStatus('Partita registrata in classifica generale');
          }
        })
        .catch(() => {
          setSaveStatus('Impossibile aggiornare la classifica online');
        });
    }
  }, [hud.state, hud.score, hud.level, player]);

  const handleRegisterAndPlay = async (e: FormEvent) => {
    e.preventDefault();
    if (registering) return;
    setNameError(null);
    setWelcomeBackName(null);
    setRegistering(true);
    try {
      const res = await registerPlayerName(nameInput, passwordInput);
      if (res.status !== 'ok') {
        setNeedsPassword(
          res.status === 'needs_password' || res.status === 'wrong_password'
        );
        setNameError(res.error);
        return;
      }
      setSavedPlayers(rememberDevicePlayer(res.player));
      setPlayer(res.player);
      savePlayer(res.player);
      setWelcomeBackName(res.returning ? res.player.displayName : null);
      setEditingName(false);
      setNeedsPassword(false);
      setNameInput('');
      setPasswordInput('');
      engineRef.current?.startGame();
    } catch {
      setNameError('Errore di connessione. Riprova.');
    } finally {
      setRegistering(false);
    }
  };

  const handleSaveProtectPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!player || protectSaving) return;
    setProtectMessage(null);
    setProtectSaving(true);
    try {
      const res = await protectPlayerWithPassword(player, protectPassword);
      if (!res.ok) {
        setProtectMessage({ tone: 'error', text: res.error });
        return;
      }
      setSavedPlayers(rememberDevicePlayer(res.player));
      setPlayer(res.player);
      setProtectPassword('');
      setProtectMessage({
        tone: 'ok',
        text: 'Password salvata! Ora puoi rientrare anche da altri dispositivi o dalla Home.',
      });
      setTimeout(() => {
        setProtectOpen(false);
        setProtectMessage(null);
      }, 1500);
    } finally {
      setProtectSaving(false);
    }
  };

  const handleSelectSavedPlayer = (selected: PlayerIdentity) => {
    setSavedPlayers(rememberDevicePlayer(selected));
    setPlayer(selected);
    savePlayer(selected);
    setNameError(null);
    setNameInput('');
    setPasswordInput('');
    setNeedsPassword(false);
    setWelcomeBackName(selected.displayName);
    setEditingName(false);
    setProtectOpen(false);
  };

  const handleStart = () => {
    if (!player) {
      setEditingName(true);
      return;
    }
    engineRef.current?.startGame();
  };

  const handleChangeName = () => {
    setNameError(null);
    setNameInput('');
    setPasswordInput('');
    setNeedsPassword(false);
    setWelcomeBackName(null);
    setProtectOpen(false);
    setEditingName(true);
  };

  const handleContinueNextLevel = () => engineRef.current?.advanceToNextLevel();
  const handleResumeAfterLifeLost = () => engineRef.current?.resumeAfterLifeLost();
  const handlePause = () => engineRef.current?.pauseGame();
  const handleResume = () => engineRef.current?.resumeGame();
  const handleMenu = () => engineRef.current?.returnToMenu();
  const handleToggleMute = () => engineRef.current?.toggleMute();

  const isPlaying = hud.state === 'PLAYING';
  const isPaused = hud.state === 'PAUSED';
  const isLevelComplete = hud.state === 'LEVEL_COMPLETE';
  const isLifeLost = hud.state === 'LIFE_LOST';
  const isGameOver = hud.state === 'GAME_OVER';
  const isTitle = hud.state === 'TITLE_MENU';

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0B0E14] text-[#F4F1EA]">
      {/* Atmospheric generated backdrop with styled fallback */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #151B26 0%, #0B0E14 72%, #07090D 100%)',
        }}
      >
        {!bgFailed && (
          <img
            src={BACKDROP_URL}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="w-full h-full object-cover opacity-55"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,14,20,0.42) 0%, rgba(11,14,20,0.22) 55%, rgba(11,14,20,0.68) 100%)',
          }}
        />
      </div>

      {/* Isolated 60fps Game Canvas */}
      <div className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className="block w-full h-full cursor-crosshair"
          aria-label="Campo di gioco Meteora"
        />
      </div>

      {/* Active Playing / Paused / Inter-level / Life-Lost Minimal Perimeter HUD */}
      {(isPlaying || isPaused || isLevelComplete || isLifeLost) && (
        <header
          className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-start justify-between px-4 sm:px-7"
          style={{ paddingTop: 'max(0.9rem, env(safe-area-inset-top))' }}
        >
          {/* Top-left Score & Lives cluster */}
          <div className="flex flex-col">
            <div className="flex items-baseline gap-2 text-[11px] font-medium tracking-[0.06em] text-[#B8B2A6]">
              <span>Punti</span>
              {player && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="max-w-[140px] truncate text-[#E5E0D5]">
                    {player.displayName}
                  </span>
                </>
              )}
            </div>
            <span className="font-mono text-3xl sm:text-4xl font-semibold leading-none tracking-tight text-[#F4F1EA] tabular-nums">
              {hud.score.toLocaleString('it-IT')}
            </span>
            <div className="mt-1.5 flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-[#9C968A]">
                Record {hud.highScore.toLocaleString('it-IT')}
              </span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span
                className={`inline-flex items-center gap-1 transition-colors duration-200 ${
                  hud.lifeLostFlash
                    ? 'text-[#F87171]'
                    : hud.extraLifeFlash
                    ? 'text-[#FDE68A]'
                    : 'text-[#E5E0D5]'
                }`}
                aria-label={`Vite rimanenti: ${hud.lives}`}
              >
                {Array.from({ length: Math.min(6, Math.max(STARTING_LIVES, hud.lives)) }).map(
                  (_, idx) => (
                    <LifeIcon
                      key={idx}
                      active={idx < hud.lives}
                      highlight={
                        hud.lifeLostFlash ? 'lost' : hud.extraLifeFlash ? 'gain' : 'none'
                      }
                    />
                  )
                )}
                <span className="ml-1 font-semibold">{hud.lives}</span>
              </span>
            </div>

            {/* Active 5s triple-cannon readout */}
            {hud.tripleCannonSec > 0 && isPlaying && (
              <div className="mt-2.5 flex flex-col gap-1">
                <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-[#FDE047] tabular-nums">
                  Triplo cannone · {hud.tripleCannonSec.toFixed(1)}s
                </span>
                <div className="h-[2px] w-28 overflow-hidden bg-white/15">
                  <div
                    className="h-full bg-[#FDE047]"
                    style={{
                      width: `${Math.min(100, (hud.tripleCannonSec / TRIPLE_CANNON_DURATION_SEC) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Center level-up / milestone unlock banner */}
          {hud.levelBanner && isPlaying && (
            <div
              className={`animate-overlay-reveal hidden md:flex items-center gap-2 pt-1 font-display text-2xl font-semibold tracking-[0.06em] ${
                hud.levelBannerTone === 'bonus' ? 'text-[#FDE68A]' : 'text-[#FBBF24]'
              }`}
            >
              <span>{hud.levelBanner}</span>
            </div>
          )}

          {/* Top-right Level, 1-min Progress, Speed & Controls */}
          <div className="flex items-start gap-3 sm:gap-7">
            <div className="flex flex-col items-end">
              <div className="flex items-baseline gap-1.5 sm:gap-2 text-[11px] font-medium tracking-[0.04em] text-[#B8B2A6] tabular-nums">
                <span>Liv. {hud.level}</span>
                <span aria-hidden="true">·</span>
                <span className="max-w-[96px] sm:max-w-[140px] truncate text-[#E5E0D5]">
                  {hud.currentDestination.name}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{formatDuration(hud.levelTimeRemainingSec)}</span>
              </div>
              <span
                className={`font-mono text-2xl sm:text-3xl font-semibold leading-none tabular-nums transition-colors duration-200 ${
                  hud.dangerActive ? 'text-[#F87171]' : 'text-[#FBBF24]'
                }`}
              >
                {hud.speedMultiplier.toFixed(1)}×
              </span>
              <div className="mt-1.5 h-[2px] w-20 sm:w-24 overflow-hidden bg-white/12">
                <div
                  className="h-full bg-[#F59E0B] transition-all duration-150"
                  style={{ width: `${Math.round(hud.levelProgress * 100)}%` }}
                />
              </div>
              {hud.dangerActive && isPlaying && (
                <span className="mt-1 text-[11px] font-medium tracking-[0.04em] text-[#F87171]">
                  Limite vicino
                </span>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={hud.muted ? 'Attiva audio' : 'Disattiva audio'}
                title={hud.muted ? 'Attiva audio (M)' : 'Disattiva audio (M)'}
                className="flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#121720]/85 text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
              >
                {hud.muted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={isPaused ? handleResume : handlePause}
                aria-label={isPaused ? 'Riprendi partita' : 'Metti in pausa'}
                title={isPaused ? 'Riprendi (Esc)' : 'Pausa (Esc)'}
                className="flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#121720]/85 text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
              >
                {isPaused ? (
                  <Play className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Mobile transient level / power-up banner */}
      {isPlaying && hud.levelBanner && (
        <div
          className={`pointer-events-none fixed inset-x-0 z-10 flex justify-center px-4 md:hidden animate-overlay-reveal font-display text-xl font-semibold tracking-[0.06em] ${
            hud.levelBannerTone === 'bonus' ? 'text-[#FDE68A]' : 'text-[#FBBF24]'
          }`}
          style={{ top: 'calc(max(0.9rem, env(safe-area-inset-top)) + 78px)' }}
        >
          <span className="text-center">{hud.levelBanner}</span>
        </div>
      )}

      {/* Title Screen Overlay over live orbital canvas */}
      {isTitle && (
        <main
          className="fixed inset-0 z-20 flex flex-col items-center justify-center overflow-y-auto px-5 py-16 sm:px-6"
          style={{ touchAction: 'pan-y' }}
        >
          {/* Top-right quiet install, leaderboard & audio controls */}
          <div
            className="fixed right-4 sm:right-7 flex items-center gap-2"
            style={{ top: 'max(0.9rem, env(safe-area-inset-top))' }}
          >
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleOpenLeaderboard}
              className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg border border-white/12 bg-[#121720]/75 px-3.5 text-xs font-medium text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trophy className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
              Classifica
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={hud.muted ? 'Attiva audio' : 'Disattiva audio'}
              className="flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-white/12 bg-[#121720]/75 text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
            >
              {hud.muted ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="animate-overlay-reveal flex max-w-xl flex-col items-center text-center">
            <TitleLockup />

            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#C7C2B8]">
              Hai 3 vite per raggiungere la Luna, i pianeti e le galassie. Ogni nuovo corpo celeste
              si unisce ai meteoriti; colpisci il sole bonus per il triplo cannone.
            </p>

            {/* Name Registration / Saved Device Profiles OR Returning Player Play Action */}
            {editingName || !player ? (
              <form
                onSubmit={handleRegisterAndPlay}
                className="mt-7 flex w-full max-w-sm flex-col items-center gap-2.5"
                noValidate
              >
                {savedPlayers.length > 0 && (
                  <div className="mb-1 flex w-full flex-col items-center gap-2">
                    <span className="text-[11px] font-medium tracking-[0.05em] text-[#9C968A]">
                      Profili su questo dispositivo
                    </span>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {savedPlayers.map((saved) => {
                        const isActive = player?.playerKey === saved.playerKey;
                        return (
                          <button
                            key={saved.playerKey}
                            type="button"
                            onClick={() => handleSelectSavedPlayer(saved)}
                            className={`h-11 sm:h-9 rounded-lg border px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              isActive
                                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FDE68A]'
                                : 'border-white/14 bg-[#121720]/85 text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24]'
                            }`}
                          >
                            {saved.displayName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex w-full gap-2">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (nameError) setNameError(null);
                      if (needsPassword) setNeedsPassword(false);
                    }}
                    placeholder={
                      savedPlayers.length > 0 ? 'Nuovo nome o già tuo' : 'Inserisci il tuo nome'
                    }
                    aria-label="Nome giocatore"
                    autoComplete="username"
                    maxLength={20}
                    autoFocus
                    disabled={registering}
                    className="h-12 min-w-0 flex-1 rounded-lg border border-white/18 bg-[#121720]/90 px-4 text-base sm:text-sm text-[#F4F1EA] placeholder:text-[#8E897E] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/40 disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={registering}
                    className="h-12 rounded-lg bg-[#F59E0B] px-6 text-sm font-semibold text-[#0B0E14] shadow-lg shadow-amber-500/15 hover:bg-[#FBBF24] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] disabled:opacity-60 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {registering ? 'Controllo...' : 'Gioca'}
                  </button>
                </div>

                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder={
                    needsPassword
                      ? 'Inserisci la password del profilo'
                      : 'Password opzionale (recupero su Home/altri dispositivi)'
                  }
                  aria-label="Password di recupero opzionale"
                  autoComplete={needsPassword ? 'current-password' : 'new-password'}
                  maxLength={40}
                  disabled={registering}
                  className={`h-11 w-full rounded-lg border bg-[#121720]/85 px-4 text-base sm:text-sm text-[#F4F1EA] placeholder:text-[#8E897E] focus:border-[#F59E0B] focus:outline-none focus:ring-2 focus:ring-[#F59E0B]/40 disabled:opacity-60 ${
                    needsPassword ? 'border-[#F59E0B]/70' : 'border-white/14'
                  }`}
                />

                {nameError ? (
                  <p className="text-xs font-medium text-[#F87171]" role="alert">
                    {nameError}
                  </p>
                ) : (
                  <p className="text-xs text-[#8E897E]">
                    Con una password puoi recuperare il tuo nome anche dopo aggiornamenti o su un altro dispositivo.
                  </p>
                )}

                {player && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingName(false);
                      setNeedsPassword(false);
                      setPasswordInput('');
                      setNameError(null);
                    }}
                    className="mt-1 text-xs text-[#9C968A] underline-offset-4 hover:text-[#F4F1EA] hover:underline cursor-pointer"
                  >
                    Annulla e resta come {player.displayName}
                  </button>
                )}
              </form>
            ) : (
              <div className="mt-7 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={handleStart}
                  className="min-w-[210px] rounded-lg bg-[#F59E0B] px-10 py-3.5 text-base font-semibold tracking-[0.02em] text-[#0B0E14] shadow-lg shadow-amber-500/15 hover:bg-[#FBBF24] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0E14] transition-all duration-150 cursor-pointer whitespace-nowrap"
                >
                  Gioca
                </button>

                <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#9C968A]">
                  <span>
                    {welcomeBackName === player.displayName ? 'Bentornato,' : 'Pilota:'}{' '}
                    <strong className="font-medium text-[#E5E0D5]">{player.displayName}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={handleChangeName}
                    className="text-[#FBBF24] underline-offset-4 hover:underline cursor-pointer"
                  >
                    {savedPlayers.length > 1 ? 'Cambia profilo' : 'Nuovo / Cambia nome'}
                  </button>
                  {!player.hasPassword && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setProtectOpen((v) => !v);
                          setProtectMessage(null);
                        }}
                        className="text-[#C7C2B8] underline-offset-4 hover:text-[#F4F1EA] hover:underline cursor-pointer"
                      >
                        Imposta password
                      </button>
                    </>
                  )}
                </div>

                {protectOpen && !player.hasPassword && (
                  <form
                    onSubmit={handleSaveProtectPassword}
                    className="mt-1 flex w-full max-w-xs flex-col items-center gap-2 rounded-lg border border-white/12 bg-[#121720]/90 p-3"
                  >
                    <div className="flex w-full gap-2">
                      <input
                        type="password"
                        value={protectPassword}
                        onChange={(e) => {
                          setProtectPassword(e.target.value);
                          setProtectMessage(null);
                        }}
                        placeholder="Password (min 4 caratteri)"
                        aria-label="Nuova password di recupero"
                        autoComplete="new-password"
                        maxLength={40}
                        disabled={protectSaving}
                        className="h-10 min-w-0 flex-1 rounded-lg border border-white/16 bg-[#0B0E14] px-3 text-base sm:text-xs text-[#F4F1EA] placeholder:text-[#8E897E] focus:border-[#F59E0B] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={protectSaving}
                        className="h-10 rounded-lg bg-[#F59E0B] px-3.5 text-xs font-semibold text-[#0B0E14] hover:bg-[#FBBF24] cursor-pointer whitespace-nowrap"
                      >
                        {protectSaving ? '...' : 'Salva'}
                      </button>
                    </div>
                    {protectMessage && (
                      <p
                        className={`text-[11px] ${
                          protectMessage.tone === 'ok' ? 'text-[#34D399]' : 'text-[#F87171]'
                        }`}
                      >
                        {protectMessage.text}
                      </p>
                    )}
                  </form>
                )}
              </div>
            )}

            {/* Clean unboxed size-to-points legend (zero pills) */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/10 pt-5">
              {METEOR_LEGEND.map((item) => (
                <div key={item.id} className="flex items-center gap-2">
                  <svg
                    width={item.previewPx + 2}
                    height={item.previewPx + 2}
                    viewBox="-14 -14 28 28"
                    aria-hidden="true"
                  >
                    <polygon
                      points="-9,-4 -2,-10 7,-6 10,2 3,10 -6,7"
                      fill="#2B2F38"
                      stroke={item.accent}
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="text-xs text-[#B8B2A6]">{item.label}</span>
                  <span className="font-mono text-xs font-semibold text-[#F4F1EA] tabular-nums">
                    {item.points}
                  </span>
                </div>
              ))}
            </div>

            <p className="mt-5 font-mono text-[11px] sm:text-xs tracking-[0.02em] text-[#8E897E]">
              ← → / A D Muovi · Spazio / Click Spara (-1 pt/colpo) · Trascina su touch · Esc Pausa
            </p>
          </div>
        </main>
      )}

      {/* Pause Modal */}
      {isPaused && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#07090D]/72 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
        >
          <div className="animate-overlay-reveal w-full max-w-sm rounded-xl border border-white/12 bg-[#121720] p-7 text-center shadow-2xl">
            <h2
              id="pause-title"
              className="font-display text-4xl font-bold tracking-[0.08em] text-[#F4F1EA]"
            >
              Pausa
            </h2>
            <p className="mt-1.5 font-mono text-xs text-[#9C968A] tabular-nums">
              {hud.score.toLocaleString('it-IT')} pt · Livello {hud.level} · {hud.speedMultiplier.toFixed(1)}×
            </p>

            <div className="mt-7 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleResume}
                className="w-full rounded-lg bg-[#F59E0B] px-5 py-3 text-sm font-semibold text-[#0B0E14] hover:bg-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] transition-colors cursor-pointer"
              >
                Riprendi
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="w-full rounded-lg border border-white/12 bg-transparent px-5 py-2.5 text-sm font-medium text-[#E5E0D5] hover:border-white/25 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
              >
                Ricomincia
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="w-full rounded-lg px-5 py-2 text-sm font-medium text-[#9C968A] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
              >
                Menu principale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Level Complete Pause Modal (manual confirmation to proceed) */}
      <LevelCompleteModal
        open={isLevelComplete}
        completedLevel={hud.level}
        reachedBody={hud.justReachedBody}
        nextDestination={getCelestialForLevel(hud.level + 1)}
        rewardedLife={hud.levelRewardedLife}
        score={hud.score}
        lives={hud.lives}
        nextSpeed={hud.nextLevelSpeed}
        onContinue={handleContinueNextLevel}
      />

      {/* Life Lost Pause Modal (same level, cleared screen) */}
      <LifeLostModal
        open={isLifeLost}
        level={hud.level}
        destination={hud.currentDestination}
        lives={hud.lives}
        score={hud.score}
        timeRemainingLabel={formatDuration(hud.levelTimeRemainingSec)}
        onContinue={handleResumeAfterLifeLost}
      />

      {/* Game Over Modal */}
      {isGameOver && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#07090D]/76 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
        >
          <div
            className="animate-overlay-reveal max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-white/12 bg-[#121720] p-6 sm:p-8 text-center shadow-2xl"
            style={{ touchAction: 'pan-y' }}
          >
            <p className="text-xs font-medium tracking-[0.06em] text-[#F87171]">
              Hai esaurito tutte le vite
            </p>
            <h2
              id="gameover-title"
              className="mt-1 font-display text-4xl font-bold tracking-[0.08em] text-[#F4F1EA]"
            >
              Partita terminata
            </h2>

            {/* Hero final score */}
            <div className="mt-5 border-y border-white/10 py-5">
              <span className="block text-[11px] font-medium tracking-[0.06em] text-[#9C968A]">
                {player ? `Punteggio di ${player.displayName}` : 'Punteggio finale'}
              </span>
              <span className="mt-1 block font-mono text-5xl font-semibold tracking-tight text-[#F4F1EA] tabular-nums">
                {hud.score.toLocaleString('it-IT')}
              </span>
              <span
                className={`mt-2 block font-mono text-xs tabular-nums ${
                  hud.isNewRecord ? 'text-[#FBBF24]' : 'text-[#9C968A]'
                }`}
              >
                {saveStatus ??
                  (hud.isNewRecord
                    ? 'Nuovo record personale'
                    : `Record: ${hud.highScore.toLocaleString('it-IT')} pt`)}
              </span>
            </div>

            {/* Compact unboxed run breakdown */}
            <div className="mt-5 grid grid-cols-4 gap-3 text-center">
              <div>
                <span className="block text-[11px] text-[#9C968A]">Distrutti</span>
                <span className="mt-0.5 block font-mono text-base font-semibold text-[#F4F1EA] tabular-nums">
                  {hud.destroyed}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[#9C968A]">Livello</span>
                <span className="mt-0.5 block font-mono text-base font-semibold text-[#F4F1EA] tabular-nums">
                  {hud.level}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[#9C968A]">Vel. max</span>
                <span className="mt-0.5 block font-mono text-base font-semibold text-[#FBBF24] tabular-nums">
                  {hud.maxSpeedMultiplier.toFixed(1)}×
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[#9C968A]">Tempo</span>
                <span className="mt-0.5 block font-mono text-base font-semibold text-[#F4F1EA] tabular-nums">
                  {formatDuration(hud.elapsedSec)}
                </span>
              </div>
            </div>

            {/* Breakdown by size, celestial bodies & bonus suns */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#9C968A] tabular-nums">
              {METEOR_LEGEND.map((item) => (
                <span key={item.id}>
                  <span style={{ color: item.accent }}>{item.label.slice(0, 3)}.</span>{' '}
                  {hud.destroyedByTier[item.id]}
                </span>
              ))}
              {hud.destroyedCelestials > 0 && (
                <span>
                  <span className="text-[#C4B5FD]">Cor.</span> {hud.destroyedCelestials}
                </span>
              )}
              {hud.destroyedSuns > 0 && (
                <span>
                  <span style={{ color: BONUS_SUN_CONFIG.accent }}>Sol.</span> {hud.destroyedSuns}
                </span>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F59E0B] px-5 py-3 text-sm font-semibold text-[#0B0E14] hover:bg-[#FBBF24] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] transition-all cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Gioca ancora
              </button>
              <button
                type="button"
                onClick={handleOpenLeaderboard}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/12 px-5 py-2.5 text-sm font-medium text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
              >
                <Trophy className="h-4 w-4" aria-hidden="true" />
                Vedi classifica generale
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="w-full rounded-lg px-5 py-2 text-sm font-medium text-[#9C968A] hover:text-[#F4F1EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer"
              >
                Menu principale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Leaderboard Modal */}
      <LeaderboardModal
        open={boardOpen}
        scope={boardScope}
        entries={boardEntries}
        totalCount={boardTotalCount}
        hasMore={boardHasMore}
        loading={boardLoading}
        loadingMore={boardLoadingMore}
        error={boardError}
        currentPlayerKey={player?.playerKey ?? null}
        onScopeChange={handleScopeChange}
        onLoadMore={() => void handleLoadMoreLeaderboard()}
        onClose={() => setBoardOpen(false)}
        onRetry={() => void loadLeaderboard(boardScope)}
      />
    </div>
  );
}
