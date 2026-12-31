Choisissez un parcours et regardez. La colonne de lumière est le prochain point de passage, et le réseau n’a qu’un but : le toucher le plus tôt possible, puis passer au suivant. Rien ne lui dit quand sauter ni quand ralentir. Avec moins de points de passage que de plateformes, rien ne lui dit non plus par où aller : il doit trouver lui-même les plateformes entre les deux. Avec l’arrivée seule, il doit trouver tout le parcours.

## Un sol comme de la glace

Bolt glisse sans frottement : s’il ne fait rien, il garde sa vitesse pour toujours. Pour freiner ou tourner, il doit pousser dans l’autre sens, et il lui faut 1,5 mètre pour s’arrêter à pleine vitesse. En l’air, sa poussée est trois fois plus faible. Un bon saut se décide donc bien avant le bord.

## Il suit une cible

Le réseau voit tout depuis le cube, dans la direction du point de passage : à quelle distance il est, à quelle hauteur, où commence la plateforme suivante, et à quelle distance sont les bords sur huit côtés. Il sait aussi par où continue le parcours ensuite, ce qui lui permet de couper ses virages.

Le dernier réseau voit aussi où il pourrait atterrir, dans 16 directions autour de lui : le bouton Capteurs les montre en lasers. Il se souvient des plateformes où il est déjà passé, qui n’apparaissent donc plus. Sans tout cela, il est perdu dès que le point de passage est à deux plateformes : le réseau de la génération 640 finit 86 % des parcours avec un point de passage sur chaque plateforme, et deux sur mille avec un point de passage une plateforme sur deux.

Le point de passage pourrait être n’importe quoi, même quelque chose qui bouge. C’est l’idée : ce cube joue à d’autres jeux avec ce qu’il a appris ici, [Mover](../mover/) et [Cat and Mouse](../chase/), avec quelques entrées de plus pour les blocs qu’il porte.

## Des trous dès le début

Le réseau a été entraîné avec ma propre bibliothèque, [NeuroTrain](../../engine-room/), par une stratégie d’évolution. Les parcours sont tirés au hasard, il ne peut donc pas en apprendre un par cœur. Chaque fois qu’il atteint la plupart des plateformes, les trous deviennent plus larges, les plateformes plus petites et les virages plus serrés.

Le nombre sous chaque génération est la part de 1 000 nouveaux parcours qu’il finit avec les points de passage choisis, tous au niveau le plus dur : 10 à 20 plateformes, et des trous jusqu’à 2,4 mètres.

Ce réseau a 32 neurones : 16, et leur image dans un miroir, pour que ce qu’il apprend à gauche serve aussi à droite. J’en ai essayé jusqu’à quatre fois plus, et il ne sautait pas mieux. Avec moins, il tombe plus souvent.
