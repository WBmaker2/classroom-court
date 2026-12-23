import { formatLocalDate } from '../domain/cases';
import type { Progress, Settings, VoteMode } from '../domain/types';
import {
  DEFAULT_PROGRESS,
  DEFAULT_SETTINGS,
  EMPTY_PLAYLIST,
  PLAYLIST_MAX,
  clearAppStorage,
  getLocalStorage,
  loadPlaylist,
  loadProgress,
  loadSettings,
  pruneDoneByDate,
  savePlaylist,
  saveProgress,
  saveSettings,
} from './storage';

function cloneProgress(progress: Progress): Progress {
  return {
    seenIds: [...progress.seenIds],
    doneByDate: { ...progress.doneByDate },
    lastCaseId: progress.lastCaseId,
  };
}

class AppStore {
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private progress: Progress = cloneProgress(DEFAULT_PROGRESS);
  private playlist: string[] = [...EMPTY_PLAYLIST.ids];
  private preferredMode: VoteMode = 'hands';
  private countedCaseIds = new Set<string>();
  private countedDate = '';
  private mediaQuery: MediaQueryList | null = null;
  private storageFailedAnnounced = false;

  init(): void {
    this.settings = loadSettings();
    this.progress = loadProgress();
    this.playlist = [...loadPlaylist().ids];
    this.mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.mediaQuery.addEventListener('change', () => this.applyDisplaySettings());
    this.applyDisplaySettings();
  }

  getSettings(): Settings {
    return { ...this.settings };
  }

  getProgress(): Progress {
    return cloneProgress(this.progress);
  }

  isReducedMotion(): boolean {
    return this.settings.reducedMotion || Boolean(this.mediaQuery?.matches);
  }

  applyDisplaySettings(): void {
    const root = document.documentElement;
    root.dataset.fontSize = this.settings.fontSize;
    root.dataset.reducedMotion = this.isReducedMotion() ? 'true' : 'false';
  }

  updateSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    const saved = saveSettings(this.settings, getLocalStorage());
    this.noteStorageFailure(saved);
    this.applyDisplaySettings();
    window.dispatchEvent(new CustomEvent('cc:settings-changed'));
  }

  setPreferredMode(mode: VoteMode): void {
    this.preferredMode = mode;
  }

  getPlaylist(): string[] {
    return [...this.playlist];
  }

  setPlaylist(ids: string[]): void {
    const unique: string[] = [];
    for (const id of ids) {
      if (typeof id === 'string' && !unique.includes(id)) unique.push(id);
    }
    this.playlist = unique.slice(0, PLAYLIST_MAX);
    const saved = savePlaylist({ ids: this.playlist }, getLocalStorage());
    this.noteStorageFailure(saved);
    window.dispatchEvent(new CustomEvent('cc:playlist-changed'));
  }

  getPreferredMode(): VoteMode {
    return this.preferredMode;
  }

  markCaseOpened(caseId: string): void {
    const seen = this.progress.seenIds.filter((id) => id !== caseId);
    seen.push(caseId);
    this.progress = {
      ...this.progress,
      seenIds: seen.slice(-100),
      lastCaseId: caseId,
    };
    this.persistProgress();
  }

  /**
   * Counts a discussed case once per case in this page session. Hiding and
   * showing the result again never calls this function.
   */
  recordReveal(caseId: string): boolean {
    const today = formatLocalDate(new Date());
    if (this.countedDate !== today) {
      this.countedDate = today;
      this.countedCaseIds.clear();
    }
    if (this.countedCaseIds.has(caseId)) return false;
    this.countedCaseIds.add(caseId);

    const updatedDone = pruneDoneByDate(
      {
        ...this.progress.doneByDate,
        [today]: (this.progress.doneByDate[today] ?? 0) + 1,
      },
      today,
    );
    this.progress = { ...this.progress, doneByDate: updatedDone };
    this.persistProgress();
    return true;
  }

  todayCount(): number {
    return this.progress.doneByDate[formatLocalDate(new Date())] ?? 0;
  }

  resetData(): void {
    clearAppStorage(getLocalStorage(), (() => {
      try {
        return window.sessionStorage;
      } catch {
        return null;
      }
    })());
    this.settings = { ...DEFAULT_SETTINGS };
    this.progress = cloneProgress(DEFAULT_PROGRESS);
    this.playlist = [...EMPTY_PLAYLIST.ids];
    this.preferredMode = 'hands';
    this.countedCaseIds.clear();
    this.countedDate = '';
    this.applyDisplaySettings();
    window.dispatchEvent(new CustomEvent('cc:settings-changed'));
    window.dispatchEvent(new CustomEvent('cc:progress-changed'));
    window.dispatchEvent(new CustomEvent('cc:playlist-changed'));
  }

  private persistProgress(): void {
    const saved = saveProgress(this.progress, getLocalStorage());
    this.noteStorageFailure(saved);
    window.dispatchEvent(new CustomEvent('cc:progress-changed'));
  }

  private noteStorageFailure(saved: boolean): void {
    if (saved || this.storageFailedAnnounced) return;
    this.storageFailedAnnounced = true;
    window.dispatchEvent(
      new CustomEvent('cc:storage-failed', {
        detail: '이 브라우저에서는 기록을 저장할 수 없어요.',
      }),
    );
  }
}

export const store = new AppStore();
