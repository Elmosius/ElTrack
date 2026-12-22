import { EventEmitter } from 'node:events';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import * as webPush from 'web-push';
import {
  assertAllowedPushEndpoint,
  createSafePushAgent,
  isAllowedPushEndpoint,
} from './push-endpoint.server';

const trustedEndpoints = [
  'https://fcm.googleapis.com/fcm/send/dummy-token?opaque=1',
  'https://updates.push.services.mozilla.com/wpush/v1/dummy-token',
  'https://web.push.apple.com/QwErTy',
  'https://fcm.googleapis.com:443/fcm/send/dummy-token',
];

describe('push endpoint policy', () => {
  it.each(trustedEndpoints)('accepts a trusted endpoint without changing it: %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
    expect(() => assertAllowedPushEndpoint(endpoint)).not.toThrow();
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/token',
    'https://fcm.googleapis.com.attacker.test/token',
    'https://attacker-fcm.googleapis.com/token',
    'https://user@fcm.googleapis.com/token',
    'https://fcm.googleapis.com/token#fragment',
    'https://fcm.googleapis.com:444/token',
    'https://fcm.googleapis.com./token',
    'https://127.0.0.1/token',
    'https://2130706433/token',
    'https://[::1]/token',
    'https://[::ffff:127.0.0.1]/token',
    'https://localhost/token',
    'https://169.254.169.254/latest/meta-data',
    'https://unknown-push-provider.test/token',
    ' https://fcm.googleapis.com/token',
    'https://fcm.googleapis.com\\@attacker.test/token',
    'not a URL',
  ])('rejects an endpoint outside the provider policy', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
    expect(() => assertAllowedPushEndpoint(endpoint)).toThrow('Push endpoint is not allowed.');
  });

  it('does not include endpoint data in policy errors', () => {
    const endpoint = 'http://127.0.0.1/private-token';

    expect(() => assertAllowedPushEndpoint(endpoint)).toThrow('Push endpoint is not allowed.');
    expect(() => assertAllowedPushEndpoint(endpoint)).toThrowError(
      expect.not.stringContaining(endpoint),
    );
  });
});

describe('push DNS guard', () => {
  function lookupFor(agent: https.Agent) {
    return agent.options.lookup as LookupFunction;
  }

  function invokeLookup(
    lookup: LookupFunction,
    options: { all?: boolean; family?: number } = {},
  ) {
    return new Promise<{ error: NodeJS.ErrnoException | null; address: string | { address: string; family: number }[]; family?: number }>((resolve) => {
      lookup('fcm.googleapis.com', options, (error, address, family) => {
        resolve({ error, address: address as string | { address: string; family: number }[], family });
      });
    });
  }

  it.each([
    ['public IPv4', '8.8.8.8'],
    ['public IPv6', '2606:4700:4700::1111'],
    ['public IPv4-mapped IPv6', '::ffff:8.8.8.8'],
  ])('returns the exact validated %s address', async (_label, address) => {
    const resolver = vi.fn((_host, _options, callback) =>
      callback(null, [{ address, family: address.includes(':') ? 6 : 4 }]),
    );
    const agent = createSafePushAgent(resolver as unknown as LookupFunction);

    const result = await invokeLookup(lookupFor(agent));

    expect(result).toEqual({ error: null, address, family: address.includes(':') ? 6 : 4 });
    expect(resolver).toHaveBeenCalledTimes(1);
    agent.destroy();
  });

  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.2',
    '127.0.0.1',
    '169.254.1.1',
    '100.64.0.1',
    '224.0.0.1',
    '240.0.0.1',
    '::',
    '::1',
    'fe80::1',
    'fc00::1',
    'ff02::1',
    '2001:db8::1',
    '::ffff:10.0.0.1',
    '64:ff9b::a00:1',
  ])('rejects non-public address %s', async (address) => {
    const resolver = vi.fn((_host, _options, callback) =>
      callback(null, [{ address, family: address.includes(':') ? 6 : 4 }]),
    );
    const agent = createSafePushAgent(resolver as unknown as LookupFunction);

    const result = await invokeLookup(lookupFor(agent));

    expect(result.error?.message).toBe('Push endpoint is not allowed.');
    agent.destroy();
  });

  it('rejects mixed public and private DNS answers and DNS failures', async () => {
    const mixedResolver = vi.fn((_host, _options, callback) =>
      callback(null, [
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]),
    );
    const mixedAgent = createSafePushAgent(mixedResolver as unknown as LookupFunction);
    const mixed = await invokeLookup(lookupFor(mixedAgent), { all: true });
    const failedAgent = createSafePushAgent((_host, _options, callback) =>
      callback(Object.assign(new Error('dns failed'), { code: 'EAI_AGAIN' }), ''),
    );
    const failed = await invokeLookup(lookupFor(failedAgent));
    const emptyAgent = createSafePushAgent((_host, _options, callback) =>
      callback(null, []),
    );
    const empty = await invokeLookup(lookupFor(emptyAgent));

    expect(mixed.error?.message).toBe('Push endpoint is not allowed.');
    expect(failed.error?.message).toBe('Push endpoint is not allowed.');
    expect(empty.error?.message).toBe('Push endpoint is not allowed.');
    mixedAgent.destroy();
    failedAgent.destroy();
    emptyAgent.destroy();
  });

  it('does not resolve the hostname a second time after returning the checked address', async () => {
    const resolver = vi
      .fn()
      .mockImplementationOnce((_host, _options, callback) =>
        callback(null, [{ address: '8.8.8.8', family: 4 }]),
      )
      .mockImplementationOnce((_host, _options, callback) =>
        callback(null, [{ address: '127.0.0.1', family: 4 }]),
      );
    const agent = createSafePushAgent(resolver as unknown as LookupFunction);
    const lookup = lookupFor(agent);

    const first = await invokeLookup(lookup);
    const second = await invokeLookup(lookup);

    expect(first).toMatchObject({ error: null, address: '8.8.8.8', family: 4 });
    expect(second.error?.message).toBe('Push endpoint is not allowed.');
    expect(resolver).toHaveBeenCalledTimes(2);
    agent.destroy();
  });

  it('rejects an untrusted hostname before DNS lookup', async () => {
    const resolver = vi.fn();
    const agent = createSafePushAgent(resolver as unknown as LookupFunction);

    const result = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      lookupFor(agent)('fcm.googleapis.com.attacker.test', {}, (error) => resolve(error));
    });

    expect(result?.message).toBe('Push endpoint is not allowed.');
    expect(resolver).not.toHaveBeenCalled();
    agent.destroy();
  });

  it('uses the guarded Agent in web-push and does not follow 3xx responses', async () => {
    const agent = createSafePushAgent((_host, _options, callback) =>
      callback(null, [{ address: '8.8.8.8', family: 4 }]),
    );
    type FakeResponse = EventEmitter & {
      statusCode: number;
      headers: Record<string, string>;
    };
    const response = new EventEmitter() as FakeResponse;
    response.statusCode = 302;
    response.headers = { location: 'https://attacker.test/redirect' };
    const request = new EventEmitter() as EventEmitter & {
      write: ReturnType<typeof vi.fn>;
      end: ReturnType<typeof vi.fn>;
      destroy: ReturnType<typeof vi.fn>;
    };
    request.write = vi.fn();
    request.destroy = vi.fn();
    request.end = vi.fn(() => {
      requestCallback(response);
      response.emit('end');
    });
    let requestCallback: (response: FakeResponse) => void = () => undefined;
    const requests: Array<{ agent?: unknown; hostname?: string }> = [];
    const requestSpy = vi.spyOn(https, 'request').mockImplementation(
      ((options: any, callback: any) => {
        requests.push(options as { agent?: unknown; hostname?: string });
        requestCallback = callback as typeof requestCallback;
        return request;
      }) as unknown as typeof https.request,
    );

    try {
      await expect(
        webPush.sendNotification(
          {
            endpoint: 'https://fcm.googleapis.com/fcm/send/dummy-token',
            keys: { p256dh: 'dummy', auth: 'dummy' },
          },
          undefined,
          { agent, timeout: 10_000 },
        ),
      ).rejects.toMatchObject({ statusCode: 302 });

      expect(requestSpy).toHaveBeenCalledTimes(1);
      expect(requests[0]).toMatchObject({
        hostname: 'fcm.googleapis.com',
        agent,
      });
      expect(agent.options.rejectUnauthorized).toBeUndefined();
    } finally {
      requestSpy.mockRestore();
      agent.destroy();
    }
  });
});
