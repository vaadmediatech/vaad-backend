import { fetchPublicImage, isPrivateAddress } from './image-import';

jest.mock('dns/promises', () => ({
  lookup: jest.fn((host: string) =>
    Promise.resolve(
      host === 'internal.example'
        ? [{ address: '10.0.0.5', family: 4 }]
        : [{ address: '93.184.216.34', family: 4 }],
    ),
  ),
}));

function reply(
  body: Uint8Array | null,
  headers: Record<string, string>,
  status = 200,
) {
  return new Response(body as BodyInit | null, { status, headers });
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ])('%s is private', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(['93.184.216.34', '8.8.8.8', '2606:4700::1111'])(
    '%s is public',
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    },
  );
});

describe('fetchPublicImage', () => {
  it('downloads a PNG', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(reply(PNG, { 'content-type': 'image/png' }));

    const image = await fetchPublicImage(
      'https://cdn.example/a.png',
      fetchImpl,
    );

    expect(image.extension).toBe('png');
    expect(image.buffer.length).toBe(4);
  });

  it.each([
    ['ftp://cdn.example/a.png', 'must start with http'],
    ['not a url', 'Enter a valid image URL'],
    ['http://127.0.0.1/a.png', 'not allowed'],
    ['http://internal.example/a.png', 'not allowed'],
  ])('refuses %s', async (url, message) => {
    const fetchImpl = jest.fn();

    await expect(fetchPublicImage(url, fetchImpl)).rejects.toThrow(message);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a redirect into our network', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(
        reply(null, { location: 'http://169.254.169.254/latest' }, 302),
      );

    await expect(
      fetchPublicImage('https://cdn.example/a.png', fetchImpl),
    ).rejects.toThrow('not allowed');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('follows a public redirect', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(
        reply(null, { location: 'https://cdn2.example/b.jpg' }, 301),
      )
      .mockResolvedValueOnce(reply(PNG, { 'content-type': 'image/jpeg' }));

    const image = await fetchPublicImage(
      'https://cdn.example/a.jpg',
      fetchImpl,
    );

    expect(image.extension).toBe('jpg');
  });

  it('refuses other file types', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(reply(PNG, { 'content-type': 'text/html' }));

    await expect(
      fetchPublicImage('https://cdn.example/a', fetchImpl),
    ).rejects.toThrow('Only JPG and PNG');
  });

  it('refuses images over 5MB, even without content-length', async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(reply(big, { 'content-type': 'image/png' }));

    await expect(
      fetchPublicImage('https://cdn.example/a.png', fetchImpl),
    ).rejects.toThrow('larger than 5MB');
  });

  it('refuses a stated size over 5MB before reading', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      reply(PNG, {
        'content-type': 'image/png',
        'content-length': String(6 * 1024 * 1024),
      }),
    );

    await expect(
      fetchPublicImage('https://cdn.example/a.png', fetchImpl),
    ).rejects.toThrow('larger than 5MB');
  });
});
