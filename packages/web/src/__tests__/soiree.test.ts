import { describe, expect, it } from 'vitest';
import { MUSIC_DEFAULTS } from '@partyhub/shared';
import { usesLocalCertificate } from '../certificate/local.js';
import { musicFile, musicForRoom } from '../sounds.js';

const at = (href: string) => usesLocalCertificate(new URL(href));

describe('Certificat local', () => {
  it('reconnaît une adresse de la maison en HTTPS, pas un vrai domaine', () => {
    expect(at('https://192.168.1.156/j/9909')).toBe(true);
    expect(at('https://10.0.0.4')).toBe(true);
    expect(at('https://serveur.local')).toBe(true);
    expect(at('http://192.168.1.156:8282')).toBe(false);
    expect(at('https://partyhub.example.com')).toBe(false);
    expect(at('https://172.217.20.1')).toBe(false);
  });
});

describe('Musique de la salle', () => {
  it('suit la salle, puis le jeu', () => {
    expect(musicForRoom('waiting', 'boum', 'quiz').slot).toBe('menus');
    expect(musicForRoom('in_game', 'promoteur', 'plateau')).toEqual({ slot: 'partie' });
    expect(musicForRoom('in_game', 'sauteurs', 'plateau').file).toContain('action');
    expect(musicForRoom('in_game', 'mort-de-rire', 'quiz').file).toContain('macabre');
    expect(musicForRoom('ended', 'boum', 'quiz').slot).toBe('fin');
  });
  it('se tait quand on chante ou qu’un jeu importé a ses sons', () => {
    expect(musicForRoom('in_game', 'karaoke', 'quiz').slot).toBeNull();
    expect(musicForRoom('in_game', 'pkg-cartes', 'cartes').slot).toBeNull();
  });
  it('met un fond discret quand on écrit ou vote, et se tait quand une voix ou une vidéo joue', () => {
    expect(musicForRoom('in_game', 'nimporte-quoi', 'quiz', 'ecriture')).toMatchObject({ slot: 'partie', doux: true });
    expect(musicForRoom('in_game', 'nimporte-quoi', 'quiz', 'montre').slot).toBeNull();
    expect(musicForRoom('in_game', 'karaoke', 'quiz', 'pick').slot).toBe('partie');
    for (const phase of ['load', 'repete', 'sing', 'replay'])
      expect(musicForRoom('in_game', 'karaoke', 'quiz', phase).slot, phase).toBeNull();
    for (const phase of ['studio', 'ecoute'])
      expect(musicForRoom('in_game', 'bruitages', 'quiz', phase).slot).toBeNull();
  });
  it('laisse toujours passer le choix de l’administrateur', () => {
    expect(musicFile('partie', MUSIC_DEFAULTS.partie, '/sons/x.mp3')).toBe('/sons/x.mp3');
    expect(musicFile('partie', '/api/assets/1', '/sons/x.mp3')).toBe('/api/assets/1');
    expect(musicFile('partie', null, '/sons/x.mp3')).toBeNull();
  });
});
