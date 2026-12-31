Cent Hoot décollent ensemble, et presque tous tombent avant la première porte. Deux cents générations plus tard, ils en passent 85 en moyenne.

## Ce que voit un oiseau

Cinq nombres : sa propre vitesse, la distance de la prochaine porte, si le passage est au-dessus ou en dessous, sa taille, et la façon dont il bouge. Entre eux et le seul choix qu’il ait, battre des ailes ou attendre, il n’y a que 2 neurones. Chaque oiseau tient en 18 nombres, et rien d’autre.

## Comment une nuée évolue

Les deux meilleurs oiseaux continuent sans changer. Les 98 autres sont remplacés par des enfants. Pour choisir un parent, l’algorithme tire trois oiseaux au hasard et garde le meilleur. Environ la moitié des enfants copient un seul parent, les autres prennent chaque poids chez l’un de leurs deux parents. Puis environ un poids sur dix change un peu.

La plupart des changements ne font rien ou rendent l’oiseau moins bon. De temps en temps, l’un d’eux vole mieux que ses parents. Les changements diminuent à chaque génération : grands pour explorer, petits pour peaufiner.

L’algorithme génétique fait partie de [NeuroTrain](../../engine-room/).

## Un parcours de plus en plus dur

Les passages rétrécissent pendant les 20 premières portes. À partir de la onzième, ils montent et descendent aussi, de plus en plus vite. Le parcours est tiré au hasard à chaque vol.

Le nombre sous chaque génération est la moyenne sur 12 vols, les mêmes pour toutes les générations. Un vol s’arrête à 100 portes.
