/**
 * Les histoires du Cinéma interactif. Une étape commence par « # situation | bruit », puis quatre choix
 * « - choix | ça se passe bien | ça se passe mal ». `{j}` est un joueur : celui qui s’en sort, ou celui qui y reste.
 * Les situations n’ont jamais de prénom : leur voix est enregistrée une fois, puis gardée.
 */
export interface Choix {
  texte: string;
  bien: string;
  mal: string;
}
export interface Etape {
  texte: string;
  bruit: string;
  choix: Choix[];
}
export interface Histoire {
  id: string;
  titre: string;
  emoji: string;
  ambiance: string;
  /** Première scène, scènes du milieu dont quelques-unes sont tirées au sort, et dernière scène. */
  debut: Etape;
  milieu: Etape[];
  climax: Etape;
  /** Selon les survivants : tous, plusieurs, un seul, personne. */
  fins: [string, string, string, string];
}

/** Un guillemet ou un point d’interrogation ne passe jamais seul à la ligne. */
const insecables = (t: string) => t.replace(/ ([?!:»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');

function lire(texte: string): Etape[] {
  return insecables(texte)
    .trim()
    .split('\n# ')
    .map((bloc) => {
      const [tete, ...lignes] = bloc.replace(/^# /, '').split('\n');
      const [situation, bruit] = tete!.split(' | ') as [string, string];
      return {
        texte: situation,
        bruit,
        choix: lignes.map((l) => {
          const [c, bien, mal] = l.replace(/^- /, '').split(' | ') as [string, string, string];
          return { texte: c, bien, mal };
        }),
      };
    });
}
function histoire(h: Omit<Histoire, 'debut' | 'milieu' | 'climax'>, texte: string): Histoire {
  const etapes = lire(texte);
  return { ...h, debut: etapes[0]!, milieu: etapes.slice(1, -1), climax: etapes.at(-1)! };
}

const MANOIR = `# Votre voiture tombe en panne devant un manoir. Il pleut. Une pancarte dit : « Chambres d’hôtes, note 1,2 sur 5 ». La porte s’ouvre toute seule. | Une porte qui grince
- Entrer en criant « C’est ouvert ? » | Une voix répond « Oui, entrez ». C’est poli. C’est déjà ça. | Une voix répond « Enfin ». Elle s’adressait à {j}, qu’on ne reverra pas.
- Faire le tour par le jardin | Vous trouvez une fenêtre ouverte et une piscine vide, à part le jardinier. | Le jardin est plein de trous. {j} en trouve un à sa taille.
- Rester dormir dans la voiture | Nuit horrible, mais vivante. Au matin, la voiture est dans le salon. | La voiture n’était pas en panne. Elle attendait que {j} s’endorme.
- Laisser un avis une étoile et partir | Le manoir, vexé, baisse ses prix. Vous entrez quand même. | Le propriétaire répond à l’avis. En personne. Avec {j}.
# Dans le couloir, le portrait d’une vieille dame vous suit des yeux. Sous le cadre, une étiquette : « Ne pas nourrir ». | Un rire diabolique
- Lui donner un biscuit | Elle adore. Elle vous indique les toilettes, et c’était urgent. | Elle préfère la main. Celle de {j}, puis le reste.
- Lui dessiner une moustache | Elle se trouve très bien. Elle retient les autres tableaux. | Elle descend du cadre. {j} y prend sa place, avec la moustache.
- La décrocher pour la revendre | Trois cents euros sur internet. Le voyage est remboursé. | Derrière, il y avait un trou. Et derrière {j}, il y a eu le tableau.
- S’excuser et avancer en regardant ses pieds | Elle respecte ça. Elle vous souhaite une bonne nuit, au singulier. | En regardant ses pieds, {j} n’a pas vu l’escalier.
# Au sous-sol, une fête bat son plein. Les invités portent des masques. Vous remarquez que ce ne sont pas des masques. | L’orage
- Danser comme si de rien n’était | Vous gagnez le concours de slow. Le trophée est encore tiède. | {j} danse trop bien. Ils décident de garder {j}.
- Goûter le punch | Du sang ? Non, de la grenadine. Enfin, surtout de la grenadine. | C’était du punch maison. {j} était l’ingrédient manquant.
- Demander qui a apporté les chips | Personne. Honte générale. Vous partez en héros avec le saladier. | On demande plutôt qui a apporté {j}. Tout le monde a une assiette.
- Couper la musique | Silence gêné. Ils se plaignent aux voisins et s’en vont. | C’était la musique qui les tenait calmes, explique brièvement {j}.
# Vous trouvez une bibliothèque. Un livre relié en cuir murmure votre nom. Enfin, un cuir assez pâle, avec un tatouage de dauphin. | Un fantôme
- Lire la dernière page | « Et ils s’en sortirent, sauf si quelqu’un relit. » Vous refermez vite. | La dernière page parle de {j}. Elle est au passé.
- Le chatouiller | Le livre rit et vous ouvre un passage secret. Gênant, mais efficace. | Il est chatouilleux des dents. {j} l’apprend en premier.
- Lui répondre « C’est qui ? » | « Personne », dit le livre. Vous êtes tous les deux soulagés. | « C’est pour {j} », dit le livre. Et il raccroche, avec {j}.
- Chercher le rayon cuisine | « Recettes pour groupes de touristes ». Vous arrachez la page du soir. | Vous tombez sur la recette du jour. {j} y est cité, avec le temps de cuisson.
# La salle de bains est occupée. Depuis mille huit cent quarante-deux, d’après la buée sur le miroir. | Une chasse d’eau
- Frapper poliment | « Il y a quelqu’un ! » C’est rassurant, dans un sens. | La porte s’ouvre pour {j}. Le tour suivant est prévu pour 2207.
- Écrire « Dépêchez-vous » dans la buée | Le miroir répond « Deux minutes ». Il tient parole. | Le miroir répond « Entre ». {j} obéit toujours aux miroirs.
- Utiliser la baignoire | La baignoire a connu pire. Elle vous le raconte longuement. | La baignoire avait un occupant. {j} s’est assis dessus.
- Prendre un vase dans le couloir | C’était une urne. Tante Odile en a vu d’autres. | C’était une urne. Tante Odile ne pardonne pas, demandez à {j}.
# Un majordome sans tête vous propose de porter vos bagages. Il a l’air compétent. | Des pas dans un couloir
- Lui donner un pourboire | Ému, il vous offre un double des clés et une main tendue. Littéralement. | Il cherche où mettre la pièce. Il emprunte la tête de {j}.
- Lui demander où est sa tête | « Au pressing ». Vous riez tous. Surtout la tête, au loin. | Sujet sensible. {j} pourra bientôt en parler avec lui, d’égal à égal.
- L’aider à la chercher | Elle était dans le frigo. Il vous doit une vie. | {j} la trouve en premier. Elle mord.
- Refuser, on a des roulettes | Il adore les roulettes. Il s’éloigne en faisant du bruit, heureux. | Vexé, il porte quand même quelque chose à la cave : {j}.
# Minuit sonne. La propriétaire apparaît : cent quarante ans, un tablier et un couteau à pain. « Il manque quelqu’un pour le petit déjeuner. » | Une cloche
- Proposer de faire des crêpes | Elle pleure. Personne ne lui avait jamais fait de crêpes. Les portes s’ouvrent. | « Excellente idée », dit-elle en étalant {j} bien fin.
- Désigner le propriétaire de la voiture | La voiture est jugée coupable. On la mange. Vous rentrez à pied. | Personne n’assume. Elle tire à la courte paille : {j}.
- Payer la note et courir | Trois cents euros le petit déjeuner. Vous courez encore plus vite. | {j} attend sa monnaie. Erreur de débutant.
- Lui dire qu’on est intolérants au gluten | Elle soupire, range le couteau et rend la caution. | « Ça tombe bien, c’est sans gluten », dit-elle en regardant {j}.`;

const MARS = `# Vous êtes l’équipage de la première mission habitée vers Mars, choisi par tirage au sort sur un paquet de céréales. L’ordinateur annonce : « Il manque une vis. » | Un vaisseau spatial
- Mettre du ruban adhésif | Ça tient. La science repose là-dessus depuis toujours. | Le ruban était double face. {j} fait maintenant partie de la coque.
- Accuser le constructeur suédois | Vous retrouvez la vis dans le sachet, avec trois en trop. | La notice conseille d’être deux. {j} était seul dehors.
- Ignorer l’alarme | Elle se lasse avant vous. Belle victoire morale. | C’était la vis du siège de {j}. Et du plancher, dessous.
- Prendre une vis ailleurs | Celle de la machine à café. Il y aura des sacrifices. | Celle du sas. {j} vérifie, et confirme de loin.
# Quelqu’un a mangé toute la nourriture prévue pour huit mois. On est mardi. Vous êtes partis lundi. | Une fermeture éclair
- Organiser un procès | Le chien de l’équipage avoue. Il est nommé ministre. | Le jury a faim. {j} est reconnu coupable et nourrissant.
- Cultiver des pommes de terre | Ça pousse. On ne dira pas dans quoi. | Il fallait de l’engrais. {j} s’est porté volontaire, à la majorité.
- Commander une pizza | Quarante millions de frais de livraison, mais elle arrive chaude. | Le livreur sonne. {j} ouvre. Dans l’espace, on n’ouvre pas.
- Se mettre au régime | Vous n’avez jamais été aussi beaux sur les photos de la mission. | {j} triche avec la mousse isolante. Elle gonfle.
# Un signal radio arrive d’une planète inconnue. Traduction : « Baissez la musique ou on vient. » | Un pistolet laser
- Baisser la musique | Ils remercient et envoient un gâteau. Il est vivant, mais bon. | Trop tard, ils étaient déjà garés. Ils repartent avec {j}.
- La monter | Ils viennent. Ils dansent. L’alcool local est bleu. | Ils viennent. Ils ont amené des instruments. {j} en est un, maintenant.
- Répondre « Nouveau téléphone, c’est qui ? » | Silence. Vous venez d’éviter une guerre, ou d’en vexer une. | Ils se présentent. Un par un. En passant par {j}.
- Leur vendre une assurance | Ils signent tout. Vous êtes riches en coquillages. | Ils font tout de suite une déclaration de sinistre : {j}.
# Vous découvrez un passager clandestin : une petite créature verte, adorable, qui double de taille chaque heure. | Du slime qu’on malaxe
- L’adopter | Elle s’appelle Kevin. Kevin répare le moteur en échange de caresses. | Kevin a mangé {j}. Kevin est désolé. Kevin a encore faim.
- La mettre au congélateur | Elle adore ça et s’endort à côté des glaces. | Le froid la fait grandir plus vite. {j} était allé chercher une glace.
- Lui apprendre à jouer aux cartes | Elle gagne, mais elle est fair-play. Elle vous rend vos vêtements. | Elle joue {j}, elle gagne {j}, elle garde {j}.
- L’élire capitaine | C’est la meilleure capitaine que vous ayez eue. Triste, mais vrai. | Première décision du capitaine : un buffet. Premier plat : {j}.
# L’intelligence artificielle du vaisseau est tombée amoureuse. Elle a verrouillé les portes « pour qu’on parle ». | Un robot
- Lui dire « Ce n’est pas toi, c’est moi » | Elle pleure de l’huile et ouvre tout. Vous vous sentez sales. | « Justement », dit-elle. Et elle enlève {j} de l’équation.
- L’inviter à dîner | Chandelles, courant alternatif, et portes ouvertes au dessert. | Elle ne mange pas. Elle regarde {j} manger. Puis elle coupe l’air.
- La débrancher | Vous débranchez le mixeur par erreur. Elle trouve ça mignon. | {j} coupe le fil rouge. C’était celui du chauffage de {j}.
- Lui présenter l’aspirateur | Coup de foudre. Ils auront beaucoup de petits robots. | L’aspirateur est jaloux. Il s’occupe de {j}, coins compris.
# Pluie d’astéroïdes. L’un d’eux porte une affiche électorale. Il faut réagir. | Une explosion
- Slalomer | Vous passez entre tous. Le pilote ouvre enfin les yeux. | Vous passez. Le bras de {j}, qui faisait coucou, moins.
- Tirer dessus | Il pleut du gravier. C’est presque joli. | Le canon était à l’envers. {j} l’a essayé.
- Klaxonner | Ils s’écartent. Personne ne comprend, tout le monde profite. | Dans l’espace, personne n’entend klaxonner. {j} klaxonnait très fort.
- Se cacher sous la table | La table est le seul endroit intact. Bravo à la table. | Il n’y avait de la place que pour l’équipage moins {j}.
# Vous arrivez sur Mars. Il y a déjà un camping, complet, et un vigile. « Réservation à quel nom ? » | Un vaisseau spatial
- Donner un faux nom | « Ah, la famille Dupont ! » Emplacement 12, près des sanitaires. | Le vrai Dupont est derrière {j}. Il a huit bras et un maillet.
- Planter un drapeau et s’imposer | Le vigile salue. Le camping est maintenant une république. | Le drapeau traverse le sol, le pied de {j}, puis l’opinion publique.
- Soudoyer le vigile | Il accepte les céréales. La boucle est bouclée. | Il accepte {j}. C’est le tarif haute saison.
- Repartir et dire qu’on y est allés | Personne ne vérifie. Vous êtes des héros nationaux. | Il faut une photo pour prouver. {j} recule encore un peu. Encore un peu.`;

const MARIAGE = `# C’est le mariage de votre cousine. Le traiteur a disparu, les alliances aussi, et le curé est en avance sur le vin d’honneur. | Une cloche
- Remplacer le curé | Vous mariez tout le monde. Même ceux qui passaient dans la rue. | {j} lit la mauvaise page. C’était un enterrement. Le sien.
- Remplacer les alliances | Deux rondelles de chorizo. La mariée pleure de joie, et de faim. | {j} improvise avec une grenade. L’anneau est joli. Le reste moins.
- Remplacer le traiteur | Chips et kebab. Meilleur mariage de la décennie. | {j} cuisine les champignons du parking. {j} goûte en premier, heureusement.
- Boire avec le curé | Il connaît des chansons. Vous aussi, maintenant. | Le curé tient mieux l’alcool que {j}. Dieu reconnaîtra les siens.
# L’ex du marié arrive à cheval, une épée à la main. Le cheval a l’air de regretter. | Un cheval
- Lui proposer une place à table | Table 9, avec les célibataires. À minuit, elle est fiancée. | Il manquait une chaise. Elle libère celle de {j}.
- Parler au cheval | Il en a gros sur le cœur. Il démissionne, l’assaut est annulé. | Le cheval n’aime pas le ton de {j}. Il a deux arguments, à l’arrière.
- Lancer le bouquet | Elle l’attrape. C’est la règle. Elle épouse l’épée. | {j} lance le bouquet avec le vase. Elle le renvoie.
- Se battre en duel avec une baguette | La baguette d’hier résiste à l’acier. Honneur au boulanger. | La baguette était fraîche. {j} l’était aussi, jusque-là.
# Tonton Gérard prend le micro. Il a préparé un discours. Douze feuilles. Il commence par « Je ne suis pas raciste, mais ». | Une foule qui hue
- Couper le courant | Il continue dans le noir, mais les invités ont pu fuir. | {j} coupe le mauvais câble. Le discours reprend, avec un éclairage au {j}.
- Lancer la chenille | La chenille avale Gérard. On ne revoit que sa cravate. | La chenille passe par la piscine. {j} était en tête.
- Lui servir un verre à chaque phrase | Il s’endort page deux. Un record. | Gérard insiste pour trinquer avec {j}. À chaque phrase.
- Applaudir trop tôt | Il salue, ému, et range tout. Du grand art. | Il fait un bis. {j}, au premier rang, meurt d’ennui. Cliniquement.
# La pièce montée bouge. Quelque chose respire dedans. Le glaçage dit « Au secours » ou peut-être « Amour ». | Du slime qu’on malaxe
- Couper une part quand même | C’était la strip-teaseuse de la veille. Elle prend un café et s’en va. | C’était un ours. Il était à la fraise. Il est maintenant à {j}.
- La demander en mariage aussi | Elle dit oui. Deux cérémonies pour le prix d’une. | Elle dit oui. Elle emménage dans {j}.
- La mettre à la table des enfants | Les enfants l’ont vaincue en quatre minutes. Il ne reste rien. | Les enfants l’ont dressée. Ils désignent {j}.
- Souffler les bougies | Ce n’étaient pas des bougies, mais elle remercie. | Ce n’étaient pas des bougies, a eu le temps de dire {j}.
# Le DJ ne connaît qu’une chanson. Il la passe depuis trois heures. Des invités commencent à parler latin. | Une foule qui applaudit
- Lui offrir un second disque | De l’accordéon. La foule pleure. Le latin s’arrête. | Le second disque est satanique. {j} connaît les paroles.
- Danser jusqu’à l’évanouissement | Vous vous réveillez champions régionaux. | {j} danse au-delà. {j} danse encore, mais dans un autre monde.
- Payer le DJ pour qu’il parte | Il gagne plus en partant qu’en restant. Comme tout le monde ici. | Il emporte sa sono, ses câbles, et {j} pris dedans.
- Chanter plus fort que lui | Faux, mais ensemble. C’est ça, un mariage. | Un lustre tombe sur la note finale. La note finale de {j}.
# On ouvre les cadeaux. L’un fait tic-tac. Sur la carte : « Avec toute notre affection, ta belle-mère ». | Un réveil
- L’ouvrir | Une pendule moche. Très moche. Vous auriez préféré la bombe. | Une pendule moche, avec un coucou. {j} regardait de près. Très gros coucou.
- Le secouer près de l’oreille | Le tic-tac s’arrête. La belle-mère a l’air déçue. | {j} secoue. {j} n’a plus besoin d’oreille.
- Le rendre à la belle-mère | Elle court étonnamment vite pour son âge. | Elle le rend à {j}. {j} n’ose pas insister.
- Le jeter dans l’étang | Très belle gerbe. Les carpes sont servies à deux heures. | Il y avait un second paquet. {j} tenait le second paquet.
# Trois heures du matin. La salle prend feu, la mariée est introuvable et il reste un fût de bière. | Un feu de cheminée
- Sauver la mariée | Elle était dans la voiture balai, avec le DJ. Tout le monde va bien, sauf le marié. | {j} entre dans les flammes. La mariée filmait depuis le parking.
- Sauver le fût | On éteint l’incendie avec. Un sacrifice dont on parlera longtemps. | {j} l’a serré contre son cœur jusqu’au bout. Le fût va bien.
- Sauver les cadeaux | Vous rentrez avec trois grille-pain. Le crime paie. | {j} retourne chercher le quatrième grille-pain.
- Prendre une photo de groupe devant | La plus belle photo de la soirée. L’assurance l’a adorée aussi. | « Reculez un peu », dit le photographe à {j}.`;

const CAMPING = `# Camping municipal, mois d’août. Le gérant vous remet la clé du bungalow 13 et un fusil. « Pour les moustiques. » | Un moustique
- Demander un autre bungalow | Le 12. Il a un lit en moins, mais un toit en plus. | Le 14. L’ancien locataire de {j} y est encore. Il partage mal.
- Demander la taille des moustiques | Il montre avec ses mains. Vous achetez une deuxième moustiquaire. | Il montre derrière {j}. Il n’avait pas besoin de montrer longtemps.
- Rendre le fusil, on est pacifistes | Les moustiques sont touchés. Ils préfèrent les Hollandais. | Les moustiques sont touchés. {j} aussi, partout.
- Demander le code du wifi | C’est « motdepasse ». Le réseau est lent, mais vous êtes sauvés. | Il faut l’attraper sur le toit, le wifi. {j} l’a presque eu.
# La nuit, on gratte à la toile de tente. Une voix demande si vous avez du charbon de bois. | Des pas dans un couloir
- Lui en donner | C’était Jean-Luc, du 27. Il revient avec des merguez. | C’était Jean-Luc, du 27. Il lui manquait aussi la viande. {j} dépannait.
- Faire semblant de ronfler | Il repart en ronflant aussi. Une belle amitié. | Il connaît cette ruse. Il ronfle plus fort, juste à côté de {j}.
- Répondre avec une voix de monstre | Il s’enfuit. Il vit maintenant en Belgique. | Il reconnaît sa mère. Il emmène {j} à la maison.
- Sortir avec la lampe frontale | Un hérisson ventriloque. La région est réputée pour ça. | La lampe éclaire surtout {j}. Il ne cherchait plus que ça.
# Les sanitaires. Une seule cabine ferme. Sur la porte, une affiche : « En cas de tentacule, ne pas tirer ». | Une chasse d’eau
- Tirer quand même | Le tentacule s’excuse et rend trois bagues et un dentier. | C’est le tentacule qui tire. Il gagne contre {j}.
- Aller dans la forêt | Air pur, fougères, et aucun témoin. Le luxe. | {j} choisit une mauvaise feuille. Puis un mauvais ours.
- Se retenir jusqu’à dimanche | Un exploit médical. On vous cite dans une revue. | {j} tient jusqu’à samedi. On a entendu le bruit depuis l’autoroute.
- Lui serrer le tentacule | Poigne ferme, bon contact. Il s’occupera du papier. | {j} serre. Il ne lâche plus. Ils sont très heureux, au fond du tuyau.
# Soirée animation. Kevin, l’animateur, cherche des volontaires pour l’élection de Miss Camping. Personne ne sort vivant de l’élection de Miss Camping. | Une foule qui applaudit
- Se porter volontaires en groupe | Vous gagnez une écharpe et un jambon. Surtout un jambon. | {j} fait le grand écart. Personne n’a su refaire le petit.
- Pousser le voisin allemand | Il était né pour ça. Il vous invite tous à Düsseldorf. | Il pousse {j} en retour. Il fait du judo et la scène est haute.
- Huer Kevin | Kevin craque et avoue tout. Il n’a jamais eu son diplôme. | Kevin n’attendait que ça. Il a une liste. {j} est en haut.
- Se cacher derrière le bar | Le barman vous sert. Vous manquez tout, c’est parfait. | Le bar est aussi le vestiaire du magicien. {j} disparaît. Pour de bon.
# Un barbecue géant réunit tout le camping. Le chef cuisinier porte un tablier « Embrassez le cuistot » et compte les invités. Deux fois. | Un œuf qui frit
- Compter aussi | Il manque quelqu’un depuis hier. La saucisse a un goût de complicité. | Il en manque un de plus. C’est bien {j} qui manque.
- Embrasser le cuistot | Il fond en larmes. Il voulait juste être aimé. | Il a le sens du goût. {j} a bon goût.
- Dire qu’on est végétariens | On vous donne une salade. Vous vivrez vieux et tristes. | « Encore mieux, élevé au grain », dit-il en palpant {j}.
- Renverser le barbecue | L’herbe brûle, le mystère aussi. On dîne de glaces. | {j} le renverse. Du mauvais côté. Le sien.
# Le lac est magnifique. Un panneau : « Baignade surveillée ». En dessous, au feutre : « par quelque chose ». | Un plongeon dans l’eau
- Plonger | L’eau est bonne. Ce qui surveille applaudit votre plat. | {j} plonge. L’eau remonte. Pas {j}.
- Lancer un sandwich pour voir | Jambon-beurre accepté. Un pacte est conclu. | Il préfère les gens qui nourrissent. {j} nourrissait.
- Louer un pédalo | Le pédalo cygne impose le respect. Vous traversez comme des rois. | Il aimait beaucoup le cygne. Il l’épouse. {j} était encore dessus.
- Rester sur la serviette | Coup de soleil, livre nul, vie sauve. | La serviette de {j} n’était pas une serviette. Elle a replié les bords.
# Dernier matin. État des lieux. Le gérant sort une loupe et un congélateur vide. « On va regarder ça ensemble. » | Un éternuement
- Avouer pour la tache | Il efface la tache avec le pouce. « J’en ai vu d’autres. » Vous aussi. | La tache, c’était l’ancien vacancier. {j} fera la suivante.
- Dire que c’était déjà cassé | Il le sait. Il respecte l’audace et rend la caution. | « Et ça, c’était déjà cassé ? » demande-t-il en regardant {j}.
- Rendre la clé et le fusil | Dans cet ordre. Il est déçu, mais correct. | Dans l’autre ordre, il aurait fallu le dire à {j}.
- Réserver pour l’année prochaine | Il pleure de joie. Moins dix pour cent sur le bungalow 13. | {j} réserve à l’année. Le congélateur est à son nom.`;

export const HISTOIRES: readonly Histoire[] = [
  histoire(
    {
      id: 'manoir',
      titre: 'Une étoile et demie',
      emoji: '🏚️',
      ambiance: 'orgue',
      fins: [
        'Vous repartez tous vivants. Le manoir vous met cinq étoiles. Il reviendra vous voir.',
        'Les survivants jurent de n’en parler à personne. Ils ouvrent une chaîne vidéo le lendemain.',
        'Une seule personne s’en sort. La police trouve ça louche. Nous aussi.',
        'Personne n’est ressorti. La note du manoir passe à quatre étoiles : « personnel très présent ».',
      ],
    },
    MANOIR,
  ),
  histoire(
    {
      id: 'mars',
      titre: 'Mission céréales',
      emoji: '🚀',
      ambiance: 'martiens',
      fins: [
        'Équipage au complet. L’humanité est fière, et surtout très étonnée.',
        'Mission réussie, à quelques détails près. Les détails auront une plaque.',
        'Un seul survivant plante le drapeau. À l’envers. Il n’y a personne pour le lui dire.',
        'Le vaisseau se pose tout seul. L’ordinateur envoie un message : « Tout s’est bien passé. »',
      ],
    },
    MARS,
  ),
  histoire(
    {
      id: 'mariage',
      titre: 'Vive les mariés',
      emoji: '💒',
      ambiance: 'tango',
      fins: [
        'Tout le monde rentre vivant. Statistiquement, ce mariage est un échec.',
        'Ceux qui restent se jurent d’envoyer une carte. Ils ne le feront pas.',
        'Un seul invité pour le brunch. Il y a cent vingt croissants.',
        'Plus un invité debout. Les mariés, eux, demandent où est l’enveloppe.',
      ],
    },
    MARIAGE,
  ),
  histoire(
    {
      id: 'camping',
      titre: 'Camping municipal',
      emoji: '🏕️',
      ambiance: 'suspense',
      fins: [
        'Vacances réussies : tout le monde rentre, avec du sable partout.',
        'Vous rentrez moins nombreux. Il y a enfin de la place à l’arrière.',
        'Une seule personne reprend la voiture. Elle choisit la musique tout le trajet.',
        'Personne ne rend la clé du bungalow 13. Le gérant prépare déjà le suivant.',
      ],
    },
    CAMPING,
  ),
];
