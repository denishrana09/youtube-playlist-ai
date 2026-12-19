// Stand-ins for the browser and the network, so unit tests need no browser, login or .env file.
import { mock } from 'node:test';

interface FakeReply {
  status?: number;
  body?: unknown;
}

export interface SentRequest {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: string;
}

export let storage: Record<string, unknown> = {};

/** Installs fresh fakes. `reply` decides what the network answers to each request. */
export function installFakes(reply: (request: SentRequest) => FakeReply): SentRequest[] {
  storage = {};
  const sent: SentRequest[] = [];
  const fetchFake = mock.fn(async (url: string, init: RequestInit = {}) => {
    const request: SentRequest = {
      url: new URL(url),
      method: init.method ?? 'GET',
      headers: (init.headers ?? {}) as Record<string, string>,
      body: String(init.body ?? ''),
    };
    sent.push(request);
    const { status = 200, body = {} } = reply(request);
    return new Response(JSON.stringify(body), { status });
  });
  Object.assign(globalThis, {
    __CLIENT_ID__: 'test-client',
    __CLIENT_SECRET__: 'test-secret',
    fetch: fetchFake,
    chrome: {
      storage: {
        local: {
          get: async (key: string) => (key in storage ? { [key]: storage[key] } : {}),
          set: async (values: object) => void Object.assign(storage, values),
          remove: async (keys: string | string[]) => {
            for (const key of [keys].flat()) delete storage[key];
          },
        },
      },
    },
  });
  return sent;
}

export function signInAs(title: string, expiresInMs = 3_600_000): void {
  storage.session = {
    accessToken: 'old-token',
    refreshToken: 'refresh-token',
    expiresAt: Date.now() + expiresInMs,
    channel: { id: 'UC1', title },
  };
}
