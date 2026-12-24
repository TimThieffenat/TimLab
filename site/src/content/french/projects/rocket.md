Hoot est aux commandes, et trois mots pilotent cette fusée. « Go » allume les moteurs, « left » (gauche) et « right » (droite) la font changer de couloir, entre les parachutes, les avions et les satellites. Un petit réseau de neurones guette ces mots, dans votre navigateur.

## Un instant à la fois

Le réseau ne reçoit jamais un mot entier. Toutes les 30 millisecondes, la page mesure la force de 32 hauteurs de son, par rapport au volume habituel, et lui donne ces 32 nombres. Il ne les réentend jamais. Tout ce qu’il garde du passé tient dans une mémoire de 64 nombres entre -1 et 1.

Deux portes veillent sur cette mémoire. L’une choisit quelle part en utiliser pour imaginer la suite, l’autre quelle part en remplacer. Quand le t de « left » claque, tout à la fin, le réseau peut donc encore se rappeler le début du mot. Un tel réseau s’appelle un GRU, pour « gated recurrent unit », et celui-ci a environ 18 900 nombres à apprendre.

Il a été entraîné à partir de zéro avec [NeuroTrain](../../engine-room/), sur les enregistrements de [Speech Commands](https://arxiv.org/abs/1804.03209) (Google, CC BY 4.0), où 2 618 personnes disent chacune quelques mots courts.

## Trois mots, et tout le reste

Il existe une quatrième réponse : tout le reste. Un autre mot, une toux, un moteur, le début d’un mot qui n’est pas fini. Sans elle, la fusée sursauterait au moindre bruit.

Le réseau répond 33 fois par seconde. Il doit être sûr à plus de 60 % deux fois de suite pour que la fusée bouge, puis sa mémoire est effacée, sinon un seul « left » compterait plusieurs fois. Avec des gens qu’il n’a jamais entendus, qui parlent sans pause, 91 ordres sur 100 sont suivis, 7 sont manqués et 1 est pris pour un autre. Parmi les autres mots, un sur quinze fait encore bouger la fusée.
