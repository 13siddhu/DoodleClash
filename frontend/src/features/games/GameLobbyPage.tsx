import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Gamepad2, Loader2, Plus, RefreshCw, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Badge, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { RoomPublicState } from './types';

function roomStatusTone(status: string): 'green' | 'amber' | 'brand' | 'slate' {
  switch (status) {
    case 'WAITING':
      return 'green';
    case 'IN_PROGRESS':
    case 'ROUND_END':
      return 'brand';
    case 'COMPLETED':
      return 'slate';
    default:
      return 'amber';
  }
}

export function GameLobbyPage() {
  const { activeCompanyId, activeMembership } = useAuth();
  const navigate = useNavigate();

  const [rooms, setRooms] = useState<RoomPublicState[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [roomName, setRoomName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [roundDuration, setRoundDuration] = useState(60);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  const loadRooms = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ rooms: RoomPublicState[] }>('/rooms');
      setRooms(res.rooms);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load company game rooms.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ room: RoomPublicState }>('/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: roomName,
          maxPlayers,
          roundDurationSeconds: roundDuration,
        }),
      });
      navigate(`/play/${res.room.code}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not create game room.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    setJoining(true);
    setError(null);
    try {
      const res = await apiRequest<{ room: RoomPublicState }>('/rooms/join', {
        method: 'POST',
        body: JSON.stringify({ code: cleaned }),
      });
      navigate(`/play/${res.room.code}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to join room with that code.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {activeMembership?.companyName ?? 'Company Arena'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
              Doodle Clash Arena
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Create a private company room or join teammates using a 6-character room code.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={loadRooms} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Create Room */}
          <form
            onSubmit={handleCreate}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-xs">
                <Plus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Create Instant Game</h2>
                <p className="text-xs text-slate-500">3–8 players • Only visible to your company</p>
              </div>
            </div>

            <TextField
              label="Room name"
              placeholder="Friday Design Warmup"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              required
              minLength={2}
              maxLength={80}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="max-players" className="block text-sm font-semibold text-slate-700">
                  Max players
                </label>
                <select
                  id="max-players"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
                >
                  {[3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} players
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="round-duration" className="block text-sm font-semibold text-slate-700">
                  Round timer
                </label>
                <select
                  id="round-duration"
                  value={roundDuration}
                  onChange={(e) => setRoundDuration(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
                >
                  <option value={45}>45 seconds</option>
                  <option value={60}>60 seconds (default)</option>
                  <option value={90}>90 seconds</option>
                </select>
              </div>
            </div>

            <Button type="submit" className="w-full" size="lg" loading={creating}>
              <Gamepad2 className="h-4 w-4" />
              Create Game Room
            </Button>
          </form>

          {/* Join Room by Code */}
          <form
            onSubmit={handleJoinByCode}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                  <ArrowRight className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Join with Room Code</h2>
                  <p className="text-xs text-slate-500">
                    Enter the code shared by a colleague in your workspace
                  </p>
                </div>
              </div>

              <TextField
                label="Room code"
                placeholder="ABC123"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                required
                maxLength={12}
                className="font-mono text-lg font-bold tracking-widest uppercase"
              />
            </div>

            <Button type="submit" variant="secondary" className="w-full" size="lg" loading={joining}>
              Join Room
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </div>

        {/* Live Active Rooms */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Active Company Rooms</h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              Loading rooms…
            </div>
          ) : rooms.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No active rooms right now. Create one above to start drawing!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {rooms.map((room) => (
                <div
                  key={room.roomId}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-slate-900">{room.name}</p>
                      <Badge tone={roomStatusTone(room.status)}>
                        {room.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">#{room.code}</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {room.players.length}/{room.maxPlayers}
                      </span>
                      <span>{room.roundDurationSeconds}s rounds</span>
                    </div>
                  </div>
                  <Link
                    to={`/play/${room.code}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
                  >
                    {room.status === 'WAITING' ? 'Enter Lobby' : 'Reconnect'}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

