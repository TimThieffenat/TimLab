Personne n’a expliqué les règles à l’IA de Slink. Choisissez jusqu’où elle voit et la durée de son entraînement, puis regardez-la jouer ou prenez sa place.

## Ce qu’elle voit

Dix-huit nombres. Pour chacun de ses trois coups : s’il est mortel, s’il mène à la pomme, s’il laisse une issue, et combien de place il reste derrière. Puis la direction de la pomme, sa propre longueur et sa faim. Tout cela vient seulement de ce qui est à portée de vue : 1, 2, 3, 5 ou 10 cases autour de sa tête, ou tout le plateau. La direction de la pomme est toujours connue.

## Deux cents générations

Il y a six réseaux de neurones, un par distance de vue, construits et entraînés avec [NeuroTrain](../../engine-room/). Celui qui voit tout le plateau peut difficilement être plus simple : 19 nombres. Dix-huit disent combien chaque chose qu’il voit compte pour ou contre un virage à droite, et le dernier à quel point il aime tourner. Pour tourner à gauche, il prend les mêmes nombres, comme dans un miroir, et aller tout droit vaut toujours 0. Le coup qui a la meilleure note gagne. Quand il voit moins loin, cela ne suffit pas : les cinq autres réseaux ont une couche cachée de 32 neurones.

À chaque génération, 64 copies un peu différentes d’un réseau jouent les mêmes 16 parties, et il se rapproche de celles qui ont le mieux réussi. Remplir le plateau vaut plus que toutes les pommes réunies, donc les copies qui gagnent montrent la voie.

Les parties d’entraînement se jouent sur des plateaux de 8 sur 8 et de 12 sur 12, et le réseau joue sur les autres sans nouvel entraînement. Chacun a été entraîné au moins trois fois, et seul le meilleur est ici. Le score moyen sous les réglages vient de 300 parties sur un plateau de 12 sur 12.

## Ce que change la vision

Quand il voit tout le plateau, le serpent le remplit dans environ 96 parties sur 100. Avec 10 cases, il y arrive dans 3 parties sur 4. Avec 5 cases ou moins, un plateau plein est presque introuvable : il s’arrête entre 74 et 88 pommes sur 141, en moyenne.

## Pourquoi elle perd encore

Un serpent qui voit peu s’enferme dans son propre corps sans le voir venir. Celui qui voit tout, rarement. Quand il perd, c’est en général de faim : il a deux coups par case pour trouver chaque pomme, 288 sur un plateau de 12 sur 12, et il peut finir par tourner en rond avec la dernière pomme juste en dehors de sa boucle.
