import { createHash } from 'node:crypto';

/**
 * Images et sons libres de Wikimedia Commons, choisis un par un, pour jouer sans aucune clé. Une liste fixe plutôt
 * qu’une recherche : les moteurs gratuits se limitent à quelques demandes par jour. Rien n’est copié dans PartyHub.
 */
interface Libre {
  fichier: string;
  /** Auteur et licence, affichés avec le contenu. */
  credit: string;
}
export interface SonLibre extends Libre {
  solution: string;
  /** Nom du son dans les jeux (voir packages/games/src/web/sons.ts). */
  bruit?: string;
}

const lire = (texte: string): string[][] =>
  texte
    .trim()
    .split('\n')
    .map((l) => l.split(' | ').map((x) => x.trim()));

export const IMAGES_LIBRES: readonly Libre[] = lire(`
Camel face close-up.jpg | Qasaur, CC BY 3.0
Llama Portrait (8564867495).jpg | Eric Kilby, CC BY-SA 2.0
Llama Portrait (3986598701).jpg | Alex Proimos, CC BY 2.0
Domestic Goat Portrait (aka).jpg | André Karwath, CC BY-SA 2.5
Dog wearing a hat.jpg | Bklibcat67, CC0
Dog wearing a Pumpkin Hat.jpg | Sayers1, CC BY-SA 4.0
Ohlees professional tiger mascot costume.jpg | Ohleesmascotcostume, CC BY-SA 4.0
Thurston the Great Magician - Strobridge Litho. Co..jpg | Strobridge, domaine public
Thurston, the famous magician - East Indian Rope Trick.jpg | Strobridge, domaine public
Cat Sphynx. Kittens. img 11.jpg | Dmitry Makeev, CC BY-SA 4.0
Proboscis monkey (Nasalis larvatus) composite.jpg | Charles J. Sharp, CC BY-SA 4.0
Proboscis monkey (Nasalis larvatus) female Labuk Bay.jpg | Charles J. Sharp, CC BY-SA 4.0
Psychrolutes phrictus 1.jpg | NOAA/MBARI, domaine public
Naked mole-rat.jpg | Mehgan Murphy, CC0
Oceanografic Sea Lion Mouth 02.jpg | Rafa Esteve, CC BY-SA 4.0
Barnum & Bailey clowns and geese2.jpg | Strobridge, domaine public
`).map(([fichier, credit]) => ({ fichier: fichier!, credit: credit! }));

export const SONS_LIBRES: readonly SonLibre[] = lire(`
Blue British Shorthair cat snoring 01.ogg | Czeva, CC BY-SA 4.0 | un chat qui ronfle | Un ronfleur
Toilet-flush.ogg | DrTrumpet, CC BY-SA 4.0 | une chasse d’eau | Une chasse d’eau
Bear growl.ogg | Shizhao, CC BY 3.0 | un ours de mauvaise humeur | Un ours
Slime wet smacking.ogg | stephan, domaine public | du slime qu’on malaxe | Du slime qu’on malaxe
Flatulence.wav | JohnSumisu, CC BY-SA 3.0 | exactement ce que vous pensez | Un pet
Chainsaw 10.ogg | ezwa, domaine public | une tronçonneuse | Une tronçonneuse
Dial up connection (short).oga | PDSounds, CC0 | un vieux modem | Un vieux modem
Man grunts like pig.ogg | stilgar, domaine public | un homme qui imite le cochon | Un cochon
Rubber Duck Squeaker.ogg | Dragonhawk12, CC BY-SA 4.0 | un canard en plastique | Un canard en plastique
Rubber squeaking.ogg | stephan, domaine public | du caoutchouc qu’on frotte | Du caoutchouc qu’on frotte
Cat hissing - Zabuhailo.wav | Zabuhailo, CC0 | un chat furieux | Un chat en colère
157763 felix-blume a-donkey-is-braying-in-his-enclosure-in-south-of-france.wav | Félix Blume, CC0 | un âne du sud de la France | Un âne
Evil laugh.ogg | freesound, CC0 | un rire diabolique | Un rire diabolique
Double sneeze (man).ogg | Nikolay Komarov, CC BY-SA 4.0 | un double éternuement | Un éternuement
Dacelo novaeguineae ANWC X00520.opus | V. Powys, CC BY 3.0 | un kookaburra, un oiseau australien
Sheep bleating.ogg | earthcalling, domaine public | un mouton | Un mouton
Vacuum and trumpet.ogg | ezwa, domaine public | un aspirateur et une trompette. Oui, ensemble
Single Frog Croak.oga | MichaeltheFox8621, CC BY-SA 4.0 | une seule grenouille | Une grenouille
Rooster crowing.oga | Georgethewriter, CC BY-SA 3.0 | un coq | Un coq
Door handle creaking.ogg | Wikimedia Commons, domaine public | une poignée de porte | Une porte qui grince
`).map(([fichier, credit, solution, bruit]) => ({
  fichier: fichier!,
  credit: credit!,
  solution: solution!,
  ...(bruit ? { bruit } : {}),
}));

const nomDe = (fichier: string) => fichier.replaceAll(' ', '_');

export const adresseImage = (fichier: string): string =>
  `https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/${encodeURIComponent(nomDe(fichier))}&width=960`;

/** Commons garde une copie MP3 de chaque son, que toutes les télévisions savent lire. */
export function adresseSon(fichier: string): string {
  const nom = nomDe(fichier);
  const cle = createHash('md5').update(nom).digest('hex');
  const sur = encodeURIComponent(nom).replaceAll('(', '%28').replaceAll(')', '%29');
  return `https://upload.wikimedia.org/wikipedia/commons/transcoded/${cle[0]}/${cle.slice(0, 2)}/${sur}/${sur}.mp3`;
}
