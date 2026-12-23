import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROGRESS,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  clearAppStorage,
  createMemoryStorage,
  loadProgress,
  loadPlaylist,
  loadSettings,
  normalizePlaylist,
  normalizeProgress,
  normalizeSettings,
  pruneDoneByDate,
  savePlaylist,
  saveProgress,
  saveSettings,
} from '../../src/app/storage';

describe('설정 저장', () => {
  it('기본값을 불러온다', () => {
    const storage = createMemoryStorage();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('저장한 뒤 그대로 다시 불러온다', () => {
    const storage = createMemoryStorage();
    const settings = { fontSize: 'xl' as const, thinkSec: 20 as const, discussSec: 180 as const, reducedMotion: true };
    expect(saveSettings(settings, storage)).toBe(true);
    expect(loadSettings(storage)).toEqual(settings);
    expect(Object.keys(storage.dump())).toEqual([STORAGE_KEYS.settings]);
  });

  it('손상된 JSON과 허용되지 않은 값을 기본값으로 되돌린다', () => {
    const storage = createMemoryStorage({ [STORAGE_KEYS.settings]: '{broken' });
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);

    const mixed = createMemoryStorage({
      [STORAGE_KEYS.settings]: JSON.stringify({ fontSize: 'huge', thinkSec: 15, discussSec: 60, reducedMotion: 'yes' }),
    });
    expect(loadSettings(mixed)).toEqual({ ...DEFAULT_SETTINGS, discussSec: 60 });

    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('쓰기 예외가 나도 앱이 멈추지 않게 false를 반환한다', () => {
    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    expect(saveSettings(DEFAULT_SETTINGS, failing)).toBe(false);
  });
});

describe('수업 순서 저장', () => {
  it('빈 순서는 기본값이고 저장하면 키가 생긴다', () => {
    const storage = createMemoryStorage();
    expect(loadPlaylist(storage)).toEqual({ ids: [] });
    expect(savePlaylist({ ids: ['c01', 'c25'] }, storage)).toBe(true);
    expect(Object.keys(storage.dump())).toEqual([STORAGE_KEYS.playlist]);
    expect(loadPlaylist(storage)).toEqual({ ids: ['c01', 'c25'] });
  });

  it('중복·잘못된 ID를 제거하고 최대 12개로 자른다', () => {
    const raw = {
      ids: ['c01', 'c01', 'bad', 'c36', ...Array.from({ length: 20 }, (_, i) => `c${String(i + 1).padStart(2, '0')}`)],
    };
    const normalized = normalizePlaylist(raw);
    expect(normalized.ids.length).toBe(12);
    expect(new Set(normalized.ids).size).toBe(12);
    expect(normalized.ids).not.toContain('bad');
    expect(normalizePlaylist('nope')).toEqual({ ids: [] });
  });

  it('빈 순서를 저장하면 키를 지운다', () => {
    const storage = createMemoryStorage({ [STORAGE_KEYS.playlist]: '{"ids":["c01"]}' });
    savePlaylist({ ids: [] }, storage);
    expect(storage.getItem(STORAGE_KEYS.playlist)).toBeNull();
  });
});

describe('진행 기록 저장', () => {
  it('기본값과 정상 기록을 처리한다', () => {
    const storage = createMemoryStorage();
    expect(loadProgress(storage)).toEqual(DEFAULT_PROGRESS);

    const progress = { seenIds: ['c01', 'c02'], doneByDate: { '2026-12-23': 2 }, lastCaseId: 'c02' };
    expect(saveProgress(progress, storage)).toBe(true);
    expect(loadProgress(storage)).toEqual(progress);
    expect(Object.keys(storage.dump())).toEqual([STORAGE_KEYS.progress]);
  });

  it('seenIds는 존재하는 ID만 중복 없이 최근 100개로 제한한다', () => {
    const many = Array.from({ length: 130 }, (_, i) => `c${String((i % 24) + 1).padStart(2, '0')}`);
    const normalized = normalizeProgress({
      seenIds: ['bad', ...many, 'c01', 42],
      doneByDate: {},
      lastCaseId: 'c01',
    });
    expect(normalized.seenIds).toHaveLength(24);
    expect(normalized.seenIds.every((id) => /^c\d{2}$/.test(id))).toBe(true);
    expect(new Set(normalized.seenIds).size).toBe(normalized.seenIds.length);
    expect(normalized.seenIds.at(-1)).toBe('c24');
    expect(normalized.seenIds[0]).toBe('c01');
    expect(normalized.lastCaseId).toBe('c01');
  });

  it('doneByDate는 날짜 형식과 0 이상 정수만 남기고 최근 31일만 보관한다', () => {
    const done: Record<string, number> = { bad: 3, '2026-12-23': -1, '2026-12-22': 1.5 };
    for (let i = 1; i <= 40; i += 1) {
      const date = new Date(2026, 10, i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      done[key] = i;
    }
    done['2026-12-23'] = 4;
    const pruned = pruneDoneByDate(done, '2026-12-23');
    expect(Object.keys(pruned)).toHaveLength(31);
    expect(pruned['bad']).toBeUndefined();
    expect(pruned['2026-12-23']).toBe(4);
    expect(pruned['2026-12-24']).toBeUndefined();
  });

  it('손상된 진행 기록은 기본값으로 복구한다', () => {
    const storage = createMemoryStorage({ [STORAGE_KEYS.progress]: 'not-json' });
    expect(loadProgress(storage)).toEqual(DEFAULT_PROGRESS);
    expect(normalizeProgress({ seenIds: 'nope', doneByDate: null, lastCaseId: 12 })).toEqual(DEFAULT_PROGRESS);
  });

  it('초기화는 앱 네임스페이스의 로컬·세션 키만 지운다', () => {
    const local = createMemoryStorage({
      [STORAGE_KEYS.settings]: '{}',
      [STORAGE_KEYS.progress]: '{}',
      'other-app:key': 'keep',
    });
    const session = createMemoryStorage({
      'classroom-court:v1:host-rooms': '{}',
      'classroom-court:v1:join-rooms': '{}',
      'other-app:session': 'keep',
    });
    clearAppStorage(local, session);
    expect(Object.keys(local.dump())).toEqual(['other-app:key']);
    expect(Object.keys(session.dump())).toEqual(['other-app:session']);
  });
});
