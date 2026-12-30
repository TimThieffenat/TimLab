Whisk, le chat, et Nibble, la souris, sont deux cubes qui glissent sans friction dans une pièce fermée. Le chat gagne s’il touche la souris, la souris si elle tient 20 secondes. Le chat est un peu plus lourd et plus lent, et il part deux secondes après.

## Ce que chacun voit

Vingt fois par seconde, 81 nombres disent à chaque cube comment il glisse, à quelle distance sont les murs, où un saut pourrait le mener, où se trouve le bloc libre le plus proche, et où est l’autre. Son réseau répond par sept nombres : deux pour pousser, un pour sauter, un pour tenir un bloc, et trois pour déplacer ce bloc autour de lui.

Le chat regarde vers la souris. La souris, elle, n’a aucun but : devant, pour elle, c’est tout droit à l’opposé du chat. Elle sait aussi où est le centre de la pièce, et combien de temps le chat doit encore attendre. Où aller, et que faire des blocs, c’est à son réseau de le trouver.

## Trois jeux, un seul corps

Aucun des deux ne part de zéro. Le même cube a d’abord appris à sauter de plateforme en plateforme dans [Parkour](../parkour/), puis à porter des blocs dans [Mover](../mover/). Chaque chat et chaque souris commence avec ce réseau : dès la toute première manche, ils savent glisser, freiner et sauter.

Ce qu’ils ne connaissent pas encore, c’est l’autre. Les quatre nombres qui en parlent sont nouveaux, et au début ils n’ont aucun effet.

## Une porte dans les bras

Ça n’a pas toujours été le cas. Dans mes premières versions, une règle simple donnait à la souris un abri où courir, quatre fois par seconde. Les deux pouvaient porter les blocs libres, et aucun ne le faisait : un bloc dans les bras ralentit, et rien dans ces pièces ne compensait.

J’ai donc construit des niches : deux petits murs, juste assez écartés pour une souris. Avec un bloc libre tenu derrière elle, ni trop haut ni trop bas, rien ne passe. Si la souris le lâche, le chat peut emporter le bloc.

Aucune souris n’a trouvé l’astuce seule. Il a fallu que la règle montre la niche, et que deux manches sur trois commencent avec un bloc déjà dans ses bras. Là, ça a marché : les souris tenaient un bloc 63 % du temps, et les chats sont tombés de 68 % à 36 % des manches. Mais je leur avais donné la réponse.

## Un bouclier que personne n’a demandé

J’ai tout repris depuis le début, en retirant ce qui pouvait suggérer les niches : plus d’abri, plus de règle, plus de bloc dans les bras au départ. Les souris ont trouvé autre chose. Un bloc tenu face au chat fait un bouclier, et il marche partout. En 120 générations, les chats sont passés de 84 % à 34 %.

Le bloc tournait autour de la souris plus vite qu’aucun chat ne pouvait en faire le tour, donc un chat plus rapide n’y changeait rien. J’ai plutôt rendu les blocs lourds : les bras les tournent maintenant lentement. À 2 mètres par seconde, le bouclier gagnait encore. À un demi-mètre par seconde, il ne servait presque plus, et les chats gagnaient quatre manches sur cinq. Le jeu d’aujourd’hui est entre les deux.

Toutes ces versions sont encore là : choisissez-en une sous le jeu, et regardez les IA de l’époque.

## D’anciens adversaires

Trois chats et trois souris grandissent ensemble, et les adversaires sont tirés au hasard. La stratégie d’évolution de [NeuroTrain](../../engine-room/) essaie 128 copies un peu différentes de chaque réseau, et suit celles qui réussissent le mieux. La moitié des manches ont lieu dans les quatre pièces de cette page, l’autre moitié dans des pièces tirées au hasard : impossible d’apprendre une pièce par cœur.

Il y a un piège. Un chat qui ne rencontre que les souris du jour peut oublier comment attraper celles d’hier, et les deux camps finissent par tourner en rond. La moitié des adversaires viennent donc de générations plus anciennes.

## La balance penche

À la première manche, les chats gagnent 84 à 91 % du temps. Puis les souris se réveillent. Dans l’entraînement qui joue sur cette page, le score tombe à 55 % en 40 générations : les chats ont progressé, mais les souris bien plus. Ensuite, les deux camps avancent au même rythme, et tout finit à 60 %.

J’ai tout entraîné avec quatre tailles de réseau, de Parkour jusqu’à ce jeu : 64 neurones, 128, deux couches de 32 et deux couches de 64. J’ai entraîné chacune trois fois, et cette page garde le meilleur entraînement de chaque taille. À la fin, les chats gagnent entre 52 et 63 % des manches dans les douze cas. Quand les douze jouent les uns contre les autres, deux couches de 32 passent devant, alors que c’est le plus petit réseau.

Et les niches ? Elles restent presque vides. Livrées à elles-mêmes, les souris se servent de toute la pièce : elles parcourent environ la moitié du sol en une manche, contre un quart quand une règle leur montrait le chemin. Dans les quatre entraînements de cette page, une seule souris sur douze passe encore l’essentiel de son temps derrière un bloc. Les autres préfèrent courir.
