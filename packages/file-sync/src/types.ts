/** Sent from server → browser when a watched file changes. */
export interface FileChangedEvent {
  path: string;
  content: string;
}

/** Sent from browser → server to persist a file. */
export interface FileSaveRequest {
  path: string;
  content: string;
}

/** Options for the fileSync Vite plugin. */
export interface FileSyncOptions {
  /** Absolute path to the `.table` directory to watch and serve. */
  tableDir: string;
}
