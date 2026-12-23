---
title: "L’entraînement, appliqué à votre dessin"
---

Pour se corriger, le réseau repart en arrière à travers ses couches et calcule combien chaque valeur a compté : c’est le gradient. La page fait de même avec votre dessin, pour montrer quelles cases ont parlé pour la réponse. Un test déplace les pixels un par un et vérifie que le score change d’autant que le dit le gradient.
