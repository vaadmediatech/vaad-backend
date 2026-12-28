import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import type { OpenAPIObject } from '@nestjs/swagger';
import { DocsAppEnum } from './docs-app.enum';
import {
  allDocument,
  appDocument,
  TAG_ROUTES,
  unplacedTags,
} from './swagger-apps';

const operation = (tag: string, schema?: string) => ({
  tags: [tag],
  responses: schema
    ? {
        200: {
          description: 'ok',
          content: {
            'application/json': {
              schema: { $ref: `#/components/schemas/${schema}` },
            },
          },
        },
      }
    : { 200: { description: 'ok' } },
});

const fakeDocument = (): OpenAPIObject =>
  ({
    openapi: '3.0.0',
    info: { title: 'VAAD', version: '1.0' },
    paths: {
      '/admin/dashboard': { get: operation('Admin Dashboard', 'AdminCard') },
      '/bookings/me': { get: operation('My Bookings', 'MyBooking') },
      '/blogs': {
        get: operation('Blogs'),
        post: operation('Blogs', 'BlogInput'),
      },
      '/blogs/assets': { post: operation('Blogs') },
      '/media-partner/billboards': {
        get: operation('Media Partner Billboards'),
      },
      '/files': { post: operation('Files') },
    },
    components: {
      schemas: {
        AdminCard: { type: 'object' },
        MyBooking: {
          type: 'object',
          properties: { board: { $ref: '#/components/schemas/Board' } },
        },
        Board: { type: 'object' },
        BlogInput: { type: 'object' },
      },
    },
  }) as unknown as OpenAPIObject;

const sourceTags = (dir: string, found = new Set<string>()) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sourceTags(path, found);
    else if (path.endsWith('.ts') && !path.endsWith('.spec.ts')) {
      const text = readFileSync(path, 'utf8');
      // A controller with no routes never shows in Swagger.
      if (!/@(Get|Post|Put|Patch|Delete)\(/.test(text)) continue;
      for (const match of text.matchAll(/@ApiTags\(\s*['"]([^'"]+)['"]/g)) {
        found.add(match[1]);
      }
    }
  }
  return found;
};

describe('swagger apps', () => {
  it('places every @ApiTags used in the code', () => {
    const tags = [...sourceTags(join(__dirname, '..'))];
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.filter((tag) => !TAG_ROUTES[tag])).toEqual([]);
  });

  it('reports a tag with no place', () => {
    const document = fakeDocument();
    document.paths['/new'] = { get: operation('Brand New') } as never;
    expect(unplacedTags(document)).toEqual(['Brand New']);
    expect(unplacedTags(fakeDocument())).toEqual([]);
  });

  it('keeps only the admin routes on the admin page', () => {
    const doc = appDocument(fakeDocument(), DocsAppEnum.ADMIN);
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/admin/dashboard',
      '/blogs',
      '/blogs/assets',
      '/files',
    ]);
    expect(doc.paths['/blogs'].get).toBeUndefined();
    expect(doc.paths['/blogs'].post?.tags).toEqual(['Blog']);
    expect(doc.paths['/admin/dashboard'].get?.tags).toEqual(['Dashboard']);
    expect(Object.keys(doc.components?.schemas ?? {}).sort()).toEqual([
      'AdminCard',
      'BlogInput',
    ]);
  });

  it('keeps only the customer routes, renamed, on the customer page', () => {
    const doc = appDocument(fakeDocument(), DocsAppEnum.CUSTOMER);
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/blogs',
      '/blogs/assets',
      '/bookings/me',
      '/files',
    ]);
    expect(doc.paths['/blogs'].post).toBeUndefined();
    expect(doc.paths['/blogs'].get?.tags).toEqual(['Website: Blog']);
    // Schemas reached through another schema stay.
    expect(Object.keys(doc.components?.schemas ?? {}).sort()).toEqual([
      'Board',
      'MyBooking',
    ]);
    const names = (doc.tags ?? []).map((tag) => tag.name);
    expect(names.indexOf('My Bookings')).toBeLessThan(
      names.indexOf('Website: Blog'),
    );
  });

  it('keeps only the partner routes on the partner page', () => {
    const doc = appDocument(fakeDocument(), DocsAppEnum.PARTNER);
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/files',
      '/media-partner/billboards',
    ]);
  });

  it('leaves the full document untouched', () => {
    const full = fakeDocument();
    const before = JSON.stringify(full);
    appDocument(full, DocsAppEnum.ADMIN);
    allDocument(full);
    expect(JSON.stringify(full)).toBe(before);
  });

  it('prefixes every group with its app on the all-routes page', () => {
    const doc = allDocument(fakeDocument());
    expect(doc.paths['/admin/dashboard'].get?.tags).toEqual([
      'Admin · Dashboard',
    ]);
    expect(doc.paths['/blogs'].post?.tags).toEqual(['Admin · Blog']);
    expect(doc.paths['/blogs'].get?.tags).toEqual(['Customer · Website: Blog']);
    expect(doc.paths['/blogs/assets'].post?.tags?.[0]).toMatch(/^Shared · /);
    const names = (doc.tags ?? []).map((tag) => tag.name);
    expect(names[0]).toBe('Admin · Dashboard');
    expect(names.indexOf('Customer · My Bookings')).toBeLessThan(
      names.indexOf('Customer · Website: Blog'),
    );
    expect(Object.keys(doc.paths)).toHaveLength(6);
  });
});
