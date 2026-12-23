Le sol n’a aucune friction, donc le cube ne s’arrête jamais tout seul : pour freiner ou tourner, il doit pousser dans l’autre sens. Il sait aussi sauter, toujours à la même hauteur, et tenir un bloc au-dessus de sa tête. Avec seulement cela, il doit livrer le bloc vert dans six types de pièces fermées, tirées au hasard à chaque fois.

## Glisser les bras chargés

Vingt fois par seconde, 42 nombres disent au réseau à quelle vitesse il glisse, où est sa cible, à quelle distance sont les murs et les bords autour de lui, et où se trouve le bloc le plus proche. Il répond par quatre nombres : combien pousser vers la cible, combien pousser sur le côté, s’il faut sauter, et s’il faut tenir le bloc.

Un bloc au-dessus de la tête rend tout plus lourd. Le saut reste le même, mais le cube ne pousse plus qu’à 60 % de sa force : il lui faut plus d’élan avant un trou et plus de place pour s’arrêter.

## Une marche pour monter

Un saut monte à 90 centimètres. Le rebord et l’étagère sont à 1,60 mètre : le cube doit d’abord amener le bloc gris contre eux pour s’en faire une marche, puis revenir chercher le vert.

Je lui donne l’ordre des tâches : prendre ce bloc, le poser là, monter ici. Le réseau trouve tout le reste seul, de la première poussée au moment où il lâche. Il ne résout pas le casse-tête, il apprend à exécuter le plan.

## D’abord les parcours, puis les pièces

Ce réseau n’est pas parti de zéro. Il avait déjà appris à glisser et à sauter de plateforme en plateforme au-dessus du vide, mais il n’avait jamais rien porté. La stratégie d’évolution de [NeuroTrain](../neurotrain/) a pris la suite, avec 128 copies un peu différentes par génération.

Il s’est d’abord entraîné dans six pièces dont seule la taille changeait, et il ratait beaucoup des autres. Les dernières générations jouent donc une nouvelle pièce à chaque essai : autres plateformes, autres trous, autres places de départ. La moitié des essais commencent au milieu du travail. Il s’exerce à la fin aussi souvent qu’au début.
