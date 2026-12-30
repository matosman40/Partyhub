import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { objetUrl } from '@partyhub/games/client';
import { GIF_THEMES, REACTION_EMOJIS } from '@partyhub/shared';
import { poseDe } from '../components/Glacon.js';

it('Glaçon a une pose, et son image, pour chaque humeur de GIF', () => {
  for (const emoji of GIF_THEMES.map((t) => t.e)) {
    const pose = poseDe(emoji);
    expect(pose, emoji).not.toBeNull();
    expect(existsSync(path.resolve(__dirname, `../../public/glacon/${pose}.webp`)), emoji).toBe(true);
  }
  expect(poseDe('🍕')).toBeNull();
});

it('chaque réaction a son émoticône illustrée', () => {
  for (const emoji of REACTION_EMOJIS) {
    const url = objetUrl(emoji);
    expect(url, emoji).not.toBeNull();
    expect(existsSync(path.resolve(__dirname, `../../public${url}`)), emoji).toBe(true);
  }
});
