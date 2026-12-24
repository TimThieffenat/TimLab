---
title: "D’une image à une mémoire"
---

Le premier réseau était convolutif, avec 5 244 nombres : il regardait la dernière seconde de son comme une image, en entier, 33 fois par seconde. Mais un mot se déroule dans le temps. Je l’ai donc remplacé par un GRU, qui entend chaque instant une seule fois et garde l’essentiel dans une mémoire de 64 nombres.

Je l’ai entraîné trois fois sur 600 000 sons, 27 minutes à chaque fois, et j’ai gardé le meilleur. Au même long examen, l’ancien réseau suivait 93 ordres sur 100, en manquait 5 et en confondait 2. Le nouveau en suit 91, en manque 7 et en confond 1. En échange, il est bien plus difficile à tromper : 1 autre mot sur 15 fait bouger la fusée, au lieu de 1 sur 7. Il était aussi plus prudent, donc il lui suffit maintenant d’être sûr à 60 % au lieu de 80 %.
