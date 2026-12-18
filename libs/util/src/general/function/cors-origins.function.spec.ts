import { parseCorsOrigins } from './cors-origins.function';

describe('parseCorsOrigins', () => {
  it('trims, drops empty entries, normalises and deduplicates', () => {
    expect(
      parseCorsOrigins(
        ' http://localhost:3000 ,,http://localhost:3001, http://localhost:3002/ , https://App.Example.com,http://localhost:3000',
      ),
    ).toEqual([
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
      'https://app.example.com',
    ]);
  });

  it('returns an empty list when unset or blank', () => {
    expect(parseCorsOrigins(undefined)).toEqual([]);
    expect(parseCorsOrigins(' , ')).toEqual([]);
  });

  it.each([
    '*',
    'https://*.example.com',
    'example.com',
    'ftp://example.com',
    'https://example.com/app',
    'https://example.com?x=1',
    'https://user:pass@example.com',
  ])('rejects %s', (value) => {
    expect(() => parseCorsOrigins(`http://localhost:3000,${value}`)).toThrow(
      'CORS_ALLOWED_ORIGINS',
    );
  });
});
