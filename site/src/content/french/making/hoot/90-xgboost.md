---
title: "XGBoost, entraîné sur des parties inachevées"
---

Je l’ai d’abord entraîné comme la forêt, sur des joueurs qui avaient répondu aux 74 questions. En vraie partie, il était perdu, avec 18 % à 47 % des animaux trouvés, car il n’avait jamais vu une partie avec seulement cinq réponses. Je l’ai donc entraîné sur des parties arrêtées à n’importe quel moment.

Le XGBoost de NeuroTrain était simplifié, et il apprenait trop lentement ici : environ 45 % après 30 tours. Je l’ai donc complété : il mesure maintenant aussi à quelle vitesse chaque erreur change, comme l’original. À l’examen final, il trouve 87 % des animaux quand 1 réponse sur 20 est fausse.
