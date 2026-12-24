Hoot connaît 132 animaux. Il pose 25 questions au plus, et chaque arbre de l’image est un de ceux dont il se sert vraiment.

## Une question après l’autre

Un arbre de décision fonctionne comme le jeu des vingt questions. À son pied, il demande une seule chose, par exemple si l’animal a des poils. Oui mène à une branche, non à l’autre, et chaque branche demande autre chose, jusqu’à une feuille où il ne reste que quelques animaux.

Personne n’a choisi l’ordre des questions. À l’entraînement, l’arbre les essaie toutes à chaque embranchement et garde celle qui sépare le mieux les animaux.

## Pourquoi seize arbres

Un arbre seul est fragile. Une seule réponse fausse près du pied, et il monte du mauvais côté pour de bon. Quand 1 réponse sur 20 est fausse, un seul arbre trouve 53 % des animaux.

J’en entraîne donc seize. Chacun apprend de son propre tirage de joueurs et n’a droit qu’à 50 des 74 questions : ils ne font donc pas tous la même erreur. Ensuite, ils votent. Avec les mêmes réponses fausses, 4 arbres trouvent 72 % des animaux, et 16 en trouvent 81 %. C’est ce qu’on appelle une forêt aléatoire.

## Une question laissée ouverte

Chaque arbre voudrait poser ses propres questions, et à seize il en faudrait une cinquantaine. Alors personne n’attend. Là où une question n’a pas encore été posée, vous montez des deux côtés à la fois, avec plus de poids du côté que plus de joueurs ont pris à l’entraînement.

Hoot pose ensuite la question qui avancerait le plus toute la forêt. Il propose sa réponse dès qu’un animal a la moitié des votes. Il saute aussi une question que vos réponses ont déjà réglée : un animal plus gros qu’un chat ne tient pas dans une main.

## XGBoost

Vous pouvez aussi jouer contre lui. Ici, les arbres n’apprennent pas chacun de leur côté avant de voter. Ils poussent tour après tour, et chaque nouvel arbre corrige ce que les précédents font encore mal. Chaque animal a 30 petits arbres, qui lui donnent des points ou lui en retirent.

Celui-ci a appris sur des parties inachevées, avec seulement quelques réponses, car c’est ce qu’il voit pendant le jeu. C’est le meilleur joueur : avec 1 réponse fausse sur 20, il trouve 87 % des animaux, contre 81 % pour les seize arbres, et il pose 17 questions en moyenne au lieu de 23.
