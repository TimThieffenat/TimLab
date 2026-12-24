Bolt garde sa tête, et vous choisissez le corps, les jambes et leur nombre : cela fait 52 formes. Puis choisissez un objectif, marcher sans jamais tomber ou arriver le premier aux 100 ou aux 500 mètres. Chaque réseau est montré à six moments de son entraînement, des premières chutes à une course rapide.

## Ses sens, ses gestes

Sept nombres décrivent le corps : son inclinaison et la vitesse à laquelle il bascule, sa vitesse, sa hauteur, et un rythme régulier qui sert de métronome. Chaque jambe en ajoute trois : l’angle de la hanche, la flexion du genou, et si le pied touche le sol. Trente fois par seconde, le réseau répond par un angle pour chaque hanche et chaque genou.

## Les meilleurs montrent la voie

Tous ces réseaux ont été entraînés avec ma propre bibliothèque, [NeuroTrain](../../engine-room/). Les copies vont par deux : ce que l’une ajoute à un poids, l’autre l’enlève. Elles sont ensuite classées de la pire à la meilleure, et seul le classement compte, donc un essai chanceux ne peut pas entraîner tout le réseau avec lui.

Dans le mode sans fin, une chute arrête tout. Pendant les 400 premières générations, la récompense est la plus forte à l’allure de marche, 1,2 mètre par seconde. Un deuxième entraînement de 600 générations paie ensuite de plus en plus la vitesse. Le nombre sous chaque génération est la vitesse moyenne sur 3 minutes, en mètres par seconde, sur 20 essais. Après une chute, il compte comme immobile. Pour entrer au classement, un marcheur doit parcourir 10 000 mètres cinq fois sur cinq.

Sur 100 mètres, la récompense augmente avec la vitesse. Le nombre est le temps moyen, ou la distance quand il tombe trop souvent pour arriver.

Les 500 mètres sont courus par les mêmes réseaux, sans autre entraînement. Un réseau qui n’a appris qu’une course courte peut encore tomber sur une longue : après le deuxième entraînement, 46 des 52 formes arrivent au moins 9 fois sur 10.

## Un monde simple

La physique est faite maison : des points, des tiges entre eux, des moteurs dans les articulations et du frottement sous les pieds. Le marcheur est vu de côté et ne peut pas tomber sur le flanc. Les bras ne sont là que pour le spectacle.
