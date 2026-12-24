Une seule règle : aller le plus vite et le plus loin possible. Le premier accident met fin à la partie. Zoom ne roule jamais à moins de 150 km/h, et cette limite monte à mesure que la route se remplit.

De temps en temps, une rangée de voitures et de camions occupe les quatre voies. Il n’y a aucun trou à trouver : Zoom doit sauter. Un saut suffit pour une voiture. Pour un camion, il faut aussi les réacteurs, qui vident le réservoir en une seconde environ. Il se remplit tant que les roues touchent la route.

L’IA ne reçoit pas la position des autres. Elle a une caméra sur le toit, qui donne une petite image grise de 96 points sur 40, 20 fois par seconde. Un premier réseau, un CNN, y cherche les voitures et les camions. Un second, un GRU, conduit. Une image ne montre ni la vitesse des autres, ni ce qu’il y avait un instant plus tôt : le GRU garde donc l’essentiel dans une mémoire de 32 nombres.
