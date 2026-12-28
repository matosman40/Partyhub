/** Images qui ont toutes un bruit reconnaissable, faisable à la bouche. */
export interface Bruit {
  id: string;
  e: string;
  nom: string;
}
const L = `🐔 Une poule
🐷 Un cochon
🐮 Une vache
🐑 Un mouton
🐴 Un cheval
🐸 Une grenouille
🐺 Un loup
🦆 Un canard
🐝 Une abeille
🦟 Un moustique
🐍 Un serpent
🦁 Un lion
🐒 Un singe
🐘 Un éléphant
🐈 Un chat en colère
🐕 Un chien qui aboie
🦉 Une chouette
🐓 Un coq
🐐 Une chèvre
🦃 Un dindon
🐬 Un dauphin
👶 Un bébé qui pleure
👻 Un fantôme
🧟 Un zombie
🤖 Un robot
👽 Un extraterrestre
🎅 Le Père Noël
🧙 Une sorcière
🤧 Un éternuement
😴 Un ronfleur
🤮 Quelqu’un qui vomit
💨 Un pet
🤣 Un fou rire
😱 Un cri de peur
💋 Un bisou
🚽 Une chasse d’eau
🚓 Une sirène de police
🚂 Un train à vapeur
🏎️ Une voiture de course
🏍️ Une moto
🚁 Un hélicoptère
✈️ Un avion qui décolle
🚜 Un tracteur
⛵ Une corne de brume
🚲 Une sonnette de vélo
⏰ Un réveil
📱 Un téléphone qui vibre
🔔 Une cloche
🎺 Une trompette
🥁 Une batterie
🎸 Une guitare électrique
🎻 Un violon mal joué
🪚 Une tronçonneuse
🔨 Un marteau
🪛 Une perceuse
💣 Une explosion
🎆 Un feu d’artifice
🍾 Un bouchon de champagne
🍿 Du pop-corn
🥤 Une paille au fond du verre
☕ Une machine à café
🍳 Un œuf qui frit
🌧️ La pluie
⛈️ L’orage
🌬️ Le vent
🌊 Les vagues
🔥 Un feu de cheminée
🚪 Une porte qui grince
🎈 Un ballon qui se dégonfle
🔫 Un pistolet laser
🏓 Un match de ping-pong
🎾 Une joueuse de tennis
🏇 Une course de chevaux
⚔️ Un combat de sabres
🧹 Un aspirateur
💇 Un sèche-cheveux
🦷 La roulette du dentiste
📠 Un vieux modem
🎰 Une machine à sous
🧻 Quelqu’un de constipé
🧘 Quelqu’un qui médite
🥊 Un coup de poing
🦖 Un dinosaure
🐋 Une baleine`;
export const BRUITS: readonly Bruit[] = L.split('\n').map((ligne, i) => {
  const espace = ligne.indexOf(' ');
  return { id: `b${i}`, e: ligne.slice(0, espace), nom: ligne.slice(espace + 1) };
});
