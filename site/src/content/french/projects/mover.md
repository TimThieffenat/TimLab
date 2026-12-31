Le sol n’a aucune friction, donc Bolt ne s’arrête jamais tout seul : pour freiner ou tourner, il doit pousser dans l’autre sens. Il sait aussi sauter, toujours à la même hauteur, et tenir un bloc, qu’il déplace autour de lui comme il veut. Avec seulement cela, il doit poser le bloc vert sur un bouton, dans sept types de pièces fermées, tirées au hasard à chaque fois. Personne ne lui dit comment faire.

## Un réseau, trente-deux neurones

Vingt fois par seconde, 89 nombres lui disent à quelle vitesse il glisse, où est sa cible, à quelle distance sont les murs et les bords, où se trouvent les blocs et le bouton, et où un saut pourrait le mener dans 16 directions. Il répond par sept nombres : combien pousser, s’il faut sauter, s’il faut tenir le bloc, et où mettre les mains. Entre les deux, une seule couche de 32 neurones.

Sa cible est simple : le bloc vert, puis le bouton une fois qu’il tient ce bloc. Rien d’autre n’est écrit. On lui dit la hauteur du plus grand saut à faire sur son chemin, et de combien elle baisserait avec le bloc gris posé juste ici. À lui de trouver quoi en faire.

## Une marche pour monter

Un saut monte à 90 centimètres. Le rebord et l’étagère sont à 1,60 mètre, et la tour à 2,40 mètres. Le cube doit donc se servir du bloc gris comme d’une marche et, dans la tour, monter dessus, prendre le bloc vert là-haut et le porter sur une plateforme encore plus haute. Pour cela, il doit d’abord tourner le dos à sa cible et aller chercher un autre bloc.

## Trois professeurs

Il ne part pas de zéro. Le premier professeur, c’est [Parkour](../parkour/) : le réseau vient de là, et sait déjà glisser, freiner et sauter d’une plateforme à l’autre.

Le deuxième, c’est mon ancienne IA. Elle réussissait les mêmes pièces avec deux réseaux, l’un qui choisissait quoi faire et l’autre qui le faisait. Pendant quelques minutes, le nouveau réseau joue, et copie ce que l’ancienne ferait à sa place. Ensuite, il réussit trois pièces sur quatre, mais seulement un rebord sur cinq.

Le troisième, c’est personne. Par évolution, avec [NeuroTrain](../../engine-room/), 128 copies du réseau, toutes un peu différentes, jouent les mêmes pièces, et il se rapproche un peu de celles qui ont le mieux réussi. La seule récompense est le bouton, et elle diminue avec le temps. C’est là qu’il apprend vraiment à se servir du bloc gris. Chaque pièce est nouvelle : impossible d’apprendre un chemin par cœur. Et pendant tout ce temps, il continue les parcours de Parkour, pour ne pas oublier ses sauts.
