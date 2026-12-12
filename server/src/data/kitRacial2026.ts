import type { PrimerBloqueEditionSlug } from "../types/domain.js";

export type PrimerBloqueRaceSlug =
  | "noraza"
  | "caballero"
  | "dragon"
  | "faerie"
  | "heroe"
  | "olimpico"
  | "titan"
  | "defensor"
  | "desafiante"
  | "sombra"
  | "eterno"
  | "faraon"
  | "sacerdote";

export interface OfficialSupplementCard {
  code: string;
  name: string;
  editionSlug: PrimerBloqueEditionSlug;
  typeSlug: "aliado" | "talisman" | "arma" | "totem" | "oro";
  raceSlug: PrimerBloqueRaceSlug;
  raritySlug: string;
  cost: number | null;
  damage: number | null;
  ability: string;
  flavour: string;
  isRework: boolean;
  isUnique: boolean;
  isOroInicial: boolean;
  specialMaxCopies?: number;
  subtypes?: string;
  editionLabel: string;
  imageUrl: string;
}

/**
 * Suplemento oficial Primer Bloque 2026 (Noviembre–Diciembre 2026):
 * - 35 cartas de Colecciones Raciales Primer Bloque 2026 Parte 1 (CRPB26: Espada Sagrada + Helénica),
 *   transcritas exactamente desde el Oráculo Raciales PB 2026 v1.2 PDF oficial.
 * - 6 cartas Buy-a-Box CRPB26 145/144 – 150/144 del lanzamiento Nov 2026.
 * - 1 carta promocional Top 8 Lanzamiento Nov 2026: Joya de Dragón (LPB4 334/320).
 */
export const KIT_RACIAL_2026_CARDS: readonly OfficialSupplementCard[] = [
  // =========================================================================
  // ESPADA SAGRADA — CABALLERO (CRPB26)
  // =========================================================================
  {
    code: "CRPB26-07",
    name: "Sir Owen",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "caballero",
    raritySlug: "real",
    cost: 3,
    damage: 3,
    ability:
      "Única. Cuando entra en juego, puedes robar 3 cartas. Luego, destierra una carta de tu Mano.",
    flavour:
      "Él no está interesado en leyendas de caballería, no hay tiempo para esas cosas cuando se tiene una ciudad bajo su cuidado.",
    isRework: true,
    isUnique: true,
    isOroInicial: false,
    subtypes: "Sir",
    editionLabel: "Colección Racial Caballero 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/7-Sir-Owen.png",
  },
  {
    code: "CRPB26-08",
    name: "Lady Rachel",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "caballero",
    raritySlug: "real",
    cost: 2,
    damage: 3,
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes destruir un Arma que controles para destruir una carta oponente en juego de coste 2 o menos.",
    flavour:
      "Una mujer con una venganza, una belleza con una sola misión, acabar con el Dragón que destruyó sus sueños.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Caballero 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/8-Lady-Rachel.png",
  },
  {
    code: "CRPB26-09",
    name: "Sir Tor",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "caballero",
    raritySlug: "real",
    cost: 1,
    damage: 1,
    ability:
      "Imbloqueable. Puede atacar cuando entra en juego. Cuando es declarado atacante junto a 2 o más Aliados Sir, cada jugador bota 2 cartas. Luego, destierra una carta de tu Cementerio.",
    flavour:
      "Bastardo de Pellinore, prueba su valor entre caballeros de la Mesa Redonda: humilde, leal, incansable, gana honor no por linaje, sino por actos justos y espada firme eterna.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Sir",
    editionLabel: "Colección Racial Caballero 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/9-Sir-Tor.png",
  },
  {
    code: "CRPB26-10",
    name: "Sir Galehodin",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "caballero",
    raritySlug: "real",
    cost: 3,
    damage: 2,
    ability:
      "Sólo puedes tener un Sir Galehodin en juego. Mientras este Aliado esté en juego, jugar Aliados Sir te cuesta 1 Oro menos.",
    flavour:
      "Caballero de la Mesa Redonda cuya presencia inspira disciplina y vigor entre los suyos.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Sir",
    editionLabel: "Colección Racial Caballero 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/10-Sir-Galehodin.png",
  },
  {
    code: "CRPB26-11",
    name: "Sir Bleoberis",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "caballero",
    raritySlug: "real",
    cost: 2,
    damage: 3,
    ability:
      "Cuando entra en juego, puedes destruir una carta oponente en juego que no sea Oro, de coste igual o menor a la cantidad de Armas que controles.",
    flavour:
      "Guerrero implacable de la Mesa Redonda, forjado entre acero y torneos.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Sir",
    editionLabel: "Colección Racial Caballero 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/11-Sir-Bleoberis.png",
  },
  {
    code: "CRPB26-12",
    name: "Martillo de Galehaut",
    editionSlug: "espada-sagrada",
    typeSlug: "arma",
    raceSlug: "noraza",
    raritySlug: "real",
    cost: 3,
    damage: null,
    ability:
      "Cuando entra en juego, puedes desterrar hasta dos cartas de cualquier Cementerio. El portador gana 1 a la fuerza por cada Arma y Aliado Sir en tu destierro.",
    flavour:
      "Se dice que el Martillo de Galehaut fue forjado en las fraguas de una fortaleza costera que miraba al Atlántico, donde las olas golpeaban la piedra como yunques.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Sir",
    editionLabel: "Colección Racial Caballero 2026 (CRPB26)",
    imageUrl: "/assets/cards/crpb26/12-martillo-de-galehaut.jpg",
  },

  // =========================================================================
  // ESPADA SAGRADA — DRAGÓN (CRPB26)
  // =========================================================================
  {
    code: "CRPB26-19",
    name: "Draco Águila",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    raritySlug: "real",
    cost: 1,
    damage: 1,
    ability:
      "Puedes tener más de 3 Draco Águila en tu Mazo Castillo (máximo 6 copias por comunicado oficial TAR/DAR). Imbloqueable. Cuando entra en juego, tu oponente bota 1 carta por cada Draco Águila que controles.",
    flavour:
      "Una inocente criatura que vive en los ríos de agua clara cazando salmones para vivir, su poder radica en su indiferencia a todo lo humano.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    specialMaxCopies: 6,
    subtypes: "Draco",
    editionLabel: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/asdadsadad.png",
  },
  {
    code: "CRPB26-20",
    name: "Dragón del Agua",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    raritySlug: "real",
    cost: 5,
    damage: 5,
    ability:
      "Imbloqueable. Mientras este Aliado esté en juego, tus demás Aliados de raza Dragón no pueden ser afectados por Talismanes oponentes.",
    flavour:
      "Un acertijo, adivina y vivirás, de lo contrario serás alimento para la criatura más astuta de todo el reino.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/qweqwq.png",
  },
  {
    code: "CRPB26-21",
    name: "Draco de Inverness",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    raritySlug: "real",
    cost: 1,
    damage: 1,
    ability:
      "Puede atacar cuando entra en juego. Cuando es declarado atacante, si controlas 3 o más Aliados de raza Dragón, este Aliado gana 2 a la fuerza hasta la Fase Final.",
    flavour:
      "Guardián del estuario del río Ness y protector invisible de la fortaleza, se decía que no volaba por los cielos. En cambio, se deslizaba como un río de escamas, silencioso y continuo, avanzando entre la niebla.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Draco",
    editionLabel: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/dgdfgdf.png",
  },
  {
    code: "CRPB26-22",
    name: "Y Ddraig Ddall",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    raritySlug: "real",
    cost: 2,
    damage: 2,
    ability:
      "Cuando entra en juego, si controlas 2 o más Aliados de raza Dragón, puedes barajar un Aliado de raza Dragón de tu Mano para buscar un Aliado de raza Dragón en tu Mazo Castillo y ponerlo en tu Mano.",
    flavour:
      "El Dragón Ciego, es una antigua criatura de leyenda, habitante de una isla perdida en mares brumosos. Percibe el mundo a través de vibraciones en el aire y ecos en el agua.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/dfggdfgdfd.png",
  },
  {
    code: "CRPB26-23",
    name: "Nathair-Teine",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    raritySlug: "real",
    cost: 2,
    damage: 2,
    ability:
      "Puede atacar cuando entra en juego. Cuando es declarado atacante, puedes elegir un Aliado de raza Dragón de coste 1 o menos en tu Cementerio y jugarlo sin pagar su coste en tu Línea de Ataque como un Aliado declarado atacante. En tu Fase Final, ese Aliado debe ser destruido.",
    flavour:
      "Una criatura legendaria de las costas escocesas e irlandesas, temida por marineros y pescadores.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Draco",
    editionLabel: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/sdfsfsfsfdsfs.png",
  },
  {
    code: "CRPB26-24",
    name: "Espina de Serpiente",
    editionSlug: "espada-sagrada",
    typeSlug: "oro",
    raceSlug: "noraza",
    raritySlug: "oro",
    cost: null,
    damage: null,
    ability:
      "Cuando entra en juego, puedes elegir un Aliado oponente para que pierda 1 a la fuerza permanentemente. Puedes barajar este Oro en tu Mazo Castillo para que un Aliado oponente pierda 1 a la fuerza hasta la Fase Final.",
    flavour:
      "Forjada a partir de la vértebra central de un wurm anciano, abatido siglos atrás por un héroe cuyo nombre se perdió en la bruma.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Dragón 2026 (CRPB26)",
    imageUrl: "/assets/cards/crpb26/24-espina-de-serpiente.jpg",
  },

  // =========================================================================
  // ESPADA SAGRADA — FAERIE (CRPB26)
  // =========================================================================
  {
    code: "CRPB26-31",
    name: "Oberón",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "faerie",
    raritySlug: "real",
    cost: 4,
    damage: 3,
    ability:
      "Sólo puedes tener un Oberón en juego. Cuando entra en juego, puedes barajar una carta en juego que no sea Oro. Una vez por turno, puedes pagar 1 Oro o destruir este u otro Aliado que controles para robar 2 cartas. Luego, descarta 1 carta de tu Mano.",
    flavour:
      "Lejos, en el sur, un rey ve cómo muere su reino... Oberón, rey de encantos, canciones y leyendas, tan solo quiere volver a su trono de cristal... lejos de dragones y humanos, lejos de violencia y destrucción.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Faerie 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/dfgdfgf.png",
  },
  {
    code: "CRPB26-33",
    name: "Goblin Berserker",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "faerie",
    raritySlug: "real",
    cost: 4,
    damage: 4,
    ability:
      "Puede atacar cuando entra en juego. Cuando entra en juego, puedes desterrar cualquier cantidad de cartas Goblin de tu Cementerio. Por cada carta desterrada, este Aliado gana 1 a la fuerza hasta la Fase Final.",
    flavour:
      "Pequeño en estatura, desmedido en furia; alimenta su embestida con el caos de los suyos.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Goblin",
    editionLabel: "Colección Racial Faerie 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/erwrq.png",
  },
  {
    code: "CRPB26-34",
    name: "Jared el Mago",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "faerie",
    raritySlug: "real",
    cost: 3,
    damage: 2,
    ability:
      "Sólo puedes tener un Jared el Mago en juego. Una vez por turno, cuando juegues un Talismán, puedes barajar un Aliado oponente de coste igual o menor al Talismán jugado.",
    flavour:
      "Tejedor de ilusiones en los claros ocultos del bosque, convierte cada conjuro en una trampa.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Faerie 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/gfdshgfdsfds.png",
  },
  {
    code: "CRPB26-35",
    name: "Fiodhain",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "faerie",
    raritySlug: "real",
    cost: 2,
    damage: 2,
    ability:
      "Cuando entra en juego, puedes elegir un Aliado de tu Cementerio. Este Aliado tiene todas las habilidades de ese Aliado por el resto del juego.",
    flavour:
      "Espíritu cambiante del bosque antiguo, capaz de adoptar el eco de cualquier leyenda caída.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Faerie 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/11/gfdsatrewqgfwq.png",
  },
  {
    code: "CRPB26-36",
    name: "Fruto Fiodhain",
    editionSlug: "espada-sagrada",
    typeSlug: "oro",
    raceSlug: "noraza",
    raritySlug: "oro",
    cost: null,
    damage: null,
    ability:
      "Una vez por turno, cuando juegues un Talismán, puedes mirar las dos primeras cartas de tu Mazo Castillo y dejar cada una de ellas en la parte superior o inferior de tu Mazo Castillo. Sólo puedes activar un Fruto Fiodhain por turno.",
    flavour:
      "Otorga dones misteriosos: algunos afirman que concede visiones del pasado y del futuro, otros que refuerza la voluntad o sana heridas del espíritu.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Faerie 2026 (CRPB26)",
    imageUrl: "/assets/cards/crpb26/36-fruto-fiodhain.jpg",
  },

  // =========================================================================
  // HELÉNICA — HÉROE (CRPB26)
  // =========================================================================
  {
    code: "CRPB26-43",
    name: "Atalanta, la Amazona",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "heroe",
    raritySlug: "real",
    cost: 4,
    damage: 4,
    ability:
      "Puede atacar cuando entra en juego. Si controlas 1 o más Armas, este Aliado es Indestructible. Cuando entra en juego, puedes jugar un Arma de tu Mano sin pagar su coste.",
    flavour:
      "Más veloz que cualquier mortal y letal con cada arma que empuña.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Amazona",
    editionLabel: "Colección Racial Héroe 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/43-Atalanta-la-Amazona-1.png",
  },
  {
    code: "CRPB26-44",
    name: "Amazonas Guerreras",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "heroe",
    raritySlug: "real",
    cost: 2,
    damage: 3,
    ability:
      "Puede atacar cuando entra en juego. Si controlas 2 o más Aliados Amazona, puedes jugar este Aliado de tu Mano sin pagar su coste.",
    flavour:
      "Poderosas guerreras, protectoras de la feminidad. Tan solo ellas conocen los secretos de Hera.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Amazona",
    editionLabel: "Colección Racial Héroe 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/44-Amazonas-Guerreras.png",
  },
  {
    code: "CRPB26-45",
    name: "Telestris, la Amazona",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "heroe",
    raritySlug: "real",
    cost: 3,
    damage: 3,
    ability:
      "Puede atacar cuando entra en juego. En tu Fase de Vigilia, una vez por turno, puedes buscar una carta Amazona o una Reina Hipólita en tu Mazo Castillo y ponerlo en tu Mano. Tus Aliados Amazona y Reina Hipólita ganan 1 a la fuerza.",
    flavour:
      "Capitana indomable cuyas órdenes reúnen a las guerreras más temidas de la Hélade.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Amazona",
    editionLabel: "Colección Racial Héroe 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/45-Telestris-la-Amazona.png",
  },
  {
    code: "CRPB26-46",
    name: "Anfiarao",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "heroe",
    raritySlug: "real",
    cost: 4,
    damage: 4,
    ability:
      "Cuando entra en juego, puedes mirar las 3 primeras cartas de tu Mazo Castillo y jugar un Aliado de Coste 3 o menos de ahí sin pagar su coste. Luego, debes dejar las otras cartas en la parte inferior de tu Mazo Castillo en cualquier orden.",
    flavour:
      "Adivino y guerrero de Argos que marchó a la batalla conociendo su propio destino.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Héroe 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/46-Anfiarao.png",
  },
  {
    code: "CRPB26-47",
    name: "Pélope",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "heroe",
    raritySlug: "real",
    cost: 2,
    damage: 2,
    ability:
      "Puede atacar cuando entra en juego. Si controlas 2 o más Aliados de raza Héroe, este Aliado gana 1 a la fuerza y es Indestructible. En tu Fase Final, puedes agrupar este Aliado.",
    flavour:
      "Vencedor de la carrera de carros de Pisa y fundador de linajes legendarios.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Héroe 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/47-Pelope.png",
  },
  {
    code: "CRPB26-48",
    name: "Harma",
    editionSlug: "helenica",
    typeSlug: "arma",
    raceSlug: "noraza",
    raritySlug: "real",
    cost: 2,
    damage: null,
    ability:
      "El portador gana 2 a la fuerza. Cuando entra en juego, puedes barajar hasta 2 cartas de tu Cementerio en tu Mazo Castillo. Luego, puedes robar 1 carta.",
    flavour:
      "El carro de guerra y de competición por excelencia. Ligero y veloz, estaba diseñado para ser tirado normalmente por dos caballos.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Héroe 2026 (CRPB26)",
    imageUrl: "/assets/cards/crpb26/48-harma.jpg",
  },

  // =========================================================================
  // HELÉNICA — OLÍMPICO (CRPB26)
  // =========================================================================
  {
    code: "CRPB26-55",
    name: "Musa Calíope",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "olimpico",
    raritySlug: "real",
    cost: 1,
    damage: 1,
    ability:
      "Cuando un Oro entre en juego bajo tu control, tu oponente bota 1 carta. Cuando una carta Musa entre o salga del juego, tu oponente bota 1 carta.",
    flavour:
      "Amor de mi alma, tus canciones guían mi fría vida.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Musa",
    editionLabel: "Colección Racial Olímpico 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/55-Musa-Caliope-1.png",
  },
  {
    code: "CRPB26-56",
    name: "Las Musas",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "olimpico",
    raritySlug: "real",
    cost: 2,
    damage: 3,
    ability:
      "Cuando entra en juego, puedes buscar una carta Musa en tu Mazo Castillo o Cementerio y ponerla en tu Mano. Los Talismanes oponentes que hagan objetivo a tus Aliados Musa cuestan 1 Oro adicional.",
    flavour:
      "Hijas de la memoria que inspiran la épica y deshacen los conjuros enemigos.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Musa",
    editionLabel: "Colección Racial Olímpico 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/56-Las-Musas-1.png",
  },
  {
    code: "CRPB26-57",
    name: "Musa Urania",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "olimpico",
    raritySlug: "real",
    cost: 2,
    damage: 2,
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes pagar 1 Oro para mirar las 3 primeras cartas de tu Mazo Castillo, pon una carta que no sea Aliado o todos los Aliados Musa en tu Mano y baraja el resto.",
    flavour:
      "Musa de la astronomía, lee el curso de los astros para anticipar el triunfo.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Musa",
    editionLabel: "Colección Racial Olímpico 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/57-Musa-Urania-1.png",
  },
  {
    code: "CRPB26-58",
    name: "Enialio",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "olimpico",
    raritySlug: "real",
    cost: 2,
    damage: 2,
    ability:
      "Puede atacar cuando entra en juego. Una vez por turno, puedes pagar 1 Oro para mover un Aliado oponente de la Línea de Ataque a la Línea de Defensa.",
    flavour:
      "Divinidad del fragor de la batalla, domina el avance y el retroceso de las filas.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Olímpico 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/58-Enialio.png",
  },
  {
    code: "CRPB26-59",
    name: "Men",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "olimpico",
    raritySlug: "real",
    cost: 6,
    damage: 3,
    ability:
      "Sólo puedes tener un Men en juego. Cuando entra en juego, puedes elegir un Aliado de tu Cementerio y jugarlo sin pagar su coste. Luego, bota tantas cartas como coste tenga ese Aliado.",
    flavour:
      "Señor lunar de los ciclos y la noche, convoca de vuelta a los caídos.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Olímpico 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/59-Men.png",
  },
  {
    code: "CRPB26-60",
    name: "Caminar las Estrellas",
    editionSlug: "helenica",
    typeSlug: "talisman",
    raceSlug: "noraza",
    raritySlug: "real",
    cost: 2,
    damage: null,
    ability:
      "Busca 2 cartas en tu Mazo Castillo con distinto nombre y muéstralas a tu oponente. Tu oponente elige una de ellas y la pone en tu Mano, y la otra ponla en tu Cementerio.",
    flavour:
      "Camina entre las constelaciones como si fueran islas encendidas en un mar oscuro. Sus pies apenas tocan la trama luminosa del cielo, y cada paso despierta un coro mudo de estrellas.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Olímpico 2026 (CRPB26)",
    imageUrl: "/assets/cards/crpb26/60-caminar-las-estrellas.jpg",
  },

  // =========================================================================
  // HELÉNICA — TITÁN (CRPB26)
  // =========================================================================
  {
    code: "CRPB26-67",
    name: "Tea",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "titan",
    raritySlug: "real",
    cost: 3,
    damage: 2,
    ability:
      "Una vez por turno, puedes pagar 2 de Oro o desterrar un Aliado de tu Cementerio para que un Aliado en juego tenga fuerza 0 y no pueda recibir modificadores de fuerza hasta la Fase Final.",
    flavour:
      "Titánide de la vista y del resplandor celeste, apaga la fuerza de quienes osan desafiarla.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Titán 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/67-Tea-1.png",
  },
  {
    code: "CRPB26-68",
    name: "Talos",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "titan",
    raritySlug: "real",
    cost: 2,
    damage: 3,
    ability:
      "Mientras controles otro Titán, este Aliado es Indesterrable. Cuando sea destruido, puedes desterrar un Aliado de tu Cementerio para ponerlo en tu Mano.",
    flavour:
      "El poderoso autómata guarda dentro de sí la capacidad de vivir y morir, casi como un humano.",
    isRework: true,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Titán 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/68-Talos.png",
  },
  {
    code: "CRPB26-69",
    name: "Minotauro del Hades",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "titan",
    raritySlug: "real",
    cost: 3,
    damage: 3,
    ability:
      "Indesterrable. Si controlas otro Aliado Minotauro, este Aliado puede atacar cuando entra en juego. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes desterrar una carta de tu Cementerio y pagar 2 Oros para jugarlo sin pagar su coste.",
    flavour:
      "Bestia surgida de las profundidades del inframundo, regresa una y otra vez al laberinto de la guerra.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Minotauro",
    editionLabel: "Colección Racial Titán 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/69-Minotauro-del-Hades-1.png",
  },
  {
    code: "CRPB26-70",
    name: "Aqueloo",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "titan",
    raritySlug: "real",
    cost: 1,
    damage: 1,
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes desterrar una carta de tu Cementerio para barajar una carta de tu Cementerio en tu Mazo Castillo.",
    flavour:
      "El mayor de los dioses fluviales, hace fluir de nuevo lo que parecía perdido.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Titán 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/70-Aqueloo.png",
  },
  {
    code: "CRPB26-71",
    name: "Taumante",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "titan",
    raritySlug: "real",
    cost: 4,
    damage: 4,
    ability:
      "En cada Fase de Agrupación, puedes elegir entre barajar una carta de tu Cementerio en tu Mazo Castillo, desterrar una carta de un Cementerio, o robar 1 carta.",
    flavour:
      "Deidad primordial de las maravillas del mar, gobierna mareas de sabiduría y olvido.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Titán 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/71-Taumante.png",
  },
  {
    code: "CRPB26-72",
    name: "Cornucopia de Aqueloo",
    editionSlug: "helenica",
    typeSlug: "oro",
    raceSlug: "noraza",
    raritySlug: "oro",
    cost: null,
    damage: null,
    ability:
      "Si este Oro está en tu Reserva de Oros o en tu Zona de Oro Pagado, puedes poner este Oro en la parte inferior de tu Mazo Castillo para subir un Oro, que no sea Cornucopia de Aqueloo, de tu Cementerio a tu Mano.",
    flavour:
      "La Cornucopia de Aqueloo nace cuando Heracles quiebra su cuerno: símbolo de ríos fértiles, abundancia concedida y poder domado por la forma humana.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Colección Racial Titán 2026 (CRPB26)",
    imageUrl: "/assets/cards/crpb26/72-cornucopia-de-aqueloo.jpg",
  },

  // =========================================================================
  // BUY A BOX CRPB26 (145/144 – 150/144) & PROMO TOP 8 NOVIEMBRE 2026
  // =========================================================================
  {
    code: "CRPB26-145",
    name: "Reynard el Zorro",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "caballero",
    raritySlug: "promo",
    cost: 2,
    damage: 2,
    ability:
      "Imbloqueable. Puedes pagar 1 Oro y destruir este u otro Aliado que controles para robar 1 carta. Cuando sale del juego, destruye un Aliado oponente de coste 2 o menos.",
    flavour:
      "Tejía engaños con la gracia de un poeta. Ni espadas ni mentiras pudieron atraparlo. Burló a bestias y monarcas, su leyenda, hecha de astucia y palabra, jamás fue encadenada.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Buy a Box Colección Racial 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/CRPB26_145.png",
  },
  {
    code: "CRPB26-146",
    name: "Lady Calvaur",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "dragon",
    raritySlug: "legendaria",
    cost: 7,
    damage: 7,
    ability:
      "Imbloqueable. Cuando entra en juego, destierra hasta dos cartas oponentes en juego que no sean Oros. En tu Fase de Vigilia, si este Aliado está en tu Cementerio, puedes destruir un Aliado de raza Dragón que controles para ponerlo en tu Mano.",
    flavour:
      "La semidragón de ojos ígneos, reinaba sobre torres calcinadas y corazones rotos. Su aliento era fuego, pero más ardían sus palabras.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Buy a Box Colección Racial 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/CRPB26_146.png",
  },
  {
    code: "CRPB26-147",
    name: "Isengrim el Lobo",
    editionSlug: "espada-sagrada",
    typeSlug: "aliado",
    raceSlug: "faerie",
    raritySlug: "promo",
    cost: 2,
    damage: 2,
    ability:
      "Cuando entra en juego, puedes buscar un Aliado de raza Faerie de coste 4 o más en tu Mazo Castillo y ponerlo en tu Mano. Cuando sale del juego, puedes barajar 3 cartas de tu Cementerio en tu Mazo Castillo.",
    flavour:
      "El señor de la furia. En su mirada ardía el rencor antiguo de los humillados. Su rugido no pedía justicia: la imponía con colmillo y hierro.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Buy a Box Colección Racial 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/CRPB26_147.png",
  },
  {
    code: "CRPB26-148",
    name: "Lycos de Atenas",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "heroe",
    raritySlug: "promo",
    cost: 2,
    damage: 3,
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes pagar 1 Oro para que este u otro Aliado que controles gane 1 a la fuerza y sea Imbloqueable hasta la Fase Final.",
    flavour:
      "No fue esclavo de mitos ni leyes: fundó su escuela en el borde del bosque, donde la razón y el instinto se abrazaban sin pudor.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Buy a Box Colección Racial 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/CRPB26_148.png",
  },
  {
    code: "CRPB26-149",
    name: "Sosipolis",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "olimpico",
    raritySlug: "promo",
    cost: 3,
    damage: 2,
    ability:
      "Cuando entra en juego, puedes buscar un Aliado de raza Olímpico en tu Mazo Castillo y ponerlo en tu Mano. En tu Fase final, si controlas 3 o más Aliados de raza Olímpico, tu oponente bota 2 cartas.",
    flavour:
      "Tomó forma de dragón para salvar su ciudad. Cuando los enemigos cruzaron el río, ardieron. Desde entonces, reposa como dios, guardián de la polis.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Buy a Box Colección Racial 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/CRPB26_149.png",
  },
  {
    code: "CRPB26-150",
    name: "Damarchus",
    editionSlug: "helenica",
    typeSlug: "aliado",
    raceSlug: "titan",
    raritySlug: "promo",
    cost: 3,
    damage: 3,
    ability:
      "Una vez por turno, puedes botar una carta de tu Mazo Castillo para que este u otro Aliado en juego gane 2 a la fuerza hasta la Fase Final.",
    flavour:
      "Campeón de Olimpia, probó carne sagrada en el monte Liceo. Zeus lo convirtió en lobo. Nueve años erró salvaje. Volvió hombre, pero nunca del todo. La gloria tenía colmillos.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    editionLabel: "Buy a Box Colección Racial 2026 (CRPB26)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/CRPB26_150.png",
  },
  {
    code: "LPB4-334",
    name: "Joya de Dragón",
    editionSlug: "espada-sagrada",
    typeSlug: "oro",
    raceSlug: "noraza",
    raritySlug: "promo",
    cost: null,
    damage: null,
    ability:
      "En respuesta a tu Fase de Agrupación, si este Oro está en tu Cementerio y controlas uno o más Aliados Draco, puedes botar 2 cartas de tu Mazo Castillo para poner este Oro en tu Mano. Sólo puedes disparar una Joya de Dragón por turno.",
    flavour:
      "No es una piedra cualquiera, es fuego inmortal cristalizado, en cuyo interior duerme la memoria de un dragón.",
    isRework: false,
    isUnique: false,
    isOroInicial: false,
    subtypes: "Draco",
    editionLabel: "Torneo Lanzamiento PB Nov 2026 (LPB4 334/320)",
    imageUrl: "https://blog.myl.cl/wp-content/uploads/2026/10/Joya-de-Dragon.png",
  },
];
