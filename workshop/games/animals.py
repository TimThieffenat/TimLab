"""The animals that Hoot can guess, and its questions, with the answer of each animal.

ANIMALS: English name, French name, and size: 0 fits in a hand, 1 up to a cat, 2 up to an adult human, 3 up to a car, 4 heavier.
A half says that people may not agree: 0.5 is about the size of the hand, 1.5 of the cat, 2.5 of the human.
QUESTIONS: name, English, French, the animals for which the answer is yes, and those for which it depends on who answers.
For all the others, the answer is no. A name in capitals stands for a whole GROUP, and "-" takes animals out of it.
"""

import numpy as np

ANIMALS = {
    # Mammals
    "dog": ("dog", "chien", 2), "cat": ("cat", "chat", 1), "horse": ("horse", "cheval", 3), "cow": ("cow", "vache", 3),
    "pig": ("pig", "cochon", 3), "sheep": ("sheep", "mouton", 2.5), "goat": ("goat", "chèvre", 2), "donkey": ("donkey", "âne", 3),
    "rabbit": ("rabbit", "lapin", 1), "hamster": ("hamster", "hamster", 0), "guinea": ("guinea pig", "cochon d’Inde", 0.5),
    "mouse": ("mouse", "souris", 0), "rat": ("rat", "rat", 1), "squirrel": ("squirrel", "écureuil", 0.5), "beaver": ("beaver", "castor", 2),
    "hedgehog": ("hedgehog", "hérisson", 0.5), "mole": ("mole", "taupe", 0), "bat": ("bat", "chauve-souris", 0), "fox": ("fox", "renard", 2),
    "wolf": ("wolf", "loup", 2), "bear": ("brown bear", "ours brun", 3), "polar": ("polar bear", "ours polaire", 3), "panda": ("panda", "panda", 3),
    "koala": ("koala", "koala", 1.5), "kangaroo": ("kangaroo", "kangourou", 2.5), "lion": ("lion", "lion", 3), "tiger": ("tiger", "tigre", 3),
    "leopard": ("leopard", "léopard", 2), "cheetah": ("cheetah", "guépard", 2), "lynx": ("lynx", "lynx", 2), "elephant": ("elephant", "éléphant", 4),
    "giraffe": ("giraffe", "girafe", 3.5), "zebra": ("zebra", "zèbre", 3), "hippo": ("hippopotamus", "hippopotame", 4),
    "rhino": ("rhinoceros", "rhinocéros", 4), "gorilla": ("gorilla", "gorille", 3), "chimp": ("chimpanzee", "chimpanzé", 2),
    "monkey": ("monkey", "singe", 1.5), "camel": ("camel", "chameau", 3), "llama": ("llama", "lama", 3), "deer": ("deer", "cerf", 3),
    "reindeer": ("reindeer", "renne", 3), "bison": ("bison", "bison", 3), "antelope": ("antelope", "antilope", 2.5), "boar": ("wild boar", "sanglier", 3),
    "raccoon": ("raccoon", "raton laveur", 1.5), "skunk": ("skunk", "mouffette", 1), "otter": ("otter", "loutre", 2),
    "meerkat": ("meerkat", "suricate", 1), "hyena": ("hyena", "hyène", 2), "sloth": ("sloth", "paresseux", 1.5),
    "porcupine": ("porcupine", "porc-épic", 2), "armadillo": ("armadillo", "tatou", 1), "anteater": ("anteater", "fourmilier", 2),
    "platypus": ("platypus", "ornithorynque", 1), "seal": ("seal", "phoque", 3),
    "walrus": ("walrus", "morse", 3.5), "dolphin": ("dolphin", "dauphin", 3), "whale": ("whale", "baleine", 4), "orca": ("orca", "orque", 4),
    # Birds
    "chicken": ("chicken", "poule", 1), "duck": ("duck", "canard", 1), "goose": ("goose", "oie", 1.5), "turkey": ("turkey", "dinde", 2),
    "swan": ("swan", "cygne", 2), "pigeon": ("pigeon", "pigeon", 1), "sparrow": ("sparrow", "moineau", 0), "crow": ("crow", "corbeau", 1),
    "eagle": ("eagle", "aigle", 2), "owl": ("owl", "hibou", 1), "vulture": ("vulture", "vautour", 2), "parrot": ("parrot", "perroquet", 1),
    "penguin": ("penguin", "manchot", 2), "ostrich": ("ostrich", "autruche", 3), "flamingo": ("flamingo", "flamant rose", 2),
    "peacock": ("peacock", "paon", 2), "seagull": ("seagull", "mouette", 1), "woodpecker": ("woodpecker", "pic-vert", 0.5),
    "toucan": ("toucan", "toucan", 1), "stork": ("stork", "cigogne", 2), "pelican": ("pelican", "pélican", 2), "kiwi": ("kiwi", "kiwi", 1),
    "hummingbird": ("hummingbird", "colibri", 0),
    # Reptiles and amphibians
    "snake": ("snake", "serpent", 1.5), "lizard": ("lizard", "lézard", 0), "chameleon": ("chameleon", "caméléon", 0.5),
    "crocodile": ("crocodile", "crocodile", 3), "turtle": ("sea turtle", "tortue de mer", 2.5), "tortoise": ("tortoise", "tortue terrestre", 1),
    "frog": ("frog", "grenouille", 0), "toad": ("toad", "crapaud", 0), "salamander": ("salamander", "salamandre", 0),
    # Fish
    "goldfish": ("goldfish", "poisson rouge", 0), "shark": ("shark", "requin", 3.5), "salmon": ("salmon", "saumon", 1.5), "tuna": ("tuna", "thon", 2.5),
    "carp": ("carp", "carpe", 1.5), "piranha": ("piranha", "piranha", 0.5), "clownfish": ("clownfish", "poisson-clown", 0),
    "seahorse": ("seahorse", "hippocampe", 0), "stingray": ("stingray", "raie", 2), "puffer": ("pufferfish", "poisson-globe", 0.5),
    "eel": ("eel", "anguille", 1.5), "swordfish": ("swordfish", "espadon", 3),
    # Without bones, in the sea
    "octopus": ("octopus", "pieuvre", 1.5), "squid": ("squid", "calmar", 1), "jellyfish": ("jellyfish", "méduse", 0.5), "crab": ("crab", "crabe", 0.5),
    "lobster": ("lobster", "homard", 1), "shrimp": ("shrimp", "crevette", 0), "starfish": ("starfish", "étoile de mer", 0),
    "urchin": ("sea urchin", "oursin", 0), "mussel": ("mussel", "moule", 0),
    # Without bones, on land
    "bee": ("bee", "abeille", 0), "wasp": ("wasp", "guêpe", 0), "fly": ("fly", "mouche", 0), "mosquito": ("mosquito", "moustique", 0),
    "butterfly": ("butterfly", "papillon", 0), "ant": ("ant", "fourmi", 0), "ladybug": ("ladybug", "coccinelle", 0),
    "grasshopper": ("grasshopper", "sauterelle", 0), "dragonfly": ("dragonfly", "libellule", 0), "cockroach": ("cockroach", "cafard", 0),
    "flea": ("flea", "puce", 0), "mantis": ("praying mantis", "mante religieuse", 0), "caterpillar": ("caterpillar", "chenille", 0),
    "centipede": ("centipede", "mille-pattes", 0), "spider": ("spider", "araignée", 0), "scorpion": ("scorpion", "scorpion", 0),
    "snail": ("snail", "escargot", 0), "slug": ("slug", "limace", 0), "worm": ("earthworm", "ver de terre", 0),
}


def between(first, last):
    names = list(ANIMALS)
    return " ".join(names[names.index(first):names.index(last) + 1])


GROUPS = {
    "MAMMALS": between("dog", "orca"),
    "BIRDS": between("chicken", "hummingbird"),
    "FISH": between("goldfish", "swordfish"),
    "SEAFLOOR": between("octopus", "mussel"),
    "INSECTS": between("bee", "mantis"),
    "WHALES": "dolphin whale orca",
    "SEALS": "seal walrus",
}

QUESTIONS = [
    ("fur", "Does it have fur or hair?", "A-t-il des poils ou de la fourrure ?",
     "MAMMALS -WHALES -SEALS -hippo -rhino -elephant -armadillo -pig -hedgehog -porcupine",
     "armadillo pig seal hedgehog porcupine bee spider caterpillar"),
    ("feathers", "Does it have feathers?", "A-t-il des plumes ?", "BIRDS", ""),
    ("insect", "Is it an insect?", "Est-ce un insecte ?", "INSECTS caterpillar", "centipede"),
    ("fish", "Is it a fish?", "Est-ce un poisson ?", "FISH", ""),
    ("flies", "Can it fly?", "Peut-il voler ?",
     "bat BIRDS -penguin -ostrich -kiwi -chicken -turkey -peacock bee wasp fly mosquito butterfly ladybug dragonfly",
     "peacock grasshopper mantis"),
    ("water", "Does it live in water most of the time?", "Vit-il dans l’eau la plupart du temps ?",
     "FISH WHALES SEAFLOOR SEALS turtle hippo", "crocodile beaver otter platypus duck swan penguin frog"),
    ("sea", "Does it live in the sea?", "Vit-il dans la mer ?",
     "FISH -goldfish -carp -piranha -salmon -eel WHALES SEAFLOOR SEALS turtle", "salmon eel penguin seagull"),
    ("river", "Does it live in or around rivers, lakes or ponds?", "Vit-il dans les rivières, les lacs ou les étangs, ou sur leurs bords ?",
     "hippo crocodile beaver otter platypus duck swan goose frog carp piranha salmon eel flamingo salamander dragonfly", "goldfish toad pelican stork mosquito"),
    ("legs", "Does it have legs?", "A-t-il des pattes ?",
     "MAMMALS -SEALS -WHALES BIRDS INSECTS lizard chameleon crocodile tortoise frog toad salamander crab lobster shrimp caterpillar centipede spider scorpion",
     "turtle"),
    ("four", "Does it walk on four legs?", "Marche-t-il à quatre pattes ?",
     "MAMMALS -SEALS -WHALES -kangaroo -bat -gorilla -chimp -monkey lizard chameleon crocodile tortoise toad salamander frog",
     "gorilla chimp monkey"),
    ("eight", "Does it have eight legs or arms?", "A-t-il huit pattes ou huit bras ?", "spider scorpion octopus", "crab"),
    ("size0", "Could it fit in your hand?", "Tiendrait-il dans votre main ?", None, None),
    ("size1", "Is it bigger than a cat?", "Est-il plus grand qu’un chat ?", None, None),
    ("size2", "Is it heavier than an adult human?", "Est-il plus lourd qu’un humain adulte ?", None, None),
    ("size3", "Is it heavier than a car?", "Est-il plus lourd qu’une voiture ?", None, None),
    ("meat", "Does it mostly eat other animals?", "Mange-t-il surtout d’autres animaux ?",
     "cat fox wolf polar lion tiger leopard cheetah lynx otter meerkat hyena anteater mole platypus bat SEALS WHALES eagle owl vulture penguin seagull stork pelican snake lizard chameleon crocodile frog toad salamander shark salmon tuna piranha swordfish stingray eel octopus squid mosquito dragonfly mantis spider scorpion flea ladybug centipede",
     "dog hedgehog kiwi woodpecker jellyfish starfish clownfish seahorse puffer lobster crab turtle wasp armadillo"),
    ("plants", "Does it mostly eat plants or fruit?", "Mange-t-il surtout des plantes ou des fruits ?",
     "horse cow sheep goat donkey rabbit hamster guinea squirrel beaver panda koala kangaroo elephant giraffe zebra hippo rhino gorilla camel llama deer reindeer bison antelope sloth porcupine parrot toucan tortoise butterfly grasshopper caterpillar snail slug bee swan goose hummingbird",
     "pig monkey chimp boar mouse chicken duck pigeon sparrow ostrich urchin ant turtle worm"),
    ("bugs", "Does it mostly eat insects?", "Mange-t-il surtout des insectes ?",
     "anteater bat frog toad lizard chameleon spider mantis dragonfly woodpecker salamander meerkat armadillo", "hedgehog mole centipede scorpion sparrow kiwi platypus ladybug"),
    ("dead", "Does it feed on dead animals?", "Se nourrit-il d’animaux morts ?", "vulture hyena crow", "fly crab ant"),
    ("farm", "Is it raised on farms?", "L’élève-t-on dans des fermes ?",
     "horse cow pig sheep goat donkey chicken duck goose turkey", "rabbit llama bee salmon"),
    ("pet", "Do people keep it at home as a pet?", "Est-ce un animal de compagnie ?",
     "dog cat rabbit hamster guinea goldfish parrot", "mouse tortoise horse"),
    ("useful", "Does it give people milk, eggs, wool or honey?", "Donne-t-il du lait, des œufs, de la laine ou du miel ?",
     "cow sheep goat chicken bee llama", "duck goose camel"),
    ("carries", "Does it carry people or loads?", "Porte-t-il des gens ou des charges ?", "horse donkey camel llama", "elephant reindeer"),
    ("eaten", "Do people often eat it?", "Les gens en mangent-ils souvent ?",
     "cow pig sheep chicken turkey duck salmon tuna crab lobster shrimp mussel squid",
     "goose rabbit goat deer boar snail octopus"),
    ("pest", "Do people try to get rid of it?", "Les gens cherchent-ils à s’en débarrasser ?",
     "mouse rat mosquito fly cockroach flea wasp ant slug", "pigeon mole spider snail caterpillar"),
    ("savanna", "Would you see it on a safari in Africa?", "Le verrait-on lors d’un safari en Afrique ?",
     "lion leopard cheetah elephant giraffe zebra hippo rhino antelope hyena ostrich vulture meerkat", "crocodile flamingo"),
    ("jungle", "Does it live in the jungle?", "Vit-il dans la jungle ?",
     "tiger gorilla chimp monkey sloth parrot toucan", "leopard chameleon snake anteater hummingbird"),
    ("forest", "Does it live in forests that are cold in winter?", "Vit-il dans des forêts froides en hiver ?",
     "deer boar bear fox wolf squirrel woodpecker owl lynx", "hedgehog raccoon skunk porcupine"),
    ("desert", "Does it live in the desert?", "Vit-il dans le désert ?", "camel scorpion meerkat", "snake lizard"),
    ("snow", "Does it live in snow and ice?", "Vit-il dans la neige et la glace ?", "polar penguin walrus reindeer seal", "wolf orca"),
    ("australia", "Is it a symbol of Australia or New Zealand?", "Est-ce un symbole de l’Australie ou de la Nouvelle-Zélande ?",
     "kangaroo koala platypus kiwi", ""),
    ("garden", "Might you see it in a garden?", "Pourrait-on le voir dans un jardin ?",
     "cat dog squirrel hedgehog mole pigeon sparrow crow lizard toad frog bee wasp fly mosquito butterfly ant ladybug grasshopper caterpillar spider snail slug worm centipede",
     "mouse rabbit dragonfly mantis chicken raccoon hummingbird"),
    ("pattern", "Does it have stripes or spots?", "A-t-il des rayures ou des taches ?",
     "tiger leopard cheetah giraffe zebra raccoon skunk ladybug bee wasp clownfish lynx hyena", "salamander cow dog cat"),
    ("bw", "Is it black and white?", "Est-il noir et blanc ?", "zebra panda penguin orca skunk stork", "cow dog cat ostrich"),
    ("white", "Is it mostly white?", "Est-il surtout blanc ?", "polar swan sheep seagull goose", "goat llama rabbit stork chicken pelican"),
    ("gray", "Is it mostly gray?", "Est-il surtout gris ?",
     "elephant donkey rhino hippo dolphin shark rat wolf pigeon koala seal mole raccoon", "mouse whale tuna"),
    ("green", "Is it often green?", "Est-il souvent vert ?", "frog chameleon crocodile grasshopper mantis lizard", "parrot caterpillar turtle tortoise peacock woodpecker"),
    ("orange", "Is it red, orange or pink?", "Est-il rouge, orange ou rose ?",
     "fox tiger pig lobster goldfish clownfish ladybug flamingo shrimp", "crab squirrel starfish worm octopus salmon"),
    ("bright", "Does it have bright colors?", "A-t-il des couleurs vives ?",
     "parrot toucan peacock flamingo clownfish goldfish ladybug butterfly hummingbird", "chameleon starfish seahorse woodpecker salamander"),
    ("horns", "Does it have horns or antlers?", "A-t-il des cornes ou des bois ?", "goat deer reindeer bison antelope rhino", "cow sheep giraffe"),
    ("hooves", "Does it have hooves?", "A-t-il des sabots ?",
     "horse cow pig sheep goat donkey deer reindeer bison antelope boar giraffe zebra", "camel llama"),
    ("tusks", "Does it have tusks?", "A-t-il des défenses ?", "elephant walrus boar", "hippo"),
    ("hump", "Does it have a hump?", "A-t-il une bosse ?", "camel", "bison"),
    ("mane", "Does it have a mane?", "A-t-il une crinière ?", "lion horse zebra", "donkey giraffe"),
    ("snout", "Does it have a very long nose or snout?", "A-t-il un très long nez ou museau ?", "elephant anteater swordfish armadillo", "boar mole crocodile seahorse pig"),
    ("tail", "Does it have a long tail?", "A-t-il une longue queue ?",
     "cat mouse rat squirrel fox wolf kangaroo lion tiger leopard cheetah monkey anteater peacock lizard crocodile scorpion stingray raccoon skunk horse cow meerkat chameleon",
     "dog donkey elephant giraffe zebra otter salamander beaver"),
    ("ears", "Does it have big ears?", "A-t-il de grandes oreilles ?", "elephant rabbit donkey bat kangaroo", "mouse fox koala"),
    ("neck", "Does it have a long neck?", "A-t-il un long cou ?", "giraffe swan ostrich flamingo llama goose stork", "camel peacock vulture horse pelican"),
    ("shell", "Does it have a shell?", "A-t-il une coquille ou une carapace ?", "turtle tortoise snail mussel crab lobster armadillo", "shrimp"),
    ("scales", "Is it covered in scales?", "Est-il couvert d’écailles ?",
     "goldfish salmon tuna carp piranha clownfish snake lizard crocodile", "swordfish chameleon tortoise"),
    ("spines", "Is it covered in spines?", "Est-il couvert de piquants ?", "hedgehog porcupine urchin puffer", ""),
    ("tentacles", "Does it have tentacles?", "A-t-il des tentacules ?", "octopus squid jellyfish", ""),
    ("claws", "Does it have pincers?", "A-t-il des pinces ?", "crab lobster scorpion", ""),
    ("rope", "Is its body long and thin, like a rope?", "Son corps est-il long et fin, comme une corde ?", "snake eel worm centipede", "caterpillar"),
    ("soft", "Is it soft and slimy, with no bones?", "Est-il mou et gluant, sans os ?", "octopus squid jellyfish slug worm snail", "caterpillar"),
    ("flat", "Is its body flat?", "Son corps est-il plat ?", "stingray starfish crab", "cockroach"),
    ("beak", "Does it have a hooked beak?", "A-t-il un bec crochu ?", "eagle owl vulture parrot", "flamingo"),
    ("bill", "Does it have a very large or very long beak?", "A-t-il un très grand ou un très long bec ?", "pelican toucan stork kiwi hummingbird", "flamingo woodpecker"),
    ("webbed", "Does it have webbed feet?", "A-t-il des pattes palmées ?", "duck goose swan pelican penguin seagull frog platypus beaver otter", "flamingo toad"),
    ("catlike", "Is it in the cat family?", "Est-il de la famille du chat ?", "cat lion tiger leopard cheetah lynx", ""),
    ("rodent", "Is it a rodent?", "Est-ce un rongeur ?", "hamster guinea mouse rat squirrel beaver", "porcupine rabbit"),
    ("hands", "Does it have hands a bit like ours?", "A-t-il des mains un peu comme les nôtres ?", "gorilla chimp monkey", "raccoon koala"),
    ("sting", "Can it sting, or is it venomous?", "Peut-il piquer, ou est-il venimeux ?",
     "bee wasp scorpion jellyfish stingray mosquito", "snake spider ant centipede flea platypus urchin"),
    ("danger", "Is it dangerous to people?", "Est-il dangereux pour les humains ?",
     "lion tiger leopard bear polar hippo elephant rhino crocodile shark snake scorpion", "wolf jellyfish bison gorilla mosquito boar piranha orca"),
    ("jumps", "Is it known for jumping?", "Est-il connu pour ses sauts ?", "kangaroo rabbit frog grasshopper flea dolphin goat", "antelope squirrel toad monkey salmon cat"),
    ("fast", "Is it known for being fast?", "Est-il connu pour sa vitesse ?", "cheetah horse antelope ostrich swordfish", "rabbit tuna eagle dolphin dragonfly zebra"),
    ("slow", "Is it known for being slow?", "Est-il connu pour sa lenteur ?", "sloth tortoise snail slug", "koala worm starfish caterpillar"),
    ("night", "Is it mostly active at night?", "Est-il surtout actif la nuit ?",
     "owl bat hedgehog raccoon skunk hamster kiwi leopard hyena", "cat fox rat mouse beaver lynx mole cockroach mosquito porcupine toad"),
    ("trees", "Does it spend a lot of time in trees?", "Passe-t-il beaucoup de temps dans les arbres ?",
     "monkey squirrel koala sloth owl parrot toucan woodpecker sparrow crow chameleon leopard", "chimp pigeon caterpillar raccoon"),
    ("digs", "Does it dig, or live underground?", "Creuse-t-il, ou vit-il sous terre ?", "mole rabbit worm ant meerkat armadillo", "fox hamster rat mouse"),
    ("winter", "Does it sleep all winter?", "Dort-il tout l’hiver ?", "bear hedgehog bat", "squirrel tortoise hamster frog toad snake"),
    ("builds", "Does it build a dam, a web, a hive or an anthill?", "Construit-il un barrage, une toile, une ruche ou une fourmilière ?", "beaver spider bee ant wasp", ""),
    ("colors", "Can it change color?", "Peut-il changer de couleur ?", "chameleon octopus", "squid"),
    ("herd", "Does it live in large groups?", "Vit-il en grands groupes ?",
     "sheep zebra antelope bison reindeer penguin flamingo meerkat wolf bee ant wasp dolphin tuna piranha pigeon seagull bat",
     "elephant lion cow horse orca crow sparrow monkey chimp goose hyena salmon"),
]

NAMES = list(ANIMALS)


def _members(text):
    found = set()
    for word in text.split():
        if word in GROUPS:
            found |= set(GROUPS[word].split())
        elif word.startswith("-"):
            found -= _members(word[1:])
        elif word in ANIMALS:
            found.add(word)
        else:
            raise ValueError(f"Unknown animal: {word}")
    return found


def _table():
    """One row for each animal, one column for each question: 1 yes, 0 no, 0.5 when it depends on who answers."""
    table = np.zeros((len(ANIMALS), len(QUESTIONS)))
    for column, (name, _, _, yes, depends) in enumerate(QUESTIONS):
        if name.startswith("size"):
            step = int(name[-1])
            sizes = np.array([size for _, _, size in ANIMALS.values()])
            table[:, column] = np.where(sizes == step + 0.5, 0.5, sizes < 0.5 if step == 0 else sizes > step)
            continue
        table[[NAMES.index(animal) for animal in sorted(_members(yes))], column] = 1
        for animal in _members(depends):
            table[NAMES.index(animal), column] = 0.5
    return table


TABLE = _table()
