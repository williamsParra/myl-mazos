export interface OfficialSupplementCard {
  code: string;
  name: string;
  typeSlug: "aliado" | "talisman" | "arma" | "totem" | "oro";
  raceSlug: "caballero" | "dragon" | "faerie" | "noraza";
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
 * Cartas oficiales de la Colección Racial Dragón – Primer Bloque 2026 (CRPB26)
 * transcritas directamente desde el anuncio oficial de blog.myl.cl (Nov 2026).
 */
export const KIT_RACIAL_2026_CARDS: readonly OfficialSupplementCard[] = [
  {
    code: "CRPB26-19",
    name: "Draco Águila",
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
];
