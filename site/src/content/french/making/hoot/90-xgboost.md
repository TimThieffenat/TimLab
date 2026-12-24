---
title: "XGBoost, entraîné sur des parties inachevées"
---

Je l’ai d’abord entraîné comme la forêt, sur des joueurs qui avaient répondu aux 74 questions. En vraie partie, il était perdu, avec 18 % à 47 % des animaux trouvés, car il n’avait jamais vu une partie avec seulement cinq réponses. Je l’ai donc entraîné sur des parties arrêtées à n’importe quel moment.

Le XGBoost de NeuroTrain est simplifié, et il apprenait trop lentement ici : environ 45 % après 30 tours. J’ai gardé les arbres de NeuroTrain et écrit la partie qui manquait, qui mesure aussi à quelle vitesse chaque erreur change. À l’examen final, il trouve 87 % des animaux quand 1 réponse sur 20 est fausse.
