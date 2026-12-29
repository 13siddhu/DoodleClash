import { io, type Socket } from 'socket.io-client';
import { getActiveCompanyHeader, getAuthToken } from '@/lib/api';
import { appConfig } from '@/lib/config';

export function createGameSocket(): Socket {
  const token = getAuthToken();
  const companyId = getActiveCompanyHeader();

  return io(appConfig.socketUrl, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    auth: {
      token,
      ...(companyId ? { companyId } : {}),
    },
  });
}

