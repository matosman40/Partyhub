import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { GIF_THEMES, REACTION_EMOJIS } from '@partyhub/shared';
import { poseDe } from '../components/Glacon.js';

it('Glaçon a une pose, et son image, pour chaque réaction et chaque humeur', () => {
  for (const emoji of [...REACTION_EMOJIS, ...GIF_THEMES.map((t) => t.e)]) {
    const pose = poseDe(emoji);
    expect(pose, emoji).not.toBeNull();
    expect(existsSync(path.resolve(__dirname, `../../public/glacon/${pose}.webp`)), emoji).toBe(true);
  }
  expect(poseDe('🍕')).toBeNull();
});
