/** Ce qu’un suspect porte sur lui ce soir-là. Quatre valeurs par trait : assez pour se croiser, pas pour s’accuser. */
export const TRAITS = {
  lieu: { question: 'Où étiez-vous ?', valeurs: ['à la cave', 'dans le jardin', 'à la cuisine', 'aux toilettes'] },
  odeur: { question: 'Vous sentez quoi ?', valeurs: ['le fromage', 'l’essence', 'la lavande', 'le chien mouillé'] },
  chaussures: {
    question: 'Vos chaussures ?',
    valeurs: ['des claquettes', 'des talons', 'des bottes', 'des chaussettes trouées'],
  },
  poche: {
    question: 'Dans vos poches ?',
    valeurs: ['un tire-bouchon', 'une saucisse', 'un ticket de tombola', 'une petite cuillère'],
  },
} as const;
export type Trait = keyof typeof TRAITS;
export const NOMS_TRAITS = ['lieu', 'odeur', 'chaussures', 'poche'] as const satisfies readonly Trait[];
export type Fiche = Record<Trait, string>;

/** Ce que le commissaire annonce quand la police trouve une trace. Sans prénom : la voix est gardée. */
export const TRACES: Readonly<Record<Trait, (v: string) => string>> = {
  lieu: (v) => `Un voisin insomniaque est formel : juste avant le drame, quelqu’un rôdait ${v}.`,
  odeur: (v) => `Le chien de la brigade s’est évanoui. Sur les lieux, il flotte une odeur : ça sent ${v}.`,
  chaussures: (v) => `Empreintes dans la flaque. Le coupable portait ${v}. La police scientifique a beaucoup ri.`,
  poche: (v) => `On a trouvé ${v} sous le corps. La victime n’en avait pas. Quelqu’un l’a laissé tomber.`,
};

export interface Affaire {
  id: string;
  titre: string;
  crime: string;
  bruit: string;
}
const L = `Le nain de jardin | Du verre qui se brise | Minuit douze. Gérard, nain de jardin et pilier de la famille depuis mille neuf cent quatre-vingt-sept, est retrouvé en onze morceaux. Personne ne sortira d’ici avant que j’aie fini mon café.
Mort par raclette | Un œuf qui frit | Tonton Roland a été retrouvé la tête dans l’appareil à raclette. Le fromage, lui, a été volé. On hésite encore entre un meurtre et un goûter.
La mariée était en kit | L’orage | La mariée a disparu entre la mairie et le parking. Il ne reste qu’un voile, une jarretière et trois vis en trop. Le marié demande si le buffet est maintenu.
Le perroquet savait tout | Un cri de peur | Coco, perroquet de la maison, a été réduit au silence. Il répétait depuis trois jours le code de la carte bleue, et des choses bien pires sur chacun de vous.
Panique au jacuzzi | Un plongeon dans l’eau | Le voisin flotte dans le jacuzzi. À l’envers, et en costume. L’eau est à trente-huit degrés, l’ambiance beaucoup moins.
Le dernier réveillon de mamie | Une cloche | Mamie Josette venait de changer son testament. Elle a fini dans la bûche. Pâtissière jusqu’au bout, elle avait encore la cuillère en bouche.
Qui a débranché papi ? | Un vieux modem | Papi a été débranché pour recharger une trottinette électrique. La trottinette est à cent pour cent. Papi, un peu moins.
Le clown ne rira plus | Un rire diabolique | Le clown de l’anniversaire a été retrouvé sous le château gonflable. Son nez couine encore. C’est notre seul témoin.`;
export const AFFAIRES: readonly Affaire[] = L.split('\n').map((l) => {
  const [titre, bruit, crime] = l.split(' | ') as [string, string, string];
  return { id: titre, titre, bruit, crime };
});

export const FINS = {
  attrape:
    'Affaire classée. Le coupable est menotté, il a gardé son verre. Vous auriez pu me le dire plus tôt, j’avais un métro.',
  echappe:
    'Vous venez d’envoyer un innocent en prison. Le vrai coupable reprend du dessert. Belle soirée, tout le monde.',
} as const;
