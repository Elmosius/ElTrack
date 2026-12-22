import { lookup as dnsLookup } from 'node:dns';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import type { LookupFunction } from 'node:net';

const policyErrorMessage = 'Push endpoint is not allowed.';

function isAllowedHostname(hostname: string) {
  const canonicalHostname = hostname.toLowerCase();

  return (
    canonicalHostname === 'fcm.googleapis.com' ||
    canonicalHostname === 'updates.push.services.mozilla.com' ||
    canonicalHostname.endsWith('.push.apple.com')
  );
}

function parseAllowedEndpoint(endpoint: string) {
  if (
    typeof endpoint !== 'string' ||
    !endpoint ||
    endpoint.trim() !== endpoint ||
    /[\u0000-\u0020\u007f\\]/u.test(endpoint)
  ) {
    return null;
  }

  try {
    const url = new URL(endpoint);
    const authority = endpoint.slice(endpoint.indexOf('://') + 3).split(/[/?#]/u, 1)[0];

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      authority?.includes('@') ||
      endpoint.includes('#') ||
      url.port ||
      url.hostname.endsWith('.') ||
      !isAllowedHostname(url.hostname)
    ) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

export function isAllowedPushEndpoint(endpoint: string) {
  return parseAllowedEndpoint(endpoint) !== null;
}

export function assertAllowedPushEndpoint(endpoint: string) {
  if (!isAllowedPushEndpoint(endpoint)) {
    throw new Error(policyErrorMessage);
  }
}

function isPublicAddress(address: string) {
  try {
    const parsed = ipaddr.parse(address);

    if (parsed instanceof ipaddr.IPv6 && parsed.isIPv4MappedAddress()) {
      return parsed.toIPv4Address().range() === 'unicast';
    }

    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export function createSafePushAgent(lookup: LookupFunction = dnsLookup) {
  const guardedLookup: LookupFunction = (hostname, options, callback) => {
    if (!isAllowedHostname(hostname)) {
      callback(new Error(policyErrorMessage), '');
      return;
    }

    lookup(hostname, { ...options, all: true }, (error, resolvedAddresses) => {
      const requestedFamily =
        options.family === 'IPv4' ? 4 : options.family === 'IPv6' ? 6 : options.family ?? 0;
      const addresses = Array.isArray(resolvedAddresses)
        ? resolvedAddresses
        : resolvedAddresses
          ? [{ address: resolvedAddresses, family: requestedFamily }]
          : [];

      if (error || addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
        callback(new Error(policyErrorMessage), '');
        return;
      }

      if (options.all) {
        callback(null, addresses);
        return;
      }

      const firstAddress = addresses[0];
      callback(null, firstAddress.address, firstAddress.family);
    });
  };

  return new https.Agent({ lookup: guardedLookup });
}
