---
title: "Deux neurones suffisent"
---

Le plus grand pilote avait deux couches de 32 neurones. Un bien plus petit pouvait-il faire aussi bien ? Pas avec le deep Q-learning : avec 4 neurones, un essai sur trois finissait 99 pistes sur 100, et les deux autres seulement 2.

J’ai donc changé deux choses. Le réseau ne choisit plus une action parmi six, il donne deux réponses : le volant et la pédale. Et il apprend par évolution, avec le côté gauche en miroir du droit. Les premiers essais restaient bloqués : la voiture roulait au pas, le pied sur le frein, parce que rouler plus vite sans savoir quand freiner finit dans l’herbe. Faire évoluer seulement les 14 nombres vraiment libres, à partir de zéro, les a débloqués. Malgré cela, 4 essais sur 24 n’ont jamais appris à rouler vite.

Sur les 100 pistes de cette page, le meilleur pilote met maintenant 11,6 secondes en moyenne, contre 12 pour les deux couches de 32. Il le paie d’une piste sur 100, qu’il ne finit pas.
