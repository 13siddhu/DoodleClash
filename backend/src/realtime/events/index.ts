export const SOCKET_EVENTS = {
  // Client -> Server
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  GAME_READY: 'game:ready',
  GAME_START: 'game:start',
  WORD_SELECT: 'word:select',
  DRAW_STROKE: 'draw:stroke',
  DRAW_CLEAR: 'draw:clear',
  GUESS_SUBMIT: 'guess:submit',
  GAME_NEXT_ROUND: 'game:next-round',

  // Server -> Client
  SYSTEM_CONNECTED: 'system:connected',
  ROOM_STATE: 'room:state',
  PLAYER_JOINED: 'player:joined',
  PLAYER_LEFT: 'player:left',
  GAME_STARTED: 'game:started',
  ROUND_STARTED: 'round:started',
  ROUND_TIMER: 'round:timer',
  DRAW_CLEARED: 'draw:cleared',
  GUESS_CORRECT: 'guess:correct',
  GUESS_INCORRECT: 'guess:incorrect',
  ROUND_ENDED: 'round:ended',
  LEADERBOARD_UPDATED: 'leaderboard:updated',
  GAME_ENDED: 'game:ended',
} as const;

