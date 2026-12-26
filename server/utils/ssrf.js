import dns from 'node:dns/promises';
import net from 'node:net';
import config from '../config/config.js';
import { AppError } from './errors.js';

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 0 || a === 10 || a === 127) return true;
  // 100.64.0.0/10 (Carrier-grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 169.254.0.0/16 (Link-local & AWS/GCP/Azure metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16
  if (a === 192 && b === 168) return true;
  // Multicast & reserved
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(ip) {
  const normalized = ip.toLowerCase().trim();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // fc00::/7
  if (normalized.startsWith('fe80')) return true; // link-local fe80::/10
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isPrivateIPv4(v4);
  }
  return false;
}

export function isBlockedIp(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return isPrivateIPv4(ip);
  if (kind === 6) return isPrivateIPv6(ip);
  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '0.0.0.0',
  '::1',
]);

export async function assertSafeOutboundUrl(rawUrl, options = {}) {
  const allowLocal = options.allowLocal ?? config.ALLOW_LOCAL_HTTP_NODES;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, 'INVALID_URL', 'The target URL is not valid.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(400, 'BLOCKED_PROTOCOL', `Protocol "${parsed.protocol}" is not permitted. Use http:// or https://.`);
  }

  if (parsed.username || parsed.password) {
    throw new AppError(400, 'BLOCKED_URL_CREDENTIALS', 'Embedded credentials in URLs are not allowed. Use a saved Credential instead.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (!allowLocal) {
    if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.internal')) {
      throw new AppError(403, 'SSRF_BLOCKED', `Destination host "${hostname}" is blocked by outbound security policy.`);
    }

    if (net.isIP(hostname)) {
      if (isBlockedIp(hostname)) {
        throw new AppError(403, 'SSRF_BLOCKED', `Destination IP "${hostname}" is in a private or restricted network range.`);
      }
      return parsed;
    }

    let records;
    try {
      records = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new AppError(400, 'DNS_RESOLUTION_FAILED', `Could not resolve hostname "${hostname}".`, [], true);
    }

    if (!records || records.length === 0) {
      throw new AppError(400, 'DNS_RESOLUTION_FAILED', `No DNS records found for "${hostname}".`, [], true);
    }

    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        throw new AppError(403, 'SSRF_BLOCKED', `Destination "${hostname}" resolves to a blocked private or reserved IP address.`);
      }
    }
  }

  return parsed;
}
