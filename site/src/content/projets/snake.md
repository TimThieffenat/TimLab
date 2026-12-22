---
titre: Snake appris tout seul
resume: Une IA découvre Snake en partant de zéro. Plusieurs moments de son entraînement jouent côte à côte.
genre: IA
ordre: 1
demo: snake
---

Personne n'a expliqué les règles à cette IA. Elle gagne un point quand elle mange une pomme, elle en perd un quand elle meurt, et elle essaie.

## Ce qu'elle voit

Onze informations, pas une de plus : s'il y a un danger devant, à droite ou à gauche, dans quelle direction elle avance, et de quel côté se trouve la pomme. À partir de là, elle choisit d'aller tout droit, de tourner à droite ou de tourner à gauche.

## Comment elle apprend

Pendant l'entraînement, elle joue d'abord au hasard, puis fait de plus en plus confiance à ce qu'elle a retenu. La méthode s'appelle le Q-learning profond (DQN). Le réseau de neurones est petit : une seule couche cachée de 64 neurones, construite avec [NeuroTrain](../neurotrain/).

Entre la 70e et la 75e partie, elle passe de moins de 2 pommes à 13 en moyenne.

## Pourquoi elle finit par perdre

Elle ne voit que les cases qui touchent sa tête. Quand elle devient longue, elle s'enferme dans son propre corps sans le voir venir. Après 100 parties, s'entraîner plus longtemps n'y change presque rien : il faudrait lui montrer toute la grille.
