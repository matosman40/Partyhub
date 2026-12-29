/**
 * Questions improbables, avec leur vraie réponse et trois fausses. Les fausses servent à « Souffler », et complètent la
 * liste quand il y a peu de joueurs. Chaque vraie réponse est un fait connu, ou une légende annoncée comme telle.
 */
export interface QuestionBluff {
  question: string;
  vraie: string;
  fausses: readonly string[];
}

export const QUESTIONS: readonly QuestionBluff[] = [
  {
    question: 'Quel animal fait des crottes en forme de cube ?',
    vraie: 'Le wombat',
    fausses: ['Le tapir', 'Le castor', 'L’alpaga'],
  },
  {
    question: 'Contre quel ennemi l’armée australienne a-t-elle perdu une guerre, en 1932 ?',
    vraie: 'Des émeus',
    fausses: ['Des lapins', 'Des kangourous', 'Des dromadaires'],
  },
  {
    question: 'Quel est l’animal officiel de l’Écosse ?',
    vraie: 'La licorne',
    fausses: ['Le mouton', 'Le monstre du loch Ness', 'Le blaireau'],
  },
  {
    question: 'Qu’est-ce qui a déferlé dans un quartier de Londres, en 1814 ?',
    vraie: 'Une vague de bière',
    fausses: ['Un troupeau d’oies', 'Une coulée de suif', 'Des barils de harengs'],
  },
  {
    question: 'Qu’est-ce qui a noyé une partie de Boston, en 1919 ?',
    vraie: 'Un raz-de-marée de mélasse',
    fausses: ['Du whisky de contrebande', 'De la peinture blanche', 'Une fuite de vinaigre'],
  },
  {
    question: 'En 1518, à Strasbourg, des centaines d’habitants n’arrivaient plus à s’arrêter de…',
    vraie: 'Danser',
    fausses: ['Rire', 'Prier', 'Éternuer'],
  },
  {
    question: 'Avec quoi les Romains lavaient-ils leur linge ?',
    vraie: 'De l’urine',
    fausses: ['Du vin tourné', 'De la cendre de poisson', 'Du lait de chèvre'],
  },
  {
    question: 'Que fait la loutre de mer pour ne pas dériver en dormant ?',
    vraie: 'Elle tient la patte d’une autre loutre',
    fausses: ['Elle mord un rocher', 'Elle dort sur une tortue', 'Elle gonfle ses joues'],
  },
  {
    question: 'De quoi a peur une personne hippopotomonstrosesquippédaliophobe ?',
    vraie: 'Des mots trop longs',
    fausses: ['Des hippopotames', 'Des escaliers', 'Des zoos la nuit'],
  },
  {
    question: 'En Suisse, quel animal est-il interdit de garder tout seul ?',
    vraie: 'Un cochon d’Inde',
    fausses: ['Un poisson rouge', 'Un âne', 'Une poule'],
  },
  {
    question: 'Qui a été maire d’honneur de Talkeetna, en Alaska, pendant près de vingt ans ?',
    vraie: 'Un chat',
    fausses: ['Un élan empaillé', 'Un sosie d’Elvis', 'Un chien de traîneau'],
  },
  {
    question: 'En Finlande, quel objet lance-t-on lors d’un championnat du monde ?',
    vraie: 'Un téléphone portable',
    fausses: ['Un poêle à bois', 'Une botte de facteur', 'Un renne en bois'],
  },
  {
    question: 'Que gagne le champion du monde de porter d’épouse, en Finlande ?',
    vraie: 'Le poids de sa femme en bière',
    fausses: ['Un divorce gratuit', 'Un sauna de jardin', 'Une saucisse par kilomètre'],
  },
  {
    question: 'Près de Gloucester, que poursuit-on en dévalant une colline ?',
    vraie: 'Une meule de fromage',
    fausses: ['Un cochon huilé', 'Un tonneau de cidre', 'Le maire'],
  },
  {
    question: 'Qu’est-ce que l’astronome Tycho Brahe a perdu dans un duel ?',
    vraie: 'Son nez',
    fausses: ['Son télescope', 'Sa perruque', 'Un orteil'],
  },
  {
    question: 'Qu’a-t-on volé à Albert Einstein juste après sa mort ?',
    vraie: 'Son cerveau',
    fausses: ['Ses chaussettes', 'Sa moustache', 'Sa dernière lettre'],
  },
  {
    question: 'Quel objet figure sur le drapeau du Mozambique ?',
    vraie: 'Une kalachnikov',
    fausses: ['Une machette et un poulet', 'Un tambour', 'Une pirogue'],
  },
  {
    question: 'Avec quoi effaçait-on le crayon avant la gomme ?',
    vraie: 'De la mie de pain',
    fausses: ['De la peau de lapin', 'Du savon noir', 'Une patate crue'],
  },
  {
    question: 'De quoi a peur un arachibutyrophobe ?',
    vraie: 'Du beurre de cacahuète collé au palais',
    fausses: ['Des araignées dans le beurre', 'Des toiles cirées', 'De glisser au petit déjeuner'],
  },
  {
    question: 'Par où certaines tortues d’eau respirent-elles en hiver ?',
    vraie: 'Par le derrière',
    fausses: ['Par les yeux', 'Par la carapace', 'Par les griffes'],
  },
  {
    question: 'Que fait un concombre de mer quand on l’attaque ?',
    vraie: 'Il crache ses propres intestins',
    fausses: ['Il fait le mort', 'Il change de sexe', 'Il siffle'],
  },
  {
    question: 'De quelle couleur est la sueur de l’hippopotame ?',
    vraie: 'Rouge',
    fausses: ['Bleue', 'Verte', 'Jaune fluo'],
  },
  {
    question: 'En 1995, un braqueur américain se croyait invisible des caméras. Qu’avait-il sur le visage ?',
    vraie: 'Du jus de citron',
    fausses: ['Du papier aluminium', 'De la crème solaire', 'Un masque de lui-même'],
  },
  {
    question: 'Combien de temps met un éléphant à vider sa vessie ?',
    vraie: 'Une vingtaine de secondes',
    fausses: ['Près de sept minutes', 'Trois minutes, en deux fois', 'Toute une matinée'],
  },
  {
    question: 'En Angleterre, quel était le métier du « knocker-up » ?',
    vraie: 'Réveiller les gens en tapant à leur fenêtre',
    fausses: ['Tester la solidité des portes', 'Assommer les ivrognes', 'Annoncer les naissances'],
  },
  {
    question: 'Qu’a mangé le Français Michel Lotito, morceau par morceau, en deux ans ?',
    vraie: 'Un avion',
    fausses: ['Un piano à queue', 'Une cabane', 'Un corbillard'],
  },
  {
    question: 'Qu’est-il arrivé sept fois au garde forestier Roy Sullivan ?',
    vraie: 'Être frappé par la foudre',
    fausses: ['Être mordu par un ours', 'Gagner à la loterie', 'Épouser la même femme'],
  },
  {
    question: 'Que fait la grenouille des bois en hiver ?',
    vraie: 'Elle gèle, et son cœur s’arrête',
    fausses: ['Elle mange ses pattes', 'Elle dort dans un nid d’oiseau', 'Elle hiberne debout'],
  },
  {
    question: 'Selon la légende, quel animal Caligula voulait-il nommer consul ?',
    vraie: 'Son cheval',
    fausses: ['Son perroquet', 'Une murène', 'Un âne savant'],
  },
  {
    question: 'Dans l’Égypte antique, quel ingrédient trouvait-on dans un contraceptif ?',
    vraie: 'De la crotte de crocodile',
    fausses: ['Du sable du Nil', 'De la bave de chameau', 'De l’œil de chat'],
  },
  {
    question: 'Après 1815, d’où venaient souvent les dents des dentiers ?',
    vraie: 'Des soldats morts à Waterloo',
    fausses: ['Des vaches normandes', 'Des condamnés à mort', 'Des touches de piano'],
  },
  {
    question: 'Selon la légende, qui a été pendu à Hartlepool, pris pour un espion français ?',
    vraie: 'Un singe',
    fausses: ['Un perroquet bavard', 'Un boulanger belge', 'Un épouvantail'],
  },
  {
    question: 'Quel accusé a été jugé, puis pendu à Falaise, en 1386 ?',
    vraie: 'Une truie',
    fausses: ['Un pommier', 'Une statue', 'Un fantôme'],
  },
  {
    question: 'En quelle année doit finir le concert d’orgue commencé à Halberstadt en 2001 ?',
    vraie: '2640',
    fausses: ['2101', '2050', '3001'],
  },
  {
    question: 'À Lopburi, en Thaïlande, pour qui dresse-t-on chaque année un grand buffet ?',
    vraie: 'Des singes',
    fausses: ['Des fantômes', 'Des chiens errants', 'Des belles-mères'],
  },
  {
    question: 'Que se lancent les habitants d’Ivrée, en Italie, pendant le carnaval ?',
    vraie: 'Des oranges',
    fausses: ['Des œufs durs', 'Des sardines', 'Des lasagnes froides'],
  },
  {
    question: 'Que lance le maire de Dunkerque depuis son balcon, au carnaval ?',
    vraie: 'Des harengs',
    fausses: ['Des frites', 'Des bérets', 'Ses vieux dossiers'],
  },
  {
    question: 'Que fabriquait Nintendo à ses débuts, en 1889 ?',
    vraie: 'Des cartes à jouer',
    fausses: ['Des éventails', 'Des perruques', 'Des clous'],
  },
  {
    question: 'À quoi devait servir le papier bulle, à l’origine ?',
    vraie: 'De papier peint',
    fausses: ['De matelas pour l’armée', 'De bonnet de bain', 'De serviette de table'],
  },
  {
    question: 'À quoi servait la pâte Play-Doh avant d’être un jouet ?',
    vraie: 'À nettoyer le papier peint',
    fausses: ['À boucher les dents', 'À réparer les sous-marins', 'À attraper les souris'],
  },
  {
    question: 'Quelle maladie le Viagra devait-il soigner, au départ ?',
    vraie: 'L’angine de poitrine',
    fausses: ['Le rhume des foins', 'Le mal de mer', 'La calvitie'],
  },
  {
    question: 'À qui l’escroc Victor Lustig a-t-il vendu la tour Eiffel, en 1925 ?',
    vraie: 'À un ferrailleur',
    fausses: ['Au roi des Belges', 'À un cirque américain', 'À un fabricant de parapluies'],
  },
  {
    question: 'Avec quoi les papillons goûtent-ils leur nourriture ?',
    vraie: 'Avec leurs pattes',
    fausses: ['Avec leurs ailes', 'Avec leurs yeux', 'Avec leur ventre'],
  },
  {
    question: 'Pourquoi la ville de Colma, en Californie, est-elle célèbre ?',
    vraie: 'Elle compte bien plus de morts que de vivants',
    fausses: ['On y marche à reculons le lundi', 'Il est interdit d’y siffler', 'Toutes les maisons y sont roses'],
  },
  {
    question: 'À Churchill, au Canada, pourquoi laisse-t-on souvent sa voiture ouverte ?',
    vraie: 'Pour s’y cacher d’un ours polaire',
    fausses: ['Parce que les serrures gèlent', 'Pour y faire dormir les touristes', 'À cause d’un vieux pari'],
  },
  {
    question: 'Quel est le premier article passé au lecteur de code-barres, en 1974 ?',
    vraie: 'Un paquet de chewing-gums',
    fausses: ['Une boîte de sardines', 'Un slip en promotion', 'Une pastèque'],
  },
  {
    question: 'Quel est le premier objet vendu sur eBay ?',
    vraie: 'Un pointeur laser cassé',
    fausses: ['Une dent en or', 'Un grille-pain hanté', 'Une chaussure gauche'],
  },
  {
    question: 'Qu’ont dû remplir les astronautes d’Apollo 11 en rentrant de la Lune ?',
    vraie: 'Une déclaration de douane',
    fausses: ['Un constat amiable', 'Une demande de congés', 'Un test de grossesse'],
  },
  {
    question: 'Qu’est-ce que Buzz Aldrin a été le premier à faire sur la Lune ?',
    vraie: 'Uriner',
    fausses: ['Éternuer', 'Tomber', 'Jurer'],
  },
  {
    question: 'Où Abraham Lincoln rangeait-il ses papiers importants ?',
    vraie: 'Dans son chapeau',
    fausses: ['Dans sa botte', 'Sous sa barbe', 'Dans une cage à oiseaux'],
  },
  {
    question: 'De 1912 à 1948, dans quelle discipline inattendue y avait-il des médailles olympiques ?',
    vraie: 'La poésie',
    fausses: ['La sieste', 'Le jardinage', 'Le repassage'],
  },
  {
    question: 'Au marathon olympique de 1904, comment un coureur a-t-il fait une partie du trajet ?',
    vraie: 'En voiture',
    fausses: ['À dos de mule', 'Dans une brouette', 'En tramway, sans ticket'],
  },
  {
    question: 'Au marathon de 1904, avec quoi a-t-on dopé le vainqueur ?',
    vraie: 'De la strychnine et du cognac',
    fausses: ['Du sang de taureau', 'Du café et de la moutarde', 'Du sirop pour chevaux'],
  },
  {
    question: 'D’où vient le castoréum, utilisé en parfumerie ?',
    vraie: 'De glandes près de l’anus du castor',
    fausses: ['D’une mousse de Sibérie', 'De la sueur de moine', 'D’un champignon des caves'],
  },
];
