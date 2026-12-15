import { BadRequestException } from '@nestjs/common';
import { lookup } from 'dns/promises';
import { isIP } from 'net';

/** What an imported image may be. */
export const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
};
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

export interface FetchedImage {
  buffer: Buffer;
  contentType: string;
  extension: string;
}

/** Loopback, private, link-local and other addresses not on the internet. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase();
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]);

  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }

  return (
    ip === '::' ||
    ip === '::1' ||
    ip.startsWith('fc') ||
    ip.startsWith('fd') ||
    /^fe[89ab]/.test(ip)
  );
}

const refuse = (message: string) => new BadRequestException(message);

/** Throws unless the URL is http(s) on a host that resolves publicly. */
async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw refuse('Enter a valid image URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw refuse('Image URL must start with http:// or https://');
  }

  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses: string[];
  try {
    addresses = isIP(host)
      ? [host]
      : (await lookup(host, { all: true })).map((entry) => entry.address);
  } catch {
    throw refuse('Could not reach that image URL');
  }
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw refuse('That image URL is not allowed');
  }

  return url;
}

/**
 * Downloads a JPG or PNG of at most 5 MB from a public URL. Each redirect
 * is checked like the first URL, so a public link cannot lead inside our
 * network.
 */
export async function fetchPublicImage(
  raw: string,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchedImage> {
  let target = raw;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await assertPublicUrl(target);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw refuse('Could not download that image');
    }

    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location');
      if (!next) throw refuse('Could not download that image');
      target = new URL(next, url).toString();
      continue;
    }
    if (!response.ok || !response.body) {
      throw refuse('Could not download that image');
    }

    const contentType = (response.headers.get('content-type') ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const extension = IMAGE_TYPES[contentType];
    if (!extension) throw refuse('Only JPG and PNG images can be imported');

    if (Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) {
      throw refuse('Image is larger than 5MB');
    }

    // Count bytes as they arrive: content-length can be missing or wrong.
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) {
        await reader.cancel();
        throw refuse('Image is larger than 5MB');
      }
      chunks.push(value);
    }

    return { buffer: Buffer.concat(chunks), contentType, extension };
  }

  throw refuse('That image URL redirects too many times');
}
