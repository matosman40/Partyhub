/**
 * Consignes du défi synchronisé. `meme` : il faut répondre comme les autres. `unique` : il faut être le seul. `vote` :
 * la meilleure réponse. `photo` : la même pose devant la caméra, au même moment.
 */
export type Genre = 'meme' | 'unique' | 'vote' | 'photo';
export interface Consigne {
  genre: Genre;
  texte: string;
  /** Réponses à toucher ; vide : on tape la sienne. */
  choix: string[];
}
const M = `Un animal de la ferme
Une couleur
Un chiffre entre 1 et 5=1/2/3/4/5
Une garniture de pizza
Un prénom de vieux
Une marque de bière
Pile, face ou tranche=Pile/Face/Tranche
Le plus bête d’entre nous
Un pays pour les vacances
Un objet dans une salle de bains
Pierre, feuille ou ciseaux=Pierre/Feuille/Ciseaux
Un film de Noël
Une insulte gentille
Une chanson pour danser
Le premier qui va s’endormir ce soir
Un légume que personne n’aime
Une maladie qu’on invente pour ne pas travailler
L’heure à laquelle on ira se coucher
Raclette, fondue ou tartiflette=Raclette/Fondue/Tartiflette
Un métier qui fait peur
Une partie du corps
Un super-pouvoir
Le meilleur moment de la soirée=L’apéro/Le repas/Le dessert/Les jeux/Le départ
Un cadeau pourri`;
const U = `Un animal qui vole
Un fromage
Quelque chose de rouge
Une raison de divorcer
Un mot qui rime avec « saucisse »
Quelque chose qu’on trouve dans une poubelle
Une ville de France
Une façon de mourir bêtement
Un instrument de musique
Un nombre entre 1 et 20
Une marque de voiture
Quelque chose qui pue
Un personnage de dessin animé
Une excuse pour être en retard
Un fruit
Quelque chose qu’on cache à sa mère
Une célébrité morte
Un truc qui se mange froid
Une position pour dormir
Quelque chose de mou`;
const V = `Le nom d’un nouveau parfum très raté
La pire chose à dire à un enterrement
Le slogan d’une maison de retraite
Ce que pense vraiment votre chat
La première phrase d’un discours de mariage catastrophique
Un nouveau commandement
Le titre du film de cette soirée
Ce que Papy crie dans son sommeil
Un message d’absence pour ne plus jamais revenir travailler
Le pire nom pour un bébé
Une règle à ajouter chez le dentiste
Ce qu’on trouve écrit dans les toilettes d’un château
Le SMS qu’il ne faut pas envoyer à son ex
Une bonne résolution honnête
La dernière phrase d’un héros très bête
Le nom de votre groupe de rock
Un ingrédient secret qu’il aurait fallu garder secret
Ce que dit le GPS quand il en a assez`;
const P = `Imitez un animal qui se réveille le matin
Faites la tête de quelqu’un qui a mis le pied dans l’eau
Posez comme sur une photo d’identité judiciaire
Imitez votre voisin de gauche
Faites la tête du matin du 1er janvier
Posez en statue grecque
Faites la tête de quelqu’un qui retient un pet
Imitez un poisson hors de l’eau
Faites la tête de celui qui ouvre un cadeau pourri
Posez en couverture d’un album de rap
Faites votre plus beau triple menton
Imitez un vampire chez le dentiste
Faites la tête de quelqu’un qui a tout compris, sauf la question
Posez en super-héros très fatigué
Imitez un canard en colère
Faites la tête de Mamie devant votre assiette vide`;
const lire = (bloc: string, genre: Genre): Consigne[] =>
  bloc.split('\n').map((l) => {
    const [texte, choix] = l.split('=');
    return { genre, texte: texte!, choix: choix?.split('/') ?? [] };
  });
export const CONSIGNES: readonly Consigne[] = [
  ...lire(M, 'meme'),
  ...lire(U, 'unique'),
  ...lire(V, 'vote'),
  ...lire(P, 'photo'),
];
