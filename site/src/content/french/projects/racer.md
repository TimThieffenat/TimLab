Un jeu de course vu de dessus, dans l’esprit de Trackmania, avec une nouvelle piste à chaque fois. Accélérez dans les lignes droites, et freinez avant les virages. Zoom glisse un peu quand elle tourne, donc toute la largeur de la route compte : entrez large et coupez au plus près de l’intérieur.

## Affrontez les autres

Le menu à côté de la piste classe dix IA selon leur temps sur cette piste précise. Choisissez-y vos rivaux, ou laissez l’IA conduire et suivez celle que vous voulez. Tout le monde part en même temps sur la même piste, et les voitures passent les unes à travers les autres, donc seule la vitesse compte. Leurs temps s’affichent à côté de leur numéro.

Les dix IA diffèrent par le nombre de lignes avec lesquelles elles voient la route, et par la durée de leur entraînement : de 10 à 150 générations. Les deux premières roulent au pas, le pied sur le frein, et mettent plus de 25 secondes. Les trois dernières en mettent moins de 12, et chacune gagne environ une piste sur trois. Le réseau du rival que vous choisissez s’allume pendant qu’il conduit.

## Ce que voit une IA

Des lignes partent du centre de la voiture dans presque toutes les directions, dans un ovale qui va plus loin devant que derrière. Chaque ligne mesure à quelle distance se trouve le bord de la route, ou dit qu’il n’y en a pas à cette portée. L’IA reçoit ces distances et sa vitesse, et rien d’autre : elle ne connaît pas la piste. Vous pouvez afficher ces lignes autour de votre propre voiture.

Un neurone tient le volant, l’autre la pédale. Chacun additionne ce qu’il voit, et certaines lignes comptent plus que d’autres. Quand le premier penche assez d’un côté, la voiture tourne de ce côté. Quand le second passe au-dessus de zéro, la voiture accélère, sinon elle freine.

Tourner à gauche est l’image dans un miroir de tourner à droite : chaque ligne compte donc autant que celle d’en face. Avec 11 lignes, il ne reste que 14 nombres à trouver.

## Des pistes au hasard

Chaque piste part d’un endroit au hasard et avance d’une à trois tuiles à la fois, en tournant à gauche ou à droite après chaque portion. Le nombre de virages est tiré en premier, de 5 à 30. Si la route se heurte à elle-même ou au bord, elle revient quelques virages en arrière et essaie un autre chemin.

Les IA se sont entraînées sur de nouvelles pistes à chaque génération : elles ont donc appris à conduire, pas à retenir une seule piste.
