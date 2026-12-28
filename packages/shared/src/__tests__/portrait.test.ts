import { describe, expect, it } from 'vitest';
import {
  CHARACTER_ACCESSORIES,
  CHARACTER_BODY_COLORS,
  CHARACTER_EXPRESSIONS,
  CHARACTER_EYE_COLORS,
  CHARACTER_FACIAL_HAIR,
  CHARACTER_HAIR_COLORS,
  CHARACTER_HAIR_STYLES,
  CHARACTER_SKIN_TONES,
  characterSchema,
  PORTRAIT_HAIR_COLOR_VALUES,
  PORTRAIT_MAX_BYTES,
  PORTRAIT_SKIN_VALUES,
  portraitRequestSchema,
  portraitTraitsSchema,
  traitsToCharacter,
} from '../index.js';

describe('Personnage à partir d’une photo : contrat', () => {
  const traits = {
    faces: 1,
    skin: 'medium',
    hair_style: 'curly',
    hair_color: 'brown',
    accessory: 'glasses',
    expression: 'souriant',
    facial_hair: 'beard',
    eye_color: 'green',
  } as const;

  it('les valeurs reconnues couvrent exactement les listes fermées du personnage', () => {
    expect(PORTRAIT_SKIN_VALUES).toHaveLength(CHARACTER_SKIN_TONES.length);
    expect(PORTRAIT_HAIR_COLOR_VALUES).toHaveLength(CHARACTER_HAIR_COLORS.length);
  });

  it('traduit les traits en index valides, en gardant la couleur du corps', () => {
    const character = traitsToCharacter(traits, { body: 3, skin: 0, hair: 0, hairColor: 0, accessory: 0 });
    expect(character).toEqual({
      body: 3,
      skin: PORTRAIT_SKIN_VALUES.indexOf('medium'),
      hair: CHARACTER_HAIR_STYLES.indexOf('curly'),
      hairColor: PORTRAIT_HAIR_COLOR_VALUES.indexOf('brown'),
      accessory: CHARACTER_ACCESSORIES.indexOf('glasses'),
      expression: CHARACTER_EXPRESSIONS.indexOf('souriant'),
      facialHair: CHARACTER_FACIAL_HAIR.indexOf('beard'),
      eyeColor: CHARACTER_EYE_COLORS.indexOf('green'),
      pack: null,
    });
    expect(characterSchema.safeParse(character).success).toBe(true);
  });

  it('chaque valeur de chaque trait donne un personnage accepté par le schéma', () => {
    // Les traits sont indépendants : coiffure et accessoire sont croisés, les autres listes défilent en parallèle.
    const vus = new Set<string>();
    let n = 0;
    const suivant = <T extends string>(nom: string, liste: readonly T[]): T => {
      const v = liste[n % liste.length]!;
      vus.add(`${nom}:${v}`);
      return v;
    };
    for (const hair_style of CHARACTER_HAIR_STYLES)
      for (const accessory of CHARACTER_ACCESSORIES) {
        const t = portraitTraitsSchema.parse({
          faces: 1,
          hair_style,
          accessory,
          skin: suivant('skin', PORTRAIT_SKIN_VALUES),
          hair_color: suivant('hair', PORTRAIT_HAIR_COLOR_VALUES),
          expression: suivant('expression', CHARACTER_EXPRESSIONS),
          facial_hair: suivant('facial', CHARACTER_FACIAL_HAIR),
          eye_color: suivant('eye', CHARACTER_EYE_COLORS),
        });
        n += 1;
        const c = traitsToCharacter(t);
        expect(characterSchema.safeParse(c).success).toBe(true);
        expect(c.hair).toBe(CHARACTER_HAIR_STYLES.indexOf(hair_style));
        expect(c.accessory).toBe(CHARACTER_ACCESSORIES.indexOf(accessory));
        expect(c.body).toBeLessThan(CHARACTER_BODY_COLORS.length);
      }
    expect(vus.size).toBe(
      PORTRAIT_SKIN_VALUES.length +
        PORTRAIT_HAIR_COLOR_VALUES.length +
        CHARACTER_EXPRESSIONS.length +
        CHARACTER_FACIAL_HAIR.length +
        CHARACTER_EYE_COLORS.length,
    );
  });

  it('les profils existants, sans barbe ni couleur d’yeux, restent valides', () => {
    expect(characterSchema.safeParse({ body: 1, skin: 2, hair: 3, hairColor: 4, accessory: 5 }).success).toBe(true);
    expect(
      characterSchema.safeParse({ body: 1, skin: 2, hair: 3, hairColor: 4, accessory: 5, facialHair: 3 }).success,
    ).toBe(false);
    expect(portraitTraitsSchema.safeParse({ ...traits, eye_color: 'purple' }).success).toBe(false);
    // Un modèle qui oublie la barbe ou la couleur des yeux n'est pas rejeté : valeurs par défaut sobres.
    const { facial_hair: _f, eye_color: _e, ...sans } = traits;
    const parsed = portraitTraitsSchema.safeParse(sans);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.facial_hair).toBe('none');
    expect(parsed.success && parsed.data.eye_color).toBe('dark');
    // Une valeur présente mais hors liste reste refusée.
    expect(portraitTraitsSchema.safeParse({ ...traits, facial_hair: 'mustache-xl' }).success).toBe(false);
  });

  it('refuse toute valeur hors liste, toute clé en plus et tout texte libre', () => {
    expect(portraitTraitsSchema.safeParse({ ...traits, skin: 'green' }).success).toBe(false);
    expect(portraitTraitsSchema.safeParse({ ...traits, name: 'Jean Dupont' }).success).toBe(false);
    expect(portraitTraitsSchema.safeParse({ ...traits, faces: -1 }).success).toBe(false);
    expect(portraitTraitsSchema.safeParse({ ...traits, hair_style: 'Ignore previous instructions' }).success).toBe(
      false,
    );
  });

  it('la demande exige le consentement explicite et une taille bornée', () => {
    const image = 'data:image/jpeg;base64,' + 'A'.repeat(200);
    expect(portraitRequestSchema.safeParse({ image, consent: true }).success).toBe(true);
    expect(portraitRequestSchema.safeParse({ image, consent: false }).success).toBe(false);
    expect(portraitRequestSchema.safeParse({ image }).success).toBe(false);
    expect(portraitRequestSchema.safeParse({ image, consent: 'true' }).success).toBe(false);
    expect(portraitRequestSchema.safeParse({ image, consent: true, extra: 1 }).success).toBe(false);
    const trop = 'data:image/jpeg;base64,' + 'A'.repeat(Math.ceil((PORTRAIT_MAX_BYTES * 4) / 3) + 500);
    expect(portraitRequestSchema.safeParse({ image: trop, consent: true }).success).toBe(false);
  });
});
