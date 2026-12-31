Personne n’a appris à jouer à ces réseaux. Ils connaissent les règles, et rien d’autre : pas même qu’une dame vaut plus qu’un pion.

## Cinq façons de lire un plateau

Tous les cinq répondent à la même question : cette position est-elle bonne pour le joueur qui va jouer ? Ce qui change, c’est la façon dont le plateau leur arrive.

- **Cases** reçoit un nombre par case, de 1 pour un pion à 6 pour un roi, négatif pour l’adversaire. C’est l’idée la plus simple, et elle prête à confusion : rien ne dit qu’un 3 n’est pas juste la moitié d’un 6.
- **Interrupteurs** reçoit 768 entrées allumées ou éteintes, une pour chaque sorte de pièce sur chaque case. Un cavalier au centre a donc son propre interrupteur.
- **CNN** reçoit douze images du plateau, une par sorte de pièce, et y cherche des motifs avec de petits filtres, comme Digits avec l’écriture.
- **GRU** lit une rangée après l’autre, de son côté vers l’autre, et garde l’essentiel dans une mémoire, comme Rocket avec les sons.
- **Attention** reçoit la liste des pièces. Chacune regarde toutes les autres et choisit celles qui comptent pour elle. Les réseaux qui écrivent du texte fonctionnent ainsi.

## Apprendre seul

Chaque réseau joue contre lui-même, des milliers de fois. Après une partie, il reprend chaque position et compare ce qu’il en pensait avec ce qui est arrivé ensuite. S’il se croyait tranquille et a perdu une pièce au coup suivant, il se corrige un peu. Ainsi, la fin de la partie remonte peu à peu vers les coups qui y ont mené.

Ils ont tous eu les mêmes leçons : le même nombre de parties et les mêmes réglages. Seule leur façon de lire change.

## Voir plus loin

Un réseau ne donne qu’un avis sur une position. Pour jouer, il lui faut un peu de calcul : il essaie chacun de ses coups, puis chaque réponse, et garde le coup dont la pire réponse fait le moins mal. Quand une réponse est déjà assez mauvaise, inutile de regarder les autres.

Une règle de plus compte beaucoup. Si le dernier coup prend une pièce, la recherche suit les prises jusqu’au bout. Sinon, il prendrait volontiers un pion avec sa dame, sans voir que la dame est prise juste après.

## Ce que chacun regarde

Appuyez sur « Ce qu’il regarde » pendant une partie. J’enlève chaque pièce du plateau, une à la fois, et je demande de nouveau son avis au réseau. Plus il change, plus la case est verte. On voit ainsi ce qu’il a compris : un bon joueur se soucie des dames, et des pièces qui attaquent.
