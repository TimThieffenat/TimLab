Whisk, le chat, et Nibble, la souris, sont deux cubes qui glissent sans friction dans une pièce fermée. Le chat gagne s’il touche la souris, la souris si elle tient 20 secondes. Le chat est plus lourd et plus lent : il ne peut pas gagner en courant simplement derrière.

## Vers où chacun court

Vingt fois par seconde, 81 nombres disent à chaque cube comment il glisse, à quelle distance sont les murs, où un saut pourrait le mener, où se trouve le bloc libre le plus proche, et où est l’autre. Son réseau répond par sept nombres : deux pour pousser, un pour sauter, un pour tenir un bloc, et trois pour déplacer ce bloc autour de lui.

La cible du chat, c’est la souris. Il en faut une aussi à la souris, sinon elle ne ferait que dériver. Quatre fois par seconde, une règle simple lui donne donc un abri : un endroit loin du chat et pas trop loin d’elle, au sol ou sur un bloc où elle peut sauter. Comment y aller sans se faire attraper, c’est au réseau de le trouver.

## Trois jeux, un seul corps

Aucun des deux ne part de zéro. Le même cube a d’abord appris à sauter de plateforme en plateforme dans [Parkour](../parkour/), puis à porter des blocs dans [Mover](../mover/). Chaque chat et chaque souris commence avec ce réseau : dès la toute première manche, ils savent glisser, freiner et sauter.

Ce qu’ils ne connaissent pas encore, c’est l’autre. Les quatre nombres qui en parlent sont nouveaux, et au début ils n’ont aucun effet.

Ils peuvent porter les blocs libres, pour monter dessus ou pour fermer une porte. Au départ, ils en tiennent un un cinquième du temps : une habitude de Mover. À la fin, les chats n’y touchent presque plus, et les souris jamais. J’espérais des portes claquées au nez du chat, mais rien dans les règles ne le demande, et un bloc dans les bras ralentit.

## D’anciens adversaires

Trois chats et trois souris grandissent ensemble, et les adversaires sont tirés au hasard. La stratégie d’évolution de [NeuroTrain](../../engine-room/) essaie 128 copies un peu différentes de chaque réseau, et suit celles qui réussissent le mieux. La moitié des manches ont lieu dans les quatre pièces de cette page, l’autre moitié dans des pièces tirées au hasard : impossible d’apprendre une pièce par cœur.

Il y a un piège. Un chat qui ne rencontre que les souris du jour peut oublier comment attraper celles d’hier, et les deux camps finissent par tourner en rond. La moitié des adversaires viennent donc de générations plus anciennes.

## La balance penche

Les deux camps apprennent en même temps, donc la part de manches gagnées ne dit pas grand-chose à elle seule. J’ai guetté les grands changements, et gardé les réseaux quand elle avait bougé de 15 points. C’est arrivé une fois, lentement. Pour trouver la cause, j’ai fait jouer les chats d’avant contre les souris d’après, et l’inverse.

**Génération 95, les souris.** Les chats partent de 65 %, montent à 71 % en cinq générations, puis descendent à 53 %, alors qu’ils jouent mieux qu’avant. Leurs progrès seuls leur auraient donné 23 points de plus. Ceux des souris en ont retiré 35.

Qu’ont appris les souris ? À surveiller le chat. Si je le cache aux dernières souris, en leur laissant seulement leur abri, les chats remontent d’un coup de 44 % à 67 %. Les chats, eux, ne perdent rien quand je leur retire les quatre mêmes nombres : leur cible est déjà la souris.

Ensuite, chaque camp suit le rythme de l’autre. Les chats finissent à 45 %, presque à égalité.
