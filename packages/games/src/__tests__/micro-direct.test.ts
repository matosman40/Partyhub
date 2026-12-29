import { describe, expect, it } from 'vitest';
import { gainVoix, presser, siffle } from '../client/micro-direct.js';
import { adresseCadre, adresseSansDomaine, lireMessage } from '../media-quiz/client/youtube-cadre.js';

describe('micro en direct', () => {
  const PAS = 48_000 / 2048;
  /** Spectre avec un fond à −90 dB et des pics (hertz, décibels). */
  const spectre = (...pics: Array<[number, number]>) => {
    const s = new Float32Array(1024).fill(-90);
    for (const [hz, db] of pics) {
      const i = Math.round(hz / PAS);
      for (let k = -3; k <= 3; k++) s[i + k] = Math.max(s[i + k]!, db - Math.abs(k) * 6);
    }
    return s;
  };

  it('reconnaît un sifflement, et laisse chanter', () => {
    expect(siffle(spectre([2500, -12]), PAS)).toBe(true);
    // Une voix a des harmoniques ; un bruit faible ne gêne personne.
    expect(siffle(spectre([440, -14], [880, -24], [1320, -30]), PAS)).toBe(false);
    expect(siffle(spectre([2500, -60]), PAS)).toBe(false);
  });
  it('règle le volume : muet, naturel, puis renforcé', () => {
    expect([0, 50, 100].map(gainVoix)).toEqual([0, 1, 4]);
    expect(gainVoix(500)).toBe(4);
  });
  it('demande des paquets courts, une seule fois', () => {
    const sdp = 'm=audio 9 UDP/TLS/RTP/SAVPF 111 0\r\na=rtpmap:111 opus/48000/2\r\na=rtpmap:0 PCMU/8000\r\n';
    const court = presser(sdp);
    expect(court).toContain('a=rtpmap:111 opus/48000/2\r\na=ptime:10\r\n');
    expect(presser(court)).toBe(court);
    expect(presser('v=0\r\n')).toBe('v=0\r\n');
  });
});

describe('cadre YouTube', () => {
  it('s’adresse au lecteur sans cookie, avec l’adresse de la page', () => {
    const url = new URL(adresseCadre('N6KvA-_up_w', 12.7, false, 'https://192.168.1.156'));
    expect(url.origin + url.pathname).toBe('https://www.youtube-nocookie.com/embed/N6KvA-_up_w');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      start: '12',
      mute: '0',
      enablejsapi: '1',
      origin: 'https://192.168.1.156',
    });
  });
  it('comprend la lecture, la fin et le refus, et ignore le reste', () => {
    expect(lireMessage('{"event":"onStateChange","info":1}')).toEqual({ etat: 1 });
    expect(lireMessage('{"event":"infoDelivery","info":{"playerState":0}}')).toEqual({ etat: 0 });
    expect(lireMessage('{"event":"onError","info":150}')).toEqual({ erreur: true, code: 150 });
    expect(lireMessage('{"event":"infoDelivery","info":{"currentTime":12.5}}')).toEqual({ position: 12.5 });
    expect(['192.168.1.156', '[::1]', 'localhost', 'nas.local'].every(adresseSansDomaine)).toBe(true);
    expect(adresseSansDomaine('partyhub40.pages.dev')).toBe(false);
    for (const autre of ['{"event":"onReady"}', 'pas du json', 'null', 12, { event: 'onError' }]) {
      expect(lireMessage(autre)).toEqual({});
    }
  });
});
