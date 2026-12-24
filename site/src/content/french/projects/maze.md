Au début, Slink ne sait rien : ni où est la sortie, ni même qu’il y a des murs. Il se cogne partout pendant des centaines de pas. Deux cents parties plus tard, il prend le plus court chemin sans une erreur.

## Pas de réseau cette fois

Le tableau a quatre nombres par case, un pour chaque direction. Le labyrinthe de 12 × 12 en demande 576, et c’est là toute sa mémoire. Le Q-learning qui le remplit fait partie de [NeuroTrain](../../engine-room/).

## La lumière part de la sortie

Seule la sortie donne une récompense, donc le premier nombre qui grandit est celui juste avant elle. À la partie suivante, la case d’avant apprend de sa voisine, et ainsi de suite. La bonne nouvelle remonte le labyrinthe, d’environ une case par partie, jusqu’au départ.

Tous les autres pas coûtent un tout petit peu. Cela suffit pour que le serpent se lasse des cases qui ne mènent nulle part, et essaie les autres.

## Vous, dans le noir

L’IA ne voit pas le labyrinthe, donc vous ne le voyez pas non plus, seulement ce qui est près de vous. Vous gardez un gros avantage : vous voyez les murs avant de vous cogner, et vous vous souvenez du chemin parcouru.

## Ce qu’elle ne sait pas faire

Mettez-la dans un autre labyrinthe et elle est de nouveau perdue. Un tableau retient des cases, il ne comprend pas les labyrinthes. C’est le prix d’une méthode aussi simple, et la raison pour laquelle les autres jeux utilisent des réseaux.
