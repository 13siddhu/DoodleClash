import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Loader2,
  LogOut,
  Play,
  Users,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { Alert, Badge, Button } from '@/components/UI';
import { DrawingCanvas, type DrawingCanvasHandle } from './canvas/DrawingCanvas';
import { FinalLeaderboard } from './components/FinalLeaderboard';
import { GuessFeed, type FeedEntry } from './components/GuessFeed';
import { PlayerList } from './components/PlayerList';
import { RoundSummary } from './components/RoundSummary';
import { WordSelectorModal } from './components/WordSelectorModal';
import { createGameSocket } from './socket/gameSocket';
import type {
  AckResult,
  DrawStrokePayload,
  GameEndedEvent,
  JoinRoomAckData,
  RoomPublicState,
  RoundEndedEvent,
} from './types';

function computeRemainingSeconds(endsAtIso: string | null | undefined): number {
  if (!endsAtIso) return 0;
  return Math.max(0, Math.ceil((new Date(endsAtIso).getTime() - Date.now()) / 1000));
}

export function GameRoomPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const socketRef = useRef<Socket | null>(null);
  const canvasRef = useRef<DrawingCanvasHandle | null>(null);

  const [connected, setConnected] = useState(false);
  const [joining, setJoining] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [drawerWordOptions, setDrawerWordOptions] = useState<string[] | null>(null);
  const [drawerSecretWord, setDrawerSecretWord] = useState<string | null>(null);
  const [roundEnded, setRoundEnded] = useState<RoundEndedEvent | null>(null);
  const [gameEnded, setGameEnded] = useState<GameEndedEvent | null>(null);
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [selectionSecondsLeft, setSelectionSecondsLeft] = useState(0);

  const appendFeed = useCallback((entry: Omit<FeedEntry, 'id'>) => {
    setFeed((prev) => [
      ...prev.slice(-60),
      { ...entry, id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}` },
    ]);
  }, []);

  // Smooth client display timer derived strictly from server endsAt timestamps
  useEffect(() => {
    const endsAt = room?.currentRound?.endsAt;
    const selectionEndsAt = room?.currentRound?.selectionEndsAt;
    const update = () => {
      setSecondsLeft(computeRemainingSeconds(endsAt));
      setSelectionSecondsLeft(computeRemainingSeconds(selectionEndsAt));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [room?.currentRound?.endsAt, room?.currentRound?.selectionEndsAt]);

  useEffect(() => {
    if (!code) return;
    const socket = createGameSocket();
    socketRef.current = socket;

    const joinChannel = () => {
      setJoining(true);
      socket.emit(
        'room:join',
        { roomCode: code.toUpperCase() },
        (res: AckResult<JoinRoomAckData>) => {
          setJoining(false);
          if (!res?.ok || !res.data) {
            setError(res?.error?.message ?? 'Could not join this game room.');
            return;
          }
          setError(null);
          setRoom(res.data.room);
          setDrawerWordOptions(res.data.drawerWordOptions ?? null);
          setDrawerSecretWord(res.data.drawerSecretWord ?? null);
          // Replay buffered strokes on initial join or reconnect
          window.requestAnimationFrame(() => {
            canvasRef.current?.replayStrokes(res.data!.strokes);
          });
        },
      );
    };

    socket.on('connect', () => {
      setConnected(true);
      joinChannel();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', (err) => {
      setConnected(false);
      setJoining(false);
      setError(`Realtime connection failed: ${err.message}`);
    });

    socket.on('room:state', (nextState: RoomPublicState) => {
      setRoom(nextState);
    });

    socket.on('player:joined', ({ player }) => {
      appendFeed({ kind: 'system', text: `${player.displayName} joined the room` });
    });

    socket.on('player:left', ({ displayName, reason }) => {
      appendFeed({
        kind: 'system',
        text:
          reason === 'disconnected'
            ? `${displayName} disconnected (waiting to reconnect…)`
            : `${displayName} left the room`,
      });
    });

    socket.on('game:started', ({ state }) => {
      setRoom(state);
      setRoundEnded(null);
      setGameEnded(null);
      setFeed([]);
      appendFeed({ kind: 'system', text: 'Game started! Get ready to draw and guess.' });
    });

    socket.on('round:started', ({ round, drawerWordOptions: opts, drawerSecretWord: word }) => {
      setRoundEnded(null);
      setDrawerWordOptions(opts ?? null);
      setDrawerSecretWord(word ?? null);
      if (round.status === 'SELECTING_WORD') {
        canvasRef.current?.clearCanvas();
        appendFeed({
          kind: 'system',
          text: `Round ${round.roundNumber}: ${round.drawerName} is picking a secret word…`,
        });
      } else if (round.status === 'DRAWING') {
        canvasRef.current?.clearCanvas();
        appendFeed({
          kind: 'system',
          text: `Round ${round.roundNumber}: ${round.drawerName} started drawing!`,
        });
      }
    });

    socket.on('round:timer', ({ remainingSeconds }) => {
      setSecondsLeft(remainingSeconds);
    });

    socket.on('draw:stroke', (stroke: DrawStrokePayload) => {
      canvasRef.current?.applyRemoteStroke(stroke);
    });

    socket.on('draw:cleared', () => {
      canvasRef.current?.clearCanvas();
    });

    socket.on('guess:correct', ({ displayName, pointsAwarded, secondsRemaining }) => {
      appendFeed({
        kind: 'correct',
        text: `${displayName} guessed it! (${secondsRemaining}s left)`,
        points: pointsAwarded,
      });
    });

    socket.on('guess:incorrect', ({ message }) => {
      appendFeed({ kind: 'incorrect', text: message });
    });

    socket.on('round:ended', (event: RoundEndedEvent) => {
      setRoundEnded(event);
      setDrawerWordOptions(null);
      setDrawerSecretWord(null);
      appendFeed({
        kind: 'system',
        text: `Round ${event.roundNumber} ended — word was "${event.secretWord}".`,
      });
    });

    socket.on('game:ended', (event: GameEndedEvent) => {
      setGameEnded(event);
      setRoundEnded(null);
      setDrawerWordOptions(null);
      setDrawerSecretWord(null);
    });

    socket.connect();

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code, appendFeed]);

  const currentPlayer = room?.players.find((p) => p.userId === user?.id) ?? null;
  const connectedPlayerCount =
    room?.players.filter((p) => p.status !== 'DISCONNECTED' && p.status !== 'LEFT').length ?? 0;
  const isHost = Boolean(room && user && room.hostUserId === user.id);
  const currentRound = room?.currentRound ?? null;
  const isDrawer = Boolean(currentRound && user && currentRound.drawerUserId === user.id);
  const canDraw = Boolean(isDrawer && currentRound?.status === 'DRAWING' && connected);
  const canGuess = Boolean(
    !isDrawer &&
      currentRound?.status === 'DRAWING' &&
      !currentPlayer?.hasGuessedCorrectly &&
      connected,
  );

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins
    }
  };

  const handleToggleReady = () => {
    if (!room || !currentPlayer) return;
    socketRef.current?.emit('game:ready', {
      roomId: room.roomId,
      ready: !currentPlayer.isReady,
    });
  };

  const handleStartGame = () => {
    if (!room) return;
    setError(null);
    socketRef.current?.emit('game:start', { roomId: room.roomId }, (res: AckResult) => {
      if (!res?.ok) setError(res?.error?.message ?? 'Unable to start game.');
    });
  };

  const handleSelectWord = (word: string) => {
    if (!room || !currentRound) return;
    socketRef.current?.emit(
      'word:select',
      { roomId: room.roomId, roundId: currentRound.roundId, word },
      (res: AckResult) => {
        if (!res?.ok) setError(res?.error?.message ?? 'Could not select word.');
      },
    );
  };

  const handleEmitStroke = useCallback((stroke: DrawStrokePayload) => {
    socketRef.current?.emit('draw:stroke', stroke);
  }, []);

  const handleClearCanvas = useCallback(() => {
    if (!room || !currentRound) return;
    socketRef.current?.emit('draw:clear', {
      roomId: room.roomId,
      roundId: currentRound.roundId,
    });
  }, [room, currentRound]);

  const handleSubmitGuess = (guess: string) => {
    if (!room || !currentRound) return;
    socketRef.current?.emit(
      'guess:submit',
      { roomId: room.roomId, roundId: currentRound.roundId, guess },
      (res: AckResult) => {
        if (!res?.ok) {
          appendFeed({ kind: 'incorrect', text: res?.error?.message ?? 'Guess rejected.' });
        }
      },
    );
  };

  const handleNextRound = () => {
    if (!room) return;
    socketRef.current?.emit('game:next-round', { roomId: room.roomId }, (res: AckResult) => {
      if (!res?.ok) setError(res?.error?.message ?? 'Could not advance round.');
    });
  };

  const handleLeave = () => {
    if (room && socketRef.current?.connected) {
      socketRef.current.emit('room:leave', { roomId: room.roomId }, () => {
        navigate('/play');
      });
      return;
    }
    navigate('/play');
  };

  if (joining && !room) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-6">
        <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
        <p className="text-sm font-semibold text-slate-600">Connecting to room {code}…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Game Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Leave
            </button>
            <div>
              <p className="font-display text-base font-bold leading-none text-slate-900">
                {room?.name ?? `Room ${code}`}
              </p>
              {room && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="mt-0.5 inline-flex cursor-pointer items-center gap-1 font-mono text-xs font-bold text-brand-600 hover:text-brand-700"
                >
                  #{room.code}
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : ''}
                </button>
              )}
            </div>
          </div>

          {currentRound && room?.status === 'IN_PROGRESS' && (
            <div className="flex flex-1 flex-col items-center justify-center sm:flex-none">
              <div className="flex items-center gap-2">
                <Badge tone="brand">
                  Round {currentRound.roundNumber}/{currentRound.totalRounds}
                </Badge>
                {currentRound.status === 'DRAWING' && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-bold ${
                      secondsLeft <= 10
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {secondsLeft}s
                  </span>
                )}
              </div>
              {currentRound.status === 'DRAWING' && (
                <p className="mt-1 font-mono text-sm font-bold tracking-[0.22em] text-slate-900 sm:text-base">
                  {isDrawer && drawerSecretWord ? (
                    <span className="tracking-normal text-brand-700">
                      Draw: <span className="capitalize">{drawerSecretWord}</span>
                    </span>
                  ) : (
                    currentRound.wordHint
                  )}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            {!connected && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                <WifiOff className="h-3.5 w-3.5" />
                Reconnecting…
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:py-6">
        {error && (
          <div className="mb-4 space-y-3">
            <Alert variant="error">{error}</Alert>
            {!room && (
              <Link
                to="/play"
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand-600 hover:text-brand-700"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Game Lobby
              </Link>
            )}
          </div>
        )}

        {/* Drawer Word Selector Overlay */}
        {isDrawer &&
          currentRound?.status === 'SELECTING_WORD' &&
          drawerWordOptions &&
          drawerWordOptions.length > 0 && (
            <WordSelectorModal
              options={drawerWordOptions}
              remainingSeconds={selectionSecondsLeft}
              onSelect={handleSelectWord}
            />
          )}

        {/* Final Leaderboard */}
        {gameEnded && room?.status === 'COMPLETED' && <FinalLeaderboard result={gameEnded} />}

        {/* Waiting Lobby */}
        {room && room.status === 'WAITING' && (
          <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1fr_340px]">
            <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <Badge tone="green">Waiting Lobby</Badge>
                  <h1 className="mt-2 font-display text-3xl font-bold text-slate-900">
                    {room.name}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Share room code <strong className="font-mono text-slate-900">{room.code}</strong>{' '}
                    with colleagues in your company. Minimum {room.minPlayers} players required.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 px-5 py-3 font-mono text-2xl font-bold tracking-widest text-brand-700 transition hover:bg-brand-100"
                >
                  {room.code}
                  {copied ? <Check className="h-5 w-5 text-emerald-600" /> : <Copy className="h-5 w-5" />}
                </button>
              </div>

              <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">Players</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 font-bold text-slate-900">
                    <Users className="h-4 w-4 text-brand-600" />
                    {room.players.length} / {room.maxPlayers}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Round Duration</p>
                  <p className="mt-1 font-bold text-slate-900">{room.roundDurationSeconds} seconds</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Scoring</p>
                  <p className="mt-1 font-bold text-slate-900">500 + 10×s • +100 drawer</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                {!isHost && (
                  <Button
                    variant={currentPlayer?.isReady ? 'outline' : 'secondary'}
                    size="lg"
                    onClick={handleToggleReady}
                  >
                    <Check className="h-4 w-4" />
                    {currentPlayer?.isReady ? 'Ready!' : 'Mark Ready'}
                  </Button>
                )}

                {isHost && (
                  <Button
                    size="lg"
                    onClick={handleStartGame}
                    disabled={connectedPlayerCount < room.minPlayers || !connected}
                  >
                    <Play className="h-4 w-4" />
                    Start Game
                    {connectedPlayerCount < room.minPlayers
                      ? ` (Need ${room.minPlayers - connectedPlayerCount} more)`
                      : ''}
                  </Button>
                )}
              </div>
            </div>

            <PlayerList players={room.players} currentUserId={user?.id} showReadyStatus />
          </div>
        )}

        {/* Active Round / Round Summary */}
        {room && (room.status === 'IN_PROGRESS' || room.status === 'ROUND_END') && (
          <div className="grid gap-4 lg:grid-cols-[240px_1fr_290px]">
            <div className="order-2 lg:order-1">
              <PlayerList players={room.players} currentUserId={user?.id} />
            </div>

            <div className="order-1 space-y-4 lg:order-2">
              {room.status === 'ROUND_END' && roundEnded ? (
                <RoundSummary
                  summary={roundEnded}
                  isHost={isHost}
                  onNextRound={handleNextRound}
                />
              ) : (
                <>
                  {currentRound?.status === 'SELECTING_WORD' && !isDrawer && (
                    <div className="flex items-center justify-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-800">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {currentRound.drawerName} is choosing a secret word…
                    </div>
                  )}

                  <DrawingCanvas
                    ref={canvasRef}
                    roomId={room.roomId}
                    roundId={currentRound?.roundId ?? null}
                    canDraw={canDraw}
                    onEmitStroke={handleEmitStroke}
                    onClearCanvas={handleClearCanvas}
                  />
                </>
              )}
            </div>

            <div className="order-3">
              <GuessFeed
                entries={feed}
                canGuess={canGuess}
                hasGuessedCorrectly={Boolean(currentPlayer?.hasGuessedCorrectly)}
                isDrawer={isDrawer}
                disabledReason={
                  !connected
                    ? 'Reconnecting…'
                    : currentRound?.status === 'SELECTING_WORD'
                      ? 'Waiting for drawer…'
                      : 'Round ended'
                }
                onSubmitGuess={handleSubmitGuess}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

