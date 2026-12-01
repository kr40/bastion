export interface BridgeLimits {
  maxThreads: number;
  maxHashMb: number;
  maxMultiPv: number;
  maxMovetimeMs: number;
  maxDepth: number;
}

export function filterCommand(raw: string, limits?: BridgeLimits): string | null;

export function startBridge(options: {
  host?: string;
  port?: number;
  token: string;
  engine: string[];
  maxClients?: number;
  allowedOrigins?: string[];
  limits?: BridgeLimits;
  /** Trusted commands sent to each engine when it starts (never from clients). */
  initCommands?: string[];
  log?: (msg: string) => void;
}): Promise<{ port: number; close: () => Promise<void> }>;
