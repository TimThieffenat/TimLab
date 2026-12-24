Personne n’a dit à Hoot à quoi ressemble un sept. On lui a montré des chiffres écrits à la main, il a deviné chacun d’eux, et s’est corrigé un peu à chaque fois. Maintenant, il lit le vôtre pendant que vous le dessinez.

## Des filtres appris

La première couche fait glisser quatre filtres sur le dessin, de 4 cases sur 4 chacun. Avant l’entraînement, ce n’est que du bruit. Puis chacun se met à chercher quelque chose, comme un bord ou une pente. La deuxième couche en a cinq de plus, qui cherchent des motifs dans ce que les premiers ont trouvé, et la dernière couche pèse le tout.

Cela fait 713 nombres à apprendre, et ils travaillent tous sur le tableau ci-dessus. Les exemples habituels pour cette tâche en ont des dizaines de milliers. J’ai construit le réseau couche par couche avec [NeuroTrain](../../engine-room/) et je l’ai entraîné à partir de zéro : rien ne vient d’un modèle existant.

Une fois qu’il a répondu, vous pouvez faire le chemin inverse. La page remonte la réponse à travers les couches et allume les cases qui ont parlé pour elle.

## Grand, petit, dans un coin

Les chiffres sur lesquels il a appris ont tous la même taille et sont au milieu de l’image. Le vôtre, sans doute pas. Avant que le réseau ne regarde, la page place donc votre dessin au milieu et lui donne cette taille.

## Ce qu’il lit encore mal

Sur 10 000 chiffres qu’il n’a jamais vus, il se trompe sur 193. C’est le prix d’être si petit. Certains laisseraient n’importe qui perplexe, comme un 6 sans aucune boucle. D’autres sont parfaitement clairs pour nous, et il est quand même sûr de la mauvaise réponse.

Il n’a pas non plus de moyen de dire qu’un dessin n’est pas un chiffre. Dessinez une maison, et il choisira l’un des dix.
