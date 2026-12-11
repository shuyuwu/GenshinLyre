import type { SnapshotStorage } from './local-data';

const key = 'genshin-lyre.snapshot';
export function createBrowserStorage(): SnapshotStorage {
  return {
    read: () => localStorage.getItem(key),
    // A single localStorage replacement is atomic, including quota failures.
    replace: value => localStorage.setItem(key, value),
  };
}
