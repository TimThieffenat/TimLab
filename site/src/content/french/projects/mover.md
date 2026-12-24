Le sol n’a aucune friction, donc Bolt ne s’arrête jamais tout seul : pour freiner ou tourner, il doit pousser dans l’autre sens. Il sait aussi sauter, toujours à la même hauteur, et tenir un bloc, qu’il déplace autour de lui comme il veut. Avec seulement cela, il doit poser le bloc vert sur un bouton, dans sept types de pièces fermées, tirées au hasard à chaque fois. Personne ne lui dit comment faire.

## Glisser les bras chargés

Deux réseaux se partagent le travail. Cette partie parle de celui qui bouge. Vingt fois par seconde, 78 nombres lui disent à quelle vitesse il glisse, où est sa cible, à quelle distance sont les murs et les bords, où se trouve le bloc le plus proche, et où un saut pourrait le mener dans 16 directions. Il répond par sept nombres : combien pousser, s’il faut sauter, s’il faut tenir le bloc, et où mettre les mains.

Il ne part pas de zéro. Il vient de [Parkour](../parkour/), où il traversait des parcours entiers avec l’arrivée comme seule cible. Dans les pièces, il a d’abord appris par imitation : il ne voit que la fin de la tâche, et copie ce que fait un réseau plus ancien quand on lui montre la plateforme suivante. Puis il a continué seul, par évolution. Pendant tout ce temps, il a continué les parcours, pour ne pas oublier ses sauts.

## Une marche pour monter

Un saut monte à 90 centimètres. Le rebord et l’étagère sont à 1,60 mètre, et la tour à 2,40 mètres. Le cube doit donc se servir du bloc gris comme d’une marche et, dans la tour, monter dessus, prendre le bloc vert là-haut et le porter sur une plateforme encore plus haute.

La première version recevait l’ordre des tâches, et vous pouvez encore la regarder jouer plus haut. Celle-ci choisit. Un autre réseau, la tête, regarde tout ce que le cube pourrait faire maintenant : prendre ce bloc, monter ici, aller là, ou poser ce qu’il tient à l’un des 400 endroits possibles. Il donne une note à chaque choix, et la meilleure l’emporte. Pour chaque endroit, on lui dit la distance, si un mur barre le chemin, et la hauteur du plus grand saut à faire de là jusqu’au bouton, ou de là jusqu’au bloc vert. À lui d’apprendre quoi en faire.

## Des pièces faciles aux plus dures

La tête apprend par essais et erreurs, avec le Q-learning profond de [NeuroTrain](../../engine-room/). La seule récompense arrive quand le bouton est enfoncé, et elle diminue avec le temps. Au début, elle essaie n’importe quoi. Puis les bonnes notes remontent, de la dernière chose faite à celle d’avant, et ainsi de suite jusqu’au départ.

Elle commence par des pièces où il n’y a qu’un mur. Quand elle en réussit 7 sur 10, un nouveau type s’ajoute : une marche, un trou, un escalier, et enfin les trois types à deux blocs. Chaque pièce est nouvelle : impossible d’apprendre un chemin par cœur. La moitié des essais commencent au milieu du travail, car enfoncer le bouton par chance depuis le départ est rare.
