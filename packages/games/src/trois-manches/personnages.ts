/** Personnages très connus : le nom, puis les mots interdits à la deuxième manche. */
export interface Personnage {
  nom: string;
  interdits: string[];
}
const L = `Napoléon|empereur, Corse, Waterloo
Jules César|Rome, empereur, salade
Cléopâtre|Égypte, nez, lait
Jeanne d’Arc|bûcher, voix, Orléans
Louis XIV|roi, soleil, Versailles
Marie-Antoinette|brioche, guillotine, reine
Charlemagne|école, barbe, empereur
Vercingétorix|Gaulois, Alésia, César
Christophe Colomb|Amérique, bateau, Inde
Léonard de Vinci|Joconde, peintre, inventeur
Albert Einstein|relativité, langue, savant
Marie Curie|radium, Nobel, Pologne
Isaac Newton|pomme, gravité, savant
Vincent van Gogh|oreille, tournesols, peintre
Pablo Picasso|cubisme, peintre, Espagne
Mozart|musique, piano, Autriche
Beethoven|sourd, symphonie, piano
Victor Hugo|Misérables, barbe, écrivain
Molière|théâtre, malade, avare
Jésus|croix, Noël, église
Dieu|ciel, prier, créer
Le diable|enfer, cornes, rouge
Adam et Ève|pomme, serpent, paradis
Moïse|mer, commandements, barbe
Bouddha|gros, méditer, Asie
Gandhi|Inde, paix, jeûne
Le pape|Vatican, blanc, église
Che Guevara|Cuba, béret, tee-shirt
Nelson Mandela|Afrique du Sud, prison, président
Charles de Gaulle|général, Londres, nez
Jacques Chirac|pomme, président, vache
François Hollande|président, scooter, pluie
Emmanuel Macron|président, Brigitte, Élysée
Barack Obama|président, États-Unis, Michelle
Donald Trump|président, cheveux, États-Unis
La reine Elizabeth|Angleterre, chapeau, corgi
Le roi Charles|Angleterre, Diana, oreilles
Lady Di|princesse, tunnel, Angleterre
Michael Jackson|moonwalk, gant, chanteur
Elvis Presley|rock, banane, Las Vegas
Madonna|chanteuse, vierge, soutien-gorge
Freddie Mercury|Queen, moustache, chanteur
Johnny Hallyday|rock, moto, feu
Céline Dion|Titanic, Québec, chanteuse
Édith Piaf|rien, moineau, chanteuse
Claude François|douche, Alexandrie, chanteur
Charles Aznavour|bohème, Arménie, chanteur
Mylène Farmer|rousse, chanteuse, libertine
Aya Nakamura|Djadja, chanteuse, JO
Lady Gaga|chanteuse, viande, poker
Beyoncé|chanteuse, Jay-Z, diva
Shakira|hanches, Colombie, chanteuse
Britney Spears|chanteuse, rasée, bébé
Bob Marley|reggae, Jamaïque, dreadlocks
John Lennon|Beatles, lunettes, chanteur
Marilyn Monroe|blonde, robe, actrice
Charlie Chaplin|moustache, canne, muet
Louis de Funès|gendarme, grimace, comique
Gérard Depardieu|acteur, gros, Russie
Brigitte Bardot|animaux, actrice, Saint-Tropez
Jean Dujardin|acteur, surf, Brice
Omar Sy|acteur, intouchable, rire
Leonardo DiCaprio|Titanic, ours, acteur
Arnold Schwarzenegger|muscles, robot, gouverneur
Sylvester Stallone|boxe, Rocky, Rambo
Bruce Lee|kung-fu, dragon, karaté
Chuck Norris|barbe, blagues, coup de pied
Mister Bean|ours, mini, Anglais
Zinédine Zidane|foot, tête, chauve
Kylian Mbappé|foot, tortue, Paris
Cristiano Ronaldo|foot, Portugal, abdos
Lionel Messi|foot, Argentine, petit
Usain Bolt|courir, Jamaïque, éclair
Rafael Nadal|tennis, Espagne, slip
Mike Tyson|boxe, oreille, tatouage
Teddy Riner|judo, géant, médaille
Tony Parker|basket, Eva Longoria, Spurs
Harry Potter|sorcier, lunettes, cicatrice
Dark Vador|père, masque, sabre
Dracula|vampire, sang, cercueil
Frankenstein|monstre, savant, boulons
King Kong|singe, immeuble, géant
Godzilla|Japon, monstre, ville
Tarzan|jungle, liane, singe
Zorro|masque, épée, Z
Robin des Bois|flèche, forêt, voler
Sherlock Holmes|détective, pipe, Watson
James Bond|espion, 007, martini
Indiana Jones|fouet, chapeau, serpents
Terminator|robot, futur, revenir
E.T.|téléphone, maison, extraterrestre
Batman|chauve-souris, Robin, nuit
Superman|cape, slip, voler
Spider-Man|araignée, toile, mur
Hulk|vert, colère, muscles
Wonder Woman|lasso, amazone, femme
Le Père Noël|cadeaux, barbe, traîneau
La fée Clochette|Peter Pan, minuscule, poussière
Le Petit Chaperon rouge|loup, grand-mère, panier
Blanche-Neige|nains, pomme, miroir
Cendrillon|chaussure, minuit, citrouille
Pinocchio|nez, bois, mentir
Le Petit Prince|mouton, rose, planète
Barbe-Bleue|femmes, clé, château
Astérix|Gaulois, potion, petit
Obélix|menhir, sanglier, gros
Tintin|Milou, reporter, houppette
Lucky Luke|ombre, cow-boy, Dalton
Gaston Lagaffe|bureau, sieste, gaffe
Homer Simpson|jaune, bière, donut
Bob l’éponge|jaune, mer, carré
Mario|plombier, moustache, champignon
Pikachu|jaune, éclair, Pokémon
Sonic|hérisson, bleu, vite
Lara Croft|tombes, pistolets, jeu vidéo
Barbie|poupée, rose, Ken
Casimir|dinosaure, orange, île
Dora l’exploratrice|sac à dos, singe, carte
Shrek|ogre, vert, âne
La Joconde|sourire, tableau, Louvre
La statue de la Liberté|New York, flamme, couronne
Merlin l’Enchanteur|magie, Arthur, barbe
Le roi Arthur|épée, table ronde, Graal
Quasimodo|bossu, cloches, Notre-Dame
La Mort|faux, squelette, mourir
Poutine|Russie, guerre, torse
Kim Jong-un|Corée, dictateur, missile
Kim Kardashian|fesses, télé, Kanye
Nabilla|allô, shampoing, télé
Cyril Hanouna|télé, chroniqueurs, nouilles
Jean-Pierre Foucault|millionnaire, miss, télé
Philippe Etchebest|cuisine, cauchemar, crier
Cyril Lignac|cuisine, gourmand, croquant
Nicolas Hulot|écologie, Ushuaïa, ministre
Commandant Cousteau|bonnet, mer, bateau
Bernard Tapie|Marseille, foot, affaires
Steve Jobs|Apple, téléphone, col roulé
Elon Musk|Tesla, fusée, Twitter
Mark Zuckerberg|Facebook, robot, réseau
Ronald McDonald|clown, hamburger, frites`;
export const PERSONNAGES: readonly Personnage[] = L.split('\n').map((l) => {
  const [nom, mots] = l.split('|') as [string, string];
  return { nom, interdits: mots.split(', ') };
});
