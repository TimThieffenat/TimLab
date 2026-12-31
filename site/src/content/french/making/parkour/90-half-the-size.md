---
title: "Deux fois plus petit, aussi bon"
---

Si plus grand n’aide pas, jusqu’où peut-on réduire ? Des réseaux de 32, 24, 16 et 8 neurones ont copié celui de 64, qui finit 69 % des parcours les plus durs, en moyenne sur les cinq choix de points de passage. Ils sont arrivés à 67, 62, 57 et 39 %. Sans aucun neurone entre les entrées et les sorties, c’était 24 %, même après évolution.

Au début, l’évolution n’apportait rien à 32 neurones : toujours 67 % après 200 générations. Ce qui a marché, c’est de copier quatre fois plus longtemps, puis de continuer pendant 400 générations à plus petits pas et sur plus de parcours : 70 %, et 69 % lors d’un deuxième entraînement. Avec la même recette, 24 neurones se sont arrêtés à 67 %. Le cube en a donc maintenant 32.

J’ai aussi essayé de retirer des entrées, un groupe à la fois. Presque toutes comptent : sans les bords, un réseau de 32 tombe de 67 à 44 %. Seules huit pouvaient partir sans rien changer, sur les blocs à porter et une cible qui bouge : sur ces parcours, elles valaient toujours zéro.
