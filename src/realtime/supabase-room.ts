import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Choice, Counts } from '../domain/types';
import { ROOM_CODE_PATTERN } from '../app/router';
import { buildJoinUrl, randomUuid } from './session';
import {
  RoomError,
  parseRoomError,
  type CourtRoomAdapter,
  type PublicRoom,
  type RoomEvent,
  type RoomPhase,
  type RoomSubscription,
} from './room';

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (client) return client;
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new RoomError('INVALID_INPUT', '실시간 투표 설정이 없습니다.');
  }
  client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return client;
}

function normalizeCounts(value: unknown): Counts {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const a = Number(record.a ?? 0);
    const b = Number(record.b ?? 0);
    const abstain = Number(record.abstain ?? 0);
    if ([a, b, abstain].every((n) => Number.isInteger(n) && n >= 0)) {
      return { a, b, abstain };
    }
  }
  return { a: 0, b: 0, abstain: 0 };
}

function normalizeJoined(value: unknown): number {
  if (value && typeof value === 'object') {
    const joined = Number((value as Record<string, unknown>).joined ?? 0);
    return Number.isFinite(joined) ? joined : 0;
  }
  const joined = Number(value);
  return Number.isFinite(joined) ? joined : 0;
}

function normalizePhase(value: unknown): RoomPhase {
  return value === 'closed' || value === 'revealed' ? value : 'open';
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  try {
    const { data, error } = await getClient().rpc(name, args);
    if (error) throw parseRoomError(error);
    return data as T;
  } catch (error) {
    throw parseRoomError(error);
  }
}

async function createRoom(
  caseId: string,
  expectedCount: number,
): Promise<{ code: string; hostToken: string; joinUrl: string }> {
  const hostToken = randomUuid();

  const rawCode = await rpc<unknown>('court_create_room', {
    p_case_id: caseId,
    p_expected_count: expectedCount,
    p_host_token: hostToken,
  });
  const code = String(Array.isArray(rawCode) ? rawCode[0] : rawCode).trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) {
    throw new RoomError('UNKNOWN', '방 코드를 받지 못했습니다.');
  }
  return { code, hostToken, joinUrl: buildJoinUrl(code) };
}

async function getPublicRoom(code: string): Promise<PublicRoom> {
  const data = await rpc<Record<string, unknown>>('court_public_room', { p_code: code });
  const room: PublicRoom = {
    case_id: String(data?.case_id ?? ''),
    phase: normalizePhase(data?.phase),
    expected_count: Number(data?.expected_count ?? 30),
    joined: Number(data?.joined ?? 0),
    expires_at: String(data?.expires_at ?? ''),
  };
  if (data && data.counts !== undefined && data.counts !== null) {
    room.counts = normalizeCounts(data.counts);
  }
  return room;
}

async function submitVote(
  code: string,
  caseId: string,
  voterId: string,
  choice: Choice,
): Promise<{ joined: number }> {
  const data = await rpc<unknown>('court_submit_vote', {
    p_code: code,
    p_case_id: caseId,
    p_voter_id: voterId,
    p_choice: choice,
  });
  return { joined: normalizeJoined(data) };
}

async function tally(code: string, hostToken: string): Promise<{ joined: number; counts: Counts }> {
  const data = await rpc<Record<string, unknown>>('court_tally', {
    p_code: code,
    p_host_token: hostToken,
  });
  return {
    joined: normalizeJoined(data),
    counts: normalizeCounts(data?.counts),
  };
}

async function closeRoom(code: string, hostToken: string): Promise<void> {
  await rpc<unknown>('court_close', { p_code: code, p_host_token: hostToken });
}

async function revealRoom(code: string, hostToken: string): Promise<Counts> {
  const data = await rpc<unknown>('court_reveal', { p_code: code, p_host_token: hostToken });
  return normalizeCounts(data);
}

async function startCase(code: string, hostToken: string, caseId: string): Promise<void> {
  await rpc<unknown>('court_start_case', {
    p_code: code,
    p_host_token: hostToken,
    p_case_id: caseId,
  });
}

function subscribeRoom(code: string, onEvent: (event: RoomEvent) => void): RoomSubscription {
  let channel: ReturnType<SupabaseClient['channel']> | null = null;
  try {
    const supabase = getClient();
    channel = supabase
      .channel(`court:${code}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'reveal' }, () => onEvent('reveal'))
      .on('broadcast', { event: 'case-changed' }, () => onEvent('case-changed'))
      .on('broadcast', { event: 'closed' }, () => onEvent('closed'))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onEvent('sync');
      });
  } catch {
    channel = null;
  }

  return {
    send: (event) => {
      if (!channel) return;
      try {
        void channel.send({ type: 'broadcast', event, payload: {} }).catch(() => undefined);
      } catch {
        // Broadcast is a best-effort hint; polling still delivers the state.
      }
    },
    close: () => {
      if (!channel || !client) return;
      try {
        void client.removeChannel(channel).catch(() => undefined);
      } catch {
        // Ignore cleanup failures.
      }
    },
  };
}

export const supabaseRoomAdapter: CourtRoomAdapter = {
  createRoom,
  getPublicRoom,
  submitVote,
  tally,
  close: closeRoom,
  reveal: revealRoom,
  startCase,
  subscribeRoom,
};

export const roomAdapter = supabaseRoomAdapter;
