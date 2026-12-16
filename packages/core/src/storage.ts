/**
 * Best-effort persistence of the one thing a browser keeps about a chat: the instance id, so a reload picks
 * it back up. Every access is wrapped: storage can be absent (server rendering), blocked (privacy settings,
 * sandboxed iframes) or full, and the chat must work the same without it.
 */

/** The slice of the Web Storage API the chat uses. Synchronous, like `localStorage`. */
export type ChatStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const instanceKeyPrefix = "vq-chatbot:instance:";

/** The page's localStorage, or undefined where there is none (or it throws when touched). */
export function browserStorage(): ChatStorage | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  try {
    return window.localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

/** Lives as long as the object does. For tests, and for "remember it until the page goes away". */
export function memoryStorage(): ChatStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

function read(storage: ChatStorage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: ChatStorage | undefined, key: string, value: string | null): void {
  try {
    if (value === null) {
      storage?.removeItem(key);
    } else {
      storage?.setItem(key, value);
    }
  } catch {
    // Full or blocked: persistence is best-effort.
  }
}

export function loadInstance(storage: ChatStorage | undefined, channelId: string): string | undefined {
  const value = read(storage, instanceKeyPrefix + channelId);
  return value && value.length > 0 ? value : undefined;
}

export function saveInstance(storage: ChatStorage | undefined, channelId: string, instanceId: string): void {
  write(storage, instanceKeyPrefix + channelId, instanceId);
}

export function clearInstance(storage: ChatStorage | undefined, channelId: string): void {
  write(storage, instanceKeyPrefix + channelId, null);
}

const passKeyPrefix = "vq-chatbot:pass:";

/** The visitor pass a public channel that checks its visitors gave this browser. */
export function loadPass(storage: ChatStorage | undefined, channelId: string): string | undefined {
  const value = read(storage, passKeyPrefix + channelId);
  return value && value.length > 0 ? value : undefined;
}

export function savePass(storage: ChatStorage | undefined, channelId: string, pass: string): void {
  write(storage, passKeyPrefix + channelId, pass);
}

export function clearPass(storage: ChatStorage | undefined, channelId: string): void {
  write(storage, passKeyPrefix + channelId, null);
}
