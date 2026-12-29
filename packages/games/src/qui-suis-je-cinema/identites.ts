/** Une identité secrète : un personnage de film, ou un acteur trouvé sur TMDB. */
export interface Identite {
  nom: string;
  /** Du plus vague au plus parlant. */
  indices: string[];
  /** Photo servie par PartyHub, ou null. */
  photo: string | null;
}

const L = `Dark Vador|un méchant de l’espace|je respire très fort|je suis ton père
Harry Potter|un orphelin à lunettes|j’ai une cicatrice|je vole sur un balai
James Bond|un agent secret|je bois beaucoup au travail|mon matricule compte trois chiffres
Indiana Jones|un professeur qui sèche ses cours|je déteste les serpents|j’ai un fouet et un chapeau
Forrest Gump|un homme simple|je cours très longtemps|la vie est une boîte de chocolats
Rocky|un sportif|je monte des escaliers|j’appelle Adrienne en hurlant
Terminator|quelqu’un de très froid|je viens du futur|je reviendrai
Gandalf|un vieux monsieur|je porte du gris, puis du blanc|on ne passe pas devant moi
Le Joker|un méchant qui rit|j’ai un maquillage raté|je déteste une chauve-souris
Batman|un riche célibataire|je sors surtout la nuit|je suis habillé en chauve-souris
Superman|un journaliste|je vole|je porte mon slip par-dessus
Spider-Man|un jeune maladroit|une bestiole m’a piqué|je grimpe aux murs
Hulk|un scientifique|je m’énerve facilement|je deviens vert
E.T.|un visiteur perdu|j’ai un très long doigt|je veux téléphoner maison
King Kong|un amoureux malheureux|je suis très poilu|je grimpe sur un gratte-ciel
Godzilla|un touriste encombrant|je sors de l’eau|je marche sur Tokyo
Dracula|un aristocrate|je dors dans une caisse|je déteste l’ail
Frankenstein|un savant qu’on confond avec sa créature|j’aime les orages|j’ai fabriqué un monstre
Jack Sparrow|un marin pas très net|je cherche toujours mon bateau|je suis capitaine et pirate
Zorro|un justicier|je porte un masque|je signe d’une seule lettre
Robin des Bois|un voleur sympathique|je vis en forêt|je prends aux riches
Tarzan|un homme peu habillé|j’ai été élevé par des singes|je crie dans les arbres
Hannibal Lecter|un médecin très poli|j’adore cuisiner|je mange les gens
Le Parrain|un chef de famille|je parle tout bas|je fais des offres qu’on ne refuse pas
Tony Montana|un homme d’affaires|je viens de Cuba|je présente ma petite amie à tout le monde
Rambo|un ancien soldat|je porte un bandeau rouge|je me recouds tout seul
Maximus|un général romain|je me bats dans une arène|je suis gladiateur
Barbie|une icône de mode|ma maison est rose|je suis une poupée
Mary Poppins|une employée de maison|je range en chantant|je vole avec un parapluie
Cruella|une styliste|j’ai les cheveux noirs et blancs|je veux un manteau en chiots
Blanche-Neige|une colocataire|je vis avec sept travailleurs|je ne devrais pas manger de pommes
Cendrillon|une femme de ménage|je dois rentrer avant minuit|j’ai perdu une chaussure
Shrek|un homme des bois|je vis dans un marais|je suis un ogre vert
Le Père Noël|un livreur de nuit|je porte du rouge|je passe par la cheminée
Astérix|un petit moustachu|je bois de la potion|je tape sur des Romains
Obélix|un livreur de pierres|je ne suis pas gros|je suis tombé dedans quand j’étais petit
OSS 117|un espion français|je suis fier de mon président|mon sourire est mon arme
Amélie Poulain|une serveuse|je m’occupe des affaires des autres|je vis à Montmartre
Brice de Nice|un surfeur|j’attends une vague|je casse les gens
Jacquouille|un serviteur|je viens du Moyen Âge|je dis que c’est okay
Godefroy de Montmirail|un chevalier|je suis perdu dans le temps|je voyage avec un gueux
François Pignon|un homme très gentil|je construis des tours en allumettes|on m’a invité à un dîner
Jean-Claude Dusse|un vacancier|j’ai souvent des problèmes sur le télésiège|je pourrais conclure sur un malentendu
Le gendarme de Saint-Tropez|un fonctionnaire nerveux|je travaille au bord de la mer|je poursuis les nudistes
Rabbi Jacob|un homme en fuite|je me cache derrière une barbe|je sais danser
Le Grinch|un voisin grincheux|je suis vert et poilu|je déteste Noël
Chucky|un jouet|je suis roux|je suis une poupée qui tue
Ghostface|quelqu’un qui téléphone beaucoup|je porte un masque blanc|j’aime les films d’horreur et les couteaux
Freddy Krueger|quelqu’un qui travaille la nuit|j’ai un pull rayé|je tue dans les rêves
Le requin des Dents de la mer|un gourmand|on entend ma musique avant moi|il vous faut un plus gros bateau
Neo|un informaticien|j’évite les balles|j’ai pris la pilule rouge
Yoda|un sage|petit et vert je suis|à l’envers je parle
Chewbacca|un copilote|je ne vais jamais chez le coiffeur|je grogne au lieu de parler
Rose de Titanic|une passagère|je pose sur un canapé|il y avait de la place sur la planche
Marty McFly|un lycéen|je suis toujours en retard, ou en avance|je voyage en DeLorean
Le Bossu de Notre-Dame|un sonneur|j’habite très haut à Paris|je ne me tiens pas droit
Pinocchio|un fils unique|je suis en bois|mon nez s’allonge
Peter Pan|un éternel enfant|je porte des collants|je vole au Pays imaginaire
Le capitaine Crochet|un marin manucuré|j’ai peur d’un crocodile|il me manque une main`;

export const PERSONNAGES_FILM: readonly Identite[] = L.split('\n')

  .map((l) => {
    const [nom, ...indices] = l.split('|');
    return { nom: nom!, indices, photo: null };
  });
