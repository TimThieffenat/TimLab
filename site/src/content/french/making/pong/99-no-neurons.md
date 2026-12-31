---
title: "Rien au milieu"
---

Jusqu’où ce réseau peut-il rétrécir ? Avec le deep Q-learning, pas beaucoup : à 8 ou 6 neurones cachés, le résultat dépend de la chance, et sans aucun il ne gagne jamais. J’ai donc changé sa façon d’apprendre. L’évolution n’a pas besoin de prédire la fin d’un point, elle a seulement besoin de savoir quelle copie a le mieux joué.

Cela marche sans aucun neurone caché : six entrées, trois coups, 21 nombres au lieu de 123. Tous les essais ne réussissent pas. Sur huit, deux perdent encore contre une raquette qui suit simplement la balle, et le meilleur est ici. Il gagne 95 % de ses parties contre la dernière IA à 12 neurones. Le bon tour de l’ancienne, à 150 parties, ne marche plus : elle perd à chaque fois.
