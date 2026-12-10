export const rows = ['QWERTYU', 'ASDFGHJ', 'ZXCVBNM'] as const;
export type Note = string;
export type PerformanceInput = { note: Note; source: string; down: boolean };
export type PerformanceOutput = { note: Note; runId: string; at: number };
export interface Input {
  onPause(listener: () => void): () => void;
  subscribe(listener: (event: PerformanceInput) => void): () => void;
  virtual(note: Note, source: string, down: boolean): void;
  clear(): void;
  dispose(): void;
}
export interface Sound {
  initialize(): Promise<void>;
  play(output: PerformanceOutput): void;
  cancel(runId: string): void;
}
