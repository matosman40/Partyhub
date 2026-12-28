/**
 * Questions du grand sondage. `sondage` : réponses d’une centaine de personnes, du jeu de données ProtoQA (université
 * du Massachusetts, CC BY 4.0), traduites et regroupées. `maison` : classement écrit pour ce jeu, sans sondage.
 */
export interface Reponse {
  texte: string;
  points: number;
  /** Autres façons de le dire. */
  mots: string[];
}
export interface Question {
  id: string;
  texte: string;
  source: 'sondage' | 'maison';
  reponses: Reponse[];
}

/** « Question ? | Réponse=score=synonyme,synonyme | … » */
const SONDAGE = `Que fait-on avant de partir au travail ? | Se laver=43=douche,brosser dents,toilette,salle de bain | Manger=30=petit déjeuner,déjeuner,café | S’habiller=7=habiller,vêtements | Prendre ses clés=7=clé,fermer la porte,porte | Se coiffer=5=coiffer,peigner,cheveux | Dire au revoir=4=embrasser,bisou
Que prépare-t-on avec du lait, des œufs et du sucre ? | Un gâteau=75=gateau,quatre quarts,cake | Une tarte=9=tarte | De la glace=7=glace,dessert | Des crêpes=6=crêpe,gaufre,pancake
Un légume gros comme votre tête ? | Une citrouille=54=citrouille,potiron,courge,potimarron | Un chou=21=chou,laitue,salade | Un melon=17=pastèque,melon | Une courgette=4=concombre,courgette | Un chou-fleur=1=chou fleur
Un sport qui demande beaucoup de matériel ? | Le football américain=36=foot américain,rugby | Le hockey=23=hockey | Le foot=14=football | Le baseball=8=base ball | Le golf=5=golf | La course automobile=4=formule 1,moto,voiture | L’escrime=2=escrime
En quoi transforme-t-on un garage ? | En salle de jeux=29=salle de fête,salon,jeux,fête | En commerce=17=boutique,magasin,bureau | En atelier=11=atelier,studio,bricolage | En cinéma=10=home cinéma,bar | En chambre=8=chambre,appartement | En débarras=6=stockage,cave,rangement
Qu’est-ce qui se coince dans les cheveux ? | Du chewing-gum=23=chewing gum,bonbon | Une brosse=21=peigne,brosse | Un élastique=16=boucle d’oreille,barrette,casquette | Des poux=10=pou,insecte,mouche,abeille | De la poussière=10=saleté,terre | Une feuille=7=feuille,branche | Des pellicules=6=pellicule | Des doigts=1=doigt,main
Un vêtement qu’on ne prête jamais ? | Un slip=84=culotte,caleçon,sous-vêtement,string,soutien-gorge | Un pull=5=chemise,tee-shirt | Des chaussettes=5=chaussette | Une cravate=3=montre,lunettes
Pourquoi met-on des gants ? | Contre le chaud ou le froid=38=froid,chaud,hiver,ski,four | Pour le ménage=12=vaisselle,nettoyer,ménage | Pour opérer=10=médecin,chirurgien,hôpital | Pour se protéger=9=protéger,protection | Pour des produits dangereux=8=produit,chimie,souder,travail | Pour le sport=7=boxe,sport,gardien,moto | Pour ne pas se salir=5=salir,jardin,jardiner
Que remplace-t-on souvent à la maison ? | Une ampoule=23=ampoule,lampe | Le papier toilette=15=papier,dentifrice | Les produits ménagers=9=éponge,sac,produit | La nourriture=8=manger,courses | Les meubles=8=meuble,chaise | Les rideaux=7=tapis,draps,couverture | Les piles=5=télé,télécommande,ordinateur
Qu’interdit-on aux enfants ? | Crier et sauter partout=31=crier,sauter,bruit,sauter sur le lit | L’alcool et la drogue=11=boire,fumer,alcool,drogue | Se battre=11=battre,taper,bagarre | Voler=9=voler,tuer | Courir=9=courir | Mentir=8=mentir,mensonge | Dire des gros mots=4=gros mot,insulte | Parler aux inconnus=4=inconnu,étranger
Un métier où l’on travaille la nuit ? | Gardien=63=veilleur,vigile,sécurité,gardien | Infirmier=13=médecin,urgentiste,infirmière,docteur | Barman=8=dj,serveur,bar | Policier=6=police,gendarme | Boulanger=5=boulangerie,pizza | Taxi=1=chauffeur
Que reproche-t-on à son prof de sport ? | Il est trop dur=41=strict,sévère,dur,fait souffrir | Il ne fait pas attention=15=ennuyeux,ignore,absent | Il est malpoli=13=impoli,méchant,crie | Il explique mal=10=nul,gros,incompétent | Il sent mauvais=7=pue,odeur,transpire | Il est énervant=3=agaçant,saoulant
Que fait-on avec ses amis, mais pas avec un inconnu ? | Sortir=29=cinéma,promener,balade | Se confier=15=secret,parler d’amour,confidence | S’embrasser=14=embrasser,câlin,blague | Boire=13=boire un verre,bière,manger,apéro | Dormir=8=dormir ensemble,pyjama | Péter=5=pet,pleurer,roter | Coucher ensemble=3=sexe,faire l’amour
De quoi se souvient-on toute sa vie ? | Son premier amour=30=premier baiser,amour,baiser | Ses parents=20=mère,famille,père | Un nom=14=nom,prénom,âge | Son enfance=12=enfance,école | Son anniversaire=6=anniversaire,naissance | Ses voyages=5=voyage,vacances,mariage | Un accident=2=accident
Qu’est-ce qui saute ? | Un kangourou=30=kangourou | Une grenouille=15=crapaud,grenouille | Un lapin=12=lapin,lièvre | Une sauterelle=7=criquet,puce,sauterelle | Une barrière=6=mur,haie | Un trampoline=5=trampoline | Un basketteur=4=basket | Une batterie=3=voiture,moteur
Que faut-il pour faire une pizza ? | Du fromage=47=fromage,mozzarella | De la farine=32=pâte,farine | De la tomate=13=sauce,tomate | Du pepperoni=2=chorizo,pepperoni | Du jambon=1=jambon | De la levure=1=levure
Pourquoi préférer un chat à un chien ? | Il est plus calme=22=calme,silencieux,aboie pas,bruit | Il est propre=17=propre,litière,se lave | Il est petit=12=petit,taille,place | Il est mignon=9=mignon,ronronne,doux | À cause des allergies=8=allergie | Il chasse les souris=7=souris | Il est indépendant=4=indépendant,liberté | Pas besoin de le sortir=3=promener,sortir,balade
Un animal à qui l’on apprend des tours ? | Un chien=87=chien | Un singe=8=singe | Un dauphin=2=dauphin,otarie | Un perroquet=2=perroquet | Un tigre=2=lion,tigre
Que fait-on chez le dentiste ? | Ouvrir la bouche=23=bouche,cracher | S’allonger=21=allonger,reposer,détendre | Penser à autre chose=15=penser,lire,prier | Discuter=10=parler,discuter | Pleurer=9=pleurer,souffrir,crier,mal | Regarder son téléphone=6=téléphone | Attendre=4=attendre,ennuyer | Regarder le plafond=3=plafond,lampe,télé
Pourquoi s’arrête-t-on au bord de la route ? | Une panne=28=pneu,crevé,moteur,essence | Le téléphone=15=appel,téléphone,message | Un accident=12=accident | Une envie pressante=10=pipi,toilettes,vomir | La police=6=police,contrôle,gendarme | Une ambulance=3=urgence,ambulance | Un animal=3=vache,animal,sanglier | La fatigue=3=dormir,sommeil,fatigué
Un animal en cage, à part les oiseaux ? | Un hamster=40=hamster,cochon d’inde | Un singe=14=singe | Un lapin=11=lapin | Un serpent=10=lézard,serpent,reptile | Une souris=5=souris,rat | Un lion=4=tigre,lion | Un chien=4=chien
Pourquoi ne plus parler à son meilleur ami ? | Une trahison=43=trahison,mensonge,infidélité,menti | Une dispute=20=insulte,dispute,bagarre | L’hypocrisie=11=hypocrite,hypocrisie | Une histoire de cœur=8=fille,copine,ex,mec | L’argent=4=argent,dette | L’éloignement=4=déménagement,distance | Un rot=1=rot
De quoi n’a-t-on plus peur en grandissant ? | Du noir=26=noir,obscurité,nuit | Des fantômes=14=fantôme | De la mort=12=mort | Des clowns=9=clown | Des monstres=9=monstre,sous le lit,placard | Du croque-mitaine=8=croque mitaine,loup | Des araignées=5=araignée | Des chiens=2=chien,animaux
Pourquoi un livreur ferait-il demi-tour ? | Un chien méchant=61=chien | Un cadavre=6=mort,cadavre | L’herbe trop haute=4=herbe,trou | Un serpent=3=serpent | Personne n’est là=3=fermé,absent,portail | Des gens tout nus=3=nu | Une arme=2=arme,fusil | Une crotte=2=crotte,caca
Qu’est-ce qui fait maigrir ? | Le sport=35=courir,marcher,sport | Le régime=30=manger moins,régime,jeûne | La tristesse=12=dépression,rupture,deuil | La maladie=6=maladie,gastro | Les médicaments=4=pilule,drogue | Le stress=4=stress,travail | L’amour=3=sexe,amour
Pourquoi laisser un gros pourboire ? | Un bon service=36=service | Un serveur attentif=29=attentif,attention | Un serveur gentil=9=gentil,sympa | Il est aimable=8=aimable,sourire,poli | Il est rapide=5=rapide,vite | Il est beau=2=belle,beau,mignon
Que casse-t-on exprès ? | Une assiette=40=verre,vaisselle,assiette | Une enveloppe=8=lettre,papier | Un œuf=6=œuf | Un crayon=6=crayon | Un vase=6=vase,pot | Des spaghettis=5=pâtes,biscuit,spaghetti | Un miroir=4=miroir | Un téléphone=4=téléphone`;
const MAISON = `Un truc qu’on trouve au fond d’un canapé ? | Des pièces=32=pièce,argent,monnaie | Des miettes=26=miette,chips,nourriture | La télécommande=18=télécommande | Un stylo=8=stylo,crayon | Une chaussette=7=chaussette | Un jouet=5=jouet,lego | Un téléphone=4=téléphone
Un mensonge qu’on dit à son patron ? | « Je suis malade »=38=malade,gastro | « J’étais coincé dans les bouchons »=24=bouchon,embouteillage,retard | « C’est presque fini »=14=fini,terminé | « Mon réveil n’a pas sonné »=10=réveil | « Je n’ai pas vu le mail »=8=mail,message | « J’adore ce projet »=4=adore,content
Que dit-on quand on a trop bu ? | « Je t’aime »=30=aime,adore | « Je ne suis pas saoul »=25=saoul,bourré,ça va | « J’arrête de boire »=18=jamais,arrête | « La dernière ! »=12=dernier,verre | « J’appelle mon ex »=9=ex | « On va en boîte ? »=5=boîte,danser
Un aliment qui donne mauvaise haleine ? | L’ail=40=ail | L’oignon=25=oignon | Le fromage=14=fromage,roquefort,maroilles | Le café=10=café | Le poisson=6=poisson,sardine | L’alcool=4=alcool,bière,vin
Que fait-on aux toilettes, à part l’évident ? | Regarder son téléphone=48=téléphone,jouer,facebook | Lire=20=lire,livre,magazine | Se cacher=12=cacher,tranquille,enfants | Pleurer=8=pleurer | Fumer=6=fumer | Chanter=4=chanter
Un cadeau de Noël raté ? | Des chaussettes=28=chaussette,slip | Un pull moche=22=pull | Une bougie=16=bougie,parfum | Un livre de cuisine=11=livre | Un aspirateur=10=aspirateur,fer à repasser,ménage | Un chèque de belle-maman=5=chèque,argent | Une balance=5=balance,régime
Un plat typiquement français ? | La raclette=24=raclette,fondue,tartiflette | Le bœuf bourguignon=22=bourguignon,pot au feu,blanquette | Les escargots=18=escargot | Les grenouilles=12=grenouille | Le cassoulet=10=cassoulet,choucroute | Le steak-frites=8=steak,frites | Le foie gras=6=foie gras,magret
Ce qu’on oublie en partant en vacances ? | Le chargeur=34=chargeur,câble | La brosse à dents=24=brosse,dentifrice | La crème solaire=12=crème | Les papiers=11=passeport,carte d’identité,papier | Des slips=9=slip,culotte,chaussette | De fermer la porte=5=porte,gaz,lumière | Un enfant=4=enfant
Un bruit qui rend fou ? | Quelqu’un qui mâche=26=mâcher,manger,bouche | Un ronflement=22=ronfler,ronflement | Un moustique=18=moustique,mouche | Un réveil=13=réveil,alarme | Un bébé qui pleure=11=bébé,enfant | Une craie sur un tableau=6=craie,tableau,ongle | Une perceuse=4=perceuse,voisin,travaux
Ce que fait un chat à trois heures du matin ? | Courir partout=36=courir,galoper | Miauler=28=miauler,crier | Marcher sur votre tête=14=tête,marcher,lit | Réclamer à manger=11=manger,croquette | Casser quelque chose=6=casser,tomber | Vomir=4=vomir
Un endroit où l’on n’ose pas péter ? | Un ascenseur=36=ascenseur | Au lit, la première nuit=20=lit,rendez-vous,premier | En réunion=16=réunion,bureau,travail | À l’église=11=église,enterrement,messe | Au yoga=8=yoga,gym,sport | En voiture=6=voiture,bus,métro
Une excuse pour partir d’une soirée ? | « Je suis fatigué »=30=fatigué,dormir | « Je travaille demain »=26=travail,bosse,lève tôt | « La baby-sitter attend »=18=enfant,baby sitter,nounou | « J’ai mal au ventre »=10=malade,ventre,tête | « C’est loin »=8=route,loin,bus,train | « Je conduis »=5=conduis,voiture
Ce qu’il y a dans tous les frigos ? | De la moutarde=22=moutarde,cornichon | Du beurre=20=beurre | Du lait=18=lait | Des œufs=14=œuf | Du fromage=12=fromage | Un truc périmé=8=périmé,moisi | Du ketchup=5=ketchup,mayonnaise
Une célébrité que tout le monde sait imiter ? | Jacques Chirac=30=chirac | Johnny Hallyday=24=johnny | Jean-Claude Van Damme=14=van damme | Nicolas Sarkozy=11=sarkozy | Louis de Funès=10=de funes | Céline Dion=7=celine | Dark Vador=3=vador
Que cache-t-on sous le lit ? | De la poussière=26=poussière,mouton | Des chaussures=20=chaussure,chausson | Des valises=17=valise,sac | Un amant=12=amant,maîtresse | Des jouets=9=jouet | Des cadeaux=8=cadeau | Un monstre=6=monstre`;

const lire = (bloc: string, source: Question['source']): Question[] =>
  bloc.split('\n').map((ligne, i) => {
    const [texte, ...reponses] = ligne.split(' | ');
    return {
      id: `${source}-${i}`,
      texte: texte!,
      source,
      reponses: reponses.map((r) => {
        const [t, points, mots] = r.split('=') as [string, string, string];
        return { texte: t, points: Number(points), mots: mots.split(',') };
      }),
    };
  });
export const QUESTIONS: readonly Question[] = [...lire(SONDAGE, 'sondage'), ...lire(MAISON, 'maison')];
