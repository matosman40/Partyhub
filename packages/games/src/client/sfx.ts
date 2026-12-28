import type { SfxName } from '@partyhub/shared';

/**
 * Bruitages synthétisés, joués quand aucun fichier n’est choisi. Le ton est celui d’un dessin animé : ressorts,
 * trombone vexé, applaudissements. Chaque appel varie un peu (hauteur, durée, choix) pour ne pas lasser.
 */

export interface SfxKit {
  c: BaseAudioContext;
  bus: AudioNode;
  noise: AudioBuffer;
  /** Hasard injecté : un test peut le figer. */
  random: () => number;
}

type Points = Array<[number, number]>;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Voix : fréquence et volume suivent des points [secondes, valeur], avec vibrato et filtre facultatifs. */
function voix(
  { c, bus }: SfxKit,
  t: number,
  type: OscillatorType,
  freqs: Points,
  gain: number,
  dur: number,
  opts: { vibrato?: [hz: number, cents: number]; lowpass?: number; bandpass?: number; attack?: number } = {},
): void {
  const osc = c.createOscillator();
  osc.type = type;
  freqs.forEach(([at, f], i) =>
    i === 0 ? osc.frequency.setValueAtTime(f, t + at) : osc.frequency.exponentialRampToValueAtTime(f, t + at),
  );
  const g = c.createGain();
  const attack = opts.attack ?? 0.008;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.setValueAtTime(gain, t + Math.max(attack, dur * 0.55));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (opts.vibrato) {
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = opts.vibrato[0];
    depth.gain.value = opts.vibrato[1];
    lfo.connect(depth);
    depth.connect(osc.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.02);
  }
  const hz = opts.lowpass ?? opts.bandpass;
  if (hz) {
    const filter = c.createBiquadFilter();
    filter.type = opts.lowpass ? 'lowpass' : 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = opts.lowpass ? 1 : 1.6;
    osc.connect(filter);
    filter.connect(g);
  } else osc.connect(g);
  g.connect(bus);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Note percutée, qui s’éteint d’elle-même. */
function note(kit: SfxKit, t: number, type: OscillatorType, f: number, dur: number, gain: number, end = f): void {
  const { c, bus } = kit;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(bus);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function souffle(
  kit: SfxKit,
  t: number,
  dur: number,
  gain: number,
  type: BiquadFilterType,
  from: number,
  to: number,
  attack = 0.002,
): void {
  const { c, bus, noise, random } = kit;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(bus);
  src.start(t, random() * 0.5);
  src.stop(t + dur + 0.05);
}

function clap(kit: SfxKit, t: number, gain: number): void {
  for (const d of [0, 0.012, 0.024]) souffle(kit, t + d, 0.09, gain, 'bandpass', 1700, 1100);
}

/** Cuivres de fanfare : deux voix un peu fausses, comme un orchestre de fin de banquet. */
function cuivre(kit: SfxKit, t: number, m: number, dur: number, gain: number): void {
  const f = midi(m);
  voix(
    kit,
    t,
    'sawtooth',
    [
      [0, f * 0.97],
      [0.04, f],
    ],
    gain,
    dur,
    { lowpass: 2400, vibrato: [6, 12] },
  );
  voix(kit, t, 'square', [[0, f * 1.005]], gain * 0.35, dur, { lowpass: 1800 });
}

const SONS: Record<SfxName, (kit: SfxKit, t: number, k: number) => void> = {
  // Pose : un « ploc » de bouche.
  place: (kit, t, k) =>
    voix(
      kit,
      t,
      'sine',
      [
        [0, 300 * k],
        [0.05, 900 * k],
        [0.12, 420 * k],
      ],
      0.4,
      0.13,
    ),

  explode(kit, t) {
    souffle(kit, t, 0.9, 1, 'lowpass', 2600, 70);
    note(kit, t, 'sine', 150, 0.8, 0.95, 28);
    note(kit, t, 'square', 90, 0.25, 0.3, 40);
    // Les débris retombent, et le dernier est une casserole.
    for (let i = 0; i < 5; i++) souffle(kit, t + 0.35 + kit.random() * 0.5, 0.05, 0.22, 'highpass', 2500, 1500);
    [1900, 2670, 3410].forEach((f) => note(kit, t + 0.95, 'triangle', f, 0.35, 0.09));
  },

  crate(kit, t, k) {
    souffle(kit, t, 0.16, 0.55, 'bandpass', 1500 * k, 500);
    [0.03, 0.07, 0.12].forEach((d) => note(kit, t + d, 'triangle', (300 + kit.random() * 400) * k, 0.06, 0.3, 150));
  },

  // Ramassage : arpège qui monte, avec une étincelle.
  pickup(kit, t, k) {
    [76, 81, 85, 88].forEach((n, i) => note(kit, t + i * 0.05, 'square', midi(n) * k, 0.12, 0.26));
    note(kit, t + 0.2, 'sine', midi(100) * k, 0.3, 0.14);
  },

  // Élimination : une chute de dessin animé, et l’arrivée au sol.
  die(kit, t, k) {
    voix(
      kit,
      t,
      'triangle',
      [
        [0, 1300 * k],
        [0.62, 170 * k],
      ],
      0.38,
      0.66,
      { vibrato: [11, 60] },
    );
    souffle(kit, t + 0.66, 0.16, 0.6, 'lowpass', 500, 90);
    note(kit, t + 0.66, 'sine', 120, 0.2, 0.7, 45);
  },

  // Impact : une claque et son ressort.
  hit(kit, t, k) {
    souffle(kit, t, 0.07, 0.75, 'bandpass', 1900, 900);
    voix(
      kit,
      t + 0.03,
      'triangle',
      [
        [0, 180 * k],
        [0.32, 330 * k],
      ],
      0.32,
      0.34,
      { vibrato: [24, 500] },
    );
  },

  start(kit, t) {
    // Trois temps de batterie, puis la fanfare.
    [0, 0.14, 0.28].forEach((d) => {
      note(kit, t + d, 'sine', 160, 0.1, 0.7, 60);
      souffle(kit, t + d, 0.05, 0.25, 'highpass', 5000, 3000);
    });
    [
      [60, 64, 67],
      [60, 64, 67],
      [65, 69, 72],
      [67, 71, 74],
      [72, 76, 79],
    ].forEach((accord, i) => {
      const at = t + [0.42, 0.56, 0.7, 0.98, 1.26][i]!;
      accord.forEach((n) => cuivre(kit, at, n, i === 4 ? 0.7 : 0.13, 0.13));
    });
    souffle(kit, t + 1.26, 0.9, 0.28, 'highpass', 6000, 3500);
  },

  win(kit, t, k) {
    [72, 76, 79, 84].forEach((n, i) => note(kit, t + i * 0.07, 'square', midi(n) * k, 0.14, 0.15));
    [84, 88, 91].forEach((n) => cuivre(kit, t + 0.3, n - 12, 0.4, 0.1));
    clap(kit, t + 0.3, 0.4);
    clap(kit, t + 0.44, 0.4);
  },

  final(kit, t) {
    const notes: Array<[number, number, number]> = [
      [0, 67, 0.13],
      [0.15, 67, 0.13],
      [0.3, 67, 0.13],
      [0.45, 72, 0.42],
      [0.9, 67, 0.2],
      [1.12, 72, 0.9],
    ];
    for (const [d, n, long] of notes) [n, n + 4, n + 7].forEach((m) => cuivre(kit, t + d, m, long, 0.12));
    [0.45, 1.12].forEach((d) => souffle(kit, t + d, 0.8, 0.32, 'highpass', 6500, 3500));
    foule(kit, t + 1.1, 2.2, 0.5);
  },

  // Clic : un « pop » de bouchon, jamais deux fois le même.
  click: (kit, t, k) =>
    voix(
      kit,
      t,
      'sine',
      [
        [0, 420 * k],
        [0.045, 1050 * k],
      ],
      0.24,
      0.06,
    ),

  card(kit, t) {
    souffle(kit, t, 0.08, 0.45, 'highpass', 3000, 1200);
    note(kit, t, 'triangle', 520, 0.06, 0.16, 360);
  },
  draw: (kit, t) => souffle(kit, t, 0.16, 0.9, 'bandpass', 1300, 2600, 0.05),

  // Votre tour : on tape à la porte, puis la sonnette.
  turn(kit, t, k) {
    note(kit, t, 'sine', 210, 0.06, 0.5, 140);
    note(kit, t + 0.11, 'sine', 210, 0.06, 0.5, 140);
    [79, 84].forEach((n, i) => note(kit, t + 0.24 + i * 0.11, 'triangle', midi(n) * k, 0.32, 0.32));
  },

  chip(kit, t) {
    for (let i = 0; i < 5; i++) {
      const d = i * 0.035 + kit.random() * 0.012;
      souffle(kit, t + d, 0.03, 0.32, 'highpass', 5400, 3800);
      note(kit, t + d, 'sine', 2100 + kit.random() * 900, 0.04, 0.07);
    }
  },

  // Tic-tac d’horloge : deux hauteurs, au hasard.
  tic(kit, t) {
    note(kit, t, 'square', kit.random() < 0.5 ? 1450 : 1050, 0.03, 0.16, 800);
    souffle(kit, t, 0.02, 0.2, 'highpass', 6000, 5000);
  },

  boing: (kit, t, k) =>
    voix(
      kit,
      t,
      'triangle',
      [
        [0, 140 * k],
        [0.09, 420 * k],
        [0.7, 190 * k],
      ],
      0.42,
      0.72,
      { vibrato: [17, 420] },
    ),

  // Raté : le buzzer d’un jeu télévisé fauché.
  buzz(kit, t) {
    voix(
      kit,
      t,
      'sawtooth',
      [
        [0, 118],
        [0.5, 104],
      ],
      0.3,
      0.5,
      { lowpass: 1300 },
    );
    voix(
      kit,
      t,
      'square',
      [
        [0, 124],
        [0.5, 110],
      ],
      0.2,
      0.5,
      { lowpass: 900 },
    );
  },

  // Trombone vexé : quatre notes qui abandonnent.
  trombone(kit, t) {
    [58, 57, 56, 55].forEach((n, i) => {
      const f = midi(n);
      const long = i === 3 ? 0.85 : 0.26;
      voix(
        kit,
        t + i * 0.3,
        'sawtooth',
        [
          [0, f * 0.94],
          [0.07, f],
          [long, i === 3 ? f * 0.86 : f * 0.97],
        ],
        0.34,
        long,
        {
          lowpass: 1100,
          vibrato: i === 3 ? [5.5, 70] : [5, 15],
          attack: 0.03,
        },
      );
    });
  },

  prout(kit, t, k) {
    const dur = 0.35 + kit.random() * 0.5;
    const pas = Math.floor(dur / 0.05);
    const pts: Points = Array.from({ length: pas }, (_, i) => [i * 0.05, (75 + kit.random() * 55) * k]);
    voix(kit, t, 'sawtooth', pts, 0.55, dur, { lowpass: 620, vibrato: [31, 260] });
    souffle(kit, t, dur, 0.16, 'bandpass', 420, 240);
  },

  applaudir: (kit, t) => foule(kit, t, 1.6, 0.6),

  roulement(kit, t) {
    for (let i = 0; i < 34; i++) souffle(kit, t + i * 0.035, 0.05, 0.1 + (i / 34) * 0.3, 'bandpass', 2300, 1300);
    souffle(kit, t + 1.22, 0.7, 0.4, 'highpass', 6500, 3500);
    note(kit, t + 1.22, 'sine', 150, 0.25, 0.7, 50);
  },

  tada(kit, t) {
    [67, 71, 74].forEach((n) => cuivre(kit, t, n, 0.12, 0.15));
    [72, 76, 79, 84].forEach((n) => cuivre(kit, t + 0.16, n, 0.65, 0.12));
    souffle(kit, t + 0.16, 0.8, 0.3, 'highpass', 6500, 3500);
  },

  // Changement de scène : un rideau qui file.
  glisse(kit, t, k) {
    souffle(kit, t, 0.3, 0.5, 'bandpass', 500 * k, 3600 * k, 0.16);
    voix(
      kit,
      t,
      'sine',
      [
        [0, 260 * k],
        [0.28, 980 * k],
      ],
      0.12,
      0.3,
      { attack: 0.1 },
    );
  },
};

/** Une petite foule : des mains désordonnées, et deux sifflets quand elle est longue. */
function foule(kit: SfxKit, t: number, dur: number, gain: number): void {
  const mains = Math.round(dur * 26);
  for (let i = 0; i < mains; i++) {
    const d = kit.random() * dur;
    const fort = gain * (1 - d / dur) * (0.25 + kit.random() * 0.45);
    souffle(kit, t + d, 0.06, Math.max(0.01, fort * 5), 'bandpass', 900 + kit.random() * 1500, 800);
  }
  if (dur > 2) {
    voix(
      kit,
      t + 0.4,
      'sine',
      [
        [0, 1500],
        [0.12, 2500],
        [0.24, 1900],
        [0.5, 3000],
      ],
      0.09,
      0.52,
    );
  }
}

/** Planifie un bruitage à l’instant `t` du contexte. */
export function synthetiser(name: SfxName, kit: SfxKit, t: number): void {
  SONS[name](kit, t, 0.92 + kit.random() * 0.16);
}
