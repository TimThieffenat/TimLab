Personne n’a expliqué les règles à l’IA de Slink. Choisissez jusqu’où elle voit, la taille de son réseau et la durée de son entraînement, puis regardez-la jouer ou prenez sa place.

## Ce qu’elle voit

Dix-huit nombres. Pour chacun de ses trois coups : s’il est mortel, s’il mène à la pomme, s’il laisse une issue, et combien de place il reste derrière. Puis la direction de la pomme, sa propre longueur et sa faim. Tout cela vient seulement de ce qui est à portée de vue : 1, 2, 3, 5 ou 10 cases autour de sa tête, ou tout le plateau. La direction de la pomme est toujours connue.

## Deux cents générations

Le réseau de neurones est petit : une ou deux couches cachées de 8 à 64 neurones, à vous de choisir, construites et entraînées avec [NeuroTrain](../../engine-room/). À chaque génération, 64 copies un peu différentes jouent les mêmes 16 parties, et il se rapproche de celles qui ont le mieux réussi. Remplir le plateau vaut plus que toutes les pommes réunies, donc les copies qui gagnent montrent la voie.

Les parties d’entraînement se jouent sur des plateaux de 8 sur 8 et de 12 sur 12, et le réseau joue sur les autres sans nouvel entraînement. Chacun a été entraîné trois fois, et seul le meilleur est ici. Le score moyen sous les réglages vient de 300 parties sur un plateau de 12 sur 12.

## Ce que change la vision

Quand ils voient tout le plateau, les six réseaux le remplissent dans environ 9 parties sur 10 ou plus, et le meilleur dans environ 97 sur 100. Avec 10 cases, les meilleurs y arrivent dans 3 parties sur 4. Avec 5 cases ou moins, un plateau plein est presque introuvable : ils s’arrêtent entre 35 et 88 pommes sur 141.

## Pourquoi elle perd encore

Un serpent qui voit peu s’enferme dans son propre corps sans le voir venir. Celui qui voit tout, rarement. Quand il perd, c’est en général de faim : il a deux coups par case pour trouver chaque pomme, 288 sur un plateau de 12 sur 12, et il peut finir par tourner en rond avec la dernière pomme juste en dehors de sa boucle.
