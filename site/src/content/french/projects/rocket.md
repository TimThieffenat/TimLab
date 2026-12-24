Hoot est aux commandes, et trois mots pilotent cette fusée. « Go » allume les moteurs, « left » (gauche) et « right » (droite) la font changer de couloir, entre les parachutes, les avions et les satellites. Un petit réseau de neurones guette ces mots, dans votre navigateur.

## Un son est une image

Le réseau ne reçoit jamais de son. La page découpe la dernière seconde en 32 instants, mesure la force de 32 hauteurs de son dans chacun, et obtient une image de 32 cases sur 32. À partir de là, entendre un mot ressemble beaucoup à lire un chiffre : de petits filtres glissent sur l’image et cherchent des motifs. Dans « left », le souffle du f et le claquement du t ressortent à la fin.

Il a été entraîné à partir de zéro avec [NeuroTrain](../../engine-room/), sur les enregistrements de [Speech Commands](https://arxiv.org/abs/1804.03209) (Google, CC BY 4.0), où 2 618 personnes disent chacune quelques mots courts.

## Trois mots, et tout le reste

Il existe une quatrième réponse : tout le reste. Un autre mot, une toux, un moteur, le début d’un mot qui n’est pas fini. Sans elle, la fusée sursauterait au moindre bruit.

Le réseau regarde à nouveau 33 fois par seconde. Il doit être sûr à plus de 80 % deux fois de suite pour que la fusée bouge, puis il oublie ce qu’il vient d’entendre, sinon un seul « left » compterait plusieurs fois. Avec des gens qu’il n’a jamais entendus, qui parlent sans pause, 93 ordres sur 100 sont suivis, 5 sont manqués et 2 sont pris pour un autre.
