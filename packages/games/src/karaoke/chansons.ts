import type { KaraokeGenre } from './source.js';

/**
 * Chansons prêtes à chanter, proposées d’un appui : clip ou enregistrement officiel, avec des paroles minutées
 * (vérifié le 28 décembre 2026). Si un extrait disparaît, le serveur cherche la même chanson sous une autre référence.
 */
export interface Chanson {
  source: 'extrait';
  videoId: string;
  title: string;
  channel: string;
  genre: KaraokeGenre;
}

const chanson = (videoId: string, title: string, channel: string, genre: KaraokeGenre = 'clip'): Chanson => ({
  source: 'extrait',
  videoId,
  title,
  channel,
  genre,
});

export const CHANSONS: readonly Chanson[] = [
  chanson('1445728025', 'Les lacs du Connemara', 'Michel Sardou'),
  chanson('1828954118', 'Les démons de minuit', 'Images'),
  chanson('274663484', 'Alexandrie Alexandra', 'Claude François', 'chanson'),
  chanson('1751443478', 'Les Champs-Élysées', 'Joe Dassin'),
  chanson('1438518776', 'Allumer le feu', 'Johnny Hallyday'),
  chanson('454295254', 'Pour que tu m’aimes encore', 'Céline Dion'),
  chanson('1547809780', 'Les sardines', 'Patrick Sébastien'),
  chanson('1519853446', 'Quand la musique est bonne', 'Jean-Jacques Goldman'),
  chanson('696819361', 'Cendrillon', 'Téléphone', 'chanson'),
  chanson('481622883', 'L’aventurier', 'Indochine'),
  chanson('322417717', 'Voyage voyage', 'Desireless', 'chanson'),
  chanson('1338819124', 'Ella, elle l’a', 'France Gall'),
  chanson('1445705904', 'Laissez-moi danser', 'Dalida'),
  chanson('1468138958', 'Tu m’oublieras', 'Larusso'),
  chanson('897154588', 'Je t’aime', 'Lara Fabian', 'chanson'),
  chanson('1689540683', 'Désenchantée', 'Mylène Farmer'),
  chanson('1371412228', 'Djadja', 'Aya Nakamura'),
  chanson('1444849194', 'Alors on danse', 'Stromae'),
  chanson('1413335940', 'Ramenez la coupe à la maison', 'Vegedream', 'chanson'),
  chanson('1445688466', 'Louxor j’adore', 'Philippe Katerine'),
  chanson('1770554293', 'Freed from Desire', 'Gala'),
  chanson('1634702275', 'I Will Survive', 'Gloria Gaynor'),
  chanson('1440982435', 'Dancing Queen', 'ABBA'),
  chanson('6781027645', 'Bohemian Rhapsody', 'Queen', 'chanson'),
  chanson('1559523359', 'Never Gonna Give You Up', 'Rick Astley', 'chanson'),
  chanson('273143820', '…Baby One More Time', 'Britney Spears', 'chanson'),
  chanson('359219329', 'Total Eclipse of the Heart', 'Bonnie Tyler'),
  chanson('1446735932', 'Livin’ on a Prayer', 'Bon Jovi'),
  chanson('1317478262', 'Born to Be Alive', 'Patrick Hernandez', 'chanson'),
];

/** Titre proposé d’un appui. Sans `videoId`, le serveur cherche la chanson au moment où on la choisit. */
export interface Titre {
  title: string;
  channel: string;
  videoId?: string;
}

const titres = (texte: string): Titre[] =>
  texte
    .trim()
    .split('\n')
    .map((ligne) => {
      const [channel, title] = ligne.split(' | ') as [string, string];
      return { channel: channel.trim(), title: title.trim() };
    });

/** Les rayons du karaoké. Le premier est vérifié titre par titre à chaque version. */
export const RAYONS: ReadonlyArray<{ id: string; nom: string; titres: readonly Titre[] }> = [
  { id: 'tubes', nom: '🔥 Les tubes', titres: CHANSONS },
  {
    id: 'annees80',
    nom: '🕺 Années 80-90',
    titres: titres(`
      Gilbert Montagné | On va s’aimer
      Gilbert Montagné | Sous les sunlights des tropiques
      Jean-Pierre Mader | Macumba
      Début de Soirée | Nuit de folie
      Peter et Sloane | Besoin de rien, envie de toi
      Partenaire Particulier | Partenaire particulier
      Niagara | L’amour à la plage
      Lio | Banana Split
      Herbert Léonard | Pour le plaisir
      Émile et Images | Jusqu’au bout de la nuit
      Philippe Lafontaine | Cœur de loup
      Alliage | Baila
      2Be3 | Partir un jour
      Ménélik | Bye bye
      Ophélie Winter | Dieu m’a donné la foi
    `),
  },
  {
    id: 'variete',
    nom: '🇫🇷 Variété',
    titres: titres(`
      Johnny Hallyday | Que je t’aime
      Johnny Hallyday | L’envie
      Michel Sardou | La maladie d’amour
      Michel Sardou | En chantant
      Claude François | Cette année-là
      Daniel Balavoine | Le chanteur
      Michel Berger | La groupie du pianiste
      Jean-Jacques Goldman | Je te donne
      Jean-Jacques Goldman | Envole-moi
      Francis Cabrel | Je l’aime à mourir
      Renaud | Mistral gagnant
      Patrick Bruel | Casser la voix
      Édith Piaf | Non, je ne regrette rien
      Charles Aznavour | Emmenez-moi
      Jacques Brel | Ne me quitte pas
      Garou | Belle
      Kyo | Dernière danse
      Louane | Avenir
      Vianney | Pas là
      Florent Pagny | Savoir aimer
    `),
  },
  {
    id: 'fete',
    nom: '🍻 Fête et bêtises',
    titres: titres(`
      Patrick Sébastien | Le petit bonhomme en mousse
      Patrick Sébastien | Tourner les serviettes
      La Compagnie créole | C’est bon pour le moral
      La Compagnie créole | Au bal masqué
      Zouk Machine | Maldòn
      Licence IV | Viens boire un p’tit coup à la maison
      Les Charlots | Merci patron
      Carlos | Big bisou
      Bézu | À la queue leu leu
      Bratisla Boys | Stach stach
      Michaël Youn | Fous ta cagoule
      Fatal Bazooka | Parle à ma main
      Pierre Perret | Le zizi
      Annie Cordy | Tata Yoyo
      Las Ketchup | The Ketchup Song
    `),
  },
  {
    id: 'inter',
    nom: '🌍 International',
    titres: titres(`
      Journey | Don’t Stop Believin’
      Queen | Don’t Stop Me Now
      Queen | We Are the Champions
      ABBA | Mamma Mia
      ABBA | Gimme! Gimme! Gimme!
      Whitney Houston | I Wanna Dance with Somebody
      Whitney Houston | I Will Always Love You
      Village People | Y.M.C.A.
      The Weather Girls | It’s Raining Men
      Cyndi Lauper | Girls Just Want to Have Fun
      Eurythmics | Sweet Dreams
      a-ha | Take On Me
      Europe | The Final Countdown
      Survivor | Eye of the Tiger
      Oasis | Wonderwall
      Radiohead | Creep
      Spice Girls | Wannabe
      Backstreet Boys | I Want It That Way
      Céline Dion | My Heart Will Go On
      Adele | Someone Like You
      Adele | Rolling in the Deep
      Lady Gaga | Bad Romance
      Shakira | Waka Waka
      Miley Cyrus | Flowers
    `),
  },
];
