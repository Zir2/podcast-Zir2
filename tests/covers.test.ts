import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createCoverCache } from '../server/covers.ts';

const original = await sharp({ create: { width: 3000, height: 3000, channels: 3, background: '#336699' } })
  .jpeg()
  .toBuffer();

describe('Cover verkleinern', () => {
  it('holt jedes Bild nur einmal und liefert es klein aus', async () => {
    let calls = 0;
    const cover = createCoverCache(async () => {
      calls++;
      return new Response(new Uint8Array(original));
    });
    const [a, b] = await Promise.all([cover('https://example.test/c.jpg', 192), cover('https://example.test/c.jpg', 192)]);
    expect(calls).toBe(1);
    expect(b).toBe(a);
    expect(a.type).toBe('image/webp');
    expect((await sharp(a.body).metadata()).width).toBe(192);
  });

  it('versucht es nach einem Fehler neu und lehnt fremde Protokolle ab', async () => {
    let calls = 0;
    const cover = createCoverCache(async () => {
      calls++;
      return new Response('nein', { status: 500 });
    });
    await expect(cover('https://example.test/c.jpg', 192)).rejects.toThrow('500');
    await expect(cover('https://example.test/c.jpg', 192)).rejects.toThrow('500');
    expect(calls).toBe(2);
    await expect(cover('file:///etc/hosts', 192)).rejects.toThrow('Web-Adresse');
  });
});
