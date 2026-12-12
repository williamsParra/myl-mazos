/**
 * Suplemento oficial de habilidades transcritas palabra por palabra desde los Oráculos
 * oficiales de Mitos y Leyendas (blog.myl.cl) e imágenes oficiales 2024–2026 para las 54 cartas
 * modernas cuya columna "Habilidad" en ElMeta figuraba vacía/NaN:
 *   - Toolkit Primer Bloque 2026 (oraculo_toolkit_2026.pdf)
 *   - Lootbox Primer Bloque 2025 + Promos Exclusivas (oraculo_lootbox_2025.pdf)
 *   - Colmillos de Avalón & Colmillos del Inframundo (oraculo_colmillos_2025.pdf)
 *   - Campaña Toolkit PB / Aniversario Ra / Kit de Batalla de Ra / Lootbox PB 2024
 */

export interface MissingAbilityPatch {
  /** Nombre oficial normalizado/con tildes correctas */
  canonicalName?: string;
  /** Texto exacto de la caja de habilidad */
  ability: string;
  /** Marca explícita de carta Única si la caja contiene "Única." */
  isUnique?: boolean;
  /** Subtipos adicionales (Draco, Minotauro, Sidhe, etc.) */
  subtypes?: string;
}

/**
 * Claves normalizadas mediante `normalizeBanlistKey`.
 */
export const MISSING_ABILITIES_2025_2026: Record<string, MissingAbilityPatch> = {
  // =========================================================================
  // TOOLKIT PRIMER BLOQUE 2026
  // =========================================================================
  "desafiar a arturo": {
    canonicalName: "Desafiar a Arturo",
    ability:
      "Única. Cancela la habilidad de un Aliado en juego. Luego, puedes barajar una carta de tu Cementerio en tu Mazo Castillo.",
    isUnique: true,
  },
  galatine: {
    canonicalName: "Galatine",
    ability:
      "El portador gana 2 a la fuerza. Cuando entra en juego, puedes elegir un Aliado oponente de coste 4 o menos y ponerlo en la parte inferior del Mazo Castillo de su dueño.",
  },
  "cinturon de lady ann": {
    canonicalName: "Cinturón de Lady Ann",
    ability:
      "Si este Oro está en tu Reserva de Oros, las cartas de los Cementerios no pueden ser desterradas.",
  },
  "robar el vellocino": {
    canonicalName: "Robar el Vellocino",
    ability:
      "Si controlas menos Aliados que tu oponente, este Talismán no puede ser anulado. Elige una carta de coste 4 o menos en juego que no sea Oro para que pierda su habilidad y sea destruida.",
  },
  "carro de medea": {
    canonicalName: "Carro de Medea",
    ability:
      "El portador gana 1 a la fuerza. Cuando entra en juego, puedes elegir entre desterrar una carta oponente en juego de coste 2 o menos o desterrar una carta de cualquier Cementerio.",
  },
  "diente de la bestia": {
    canonicalName: "Diente de la Bestia",
    ability:
      "Si este Oro está en tu Reserva de Oros, puedes barajarlo en tu Mazo Castillo para que un Aliado oponente pierda su habilidad y 2 a la Fuerza hasta la Fase Final.",
  },
  "magia amatista": {
    canonicalName: "Magia Amatista",
    ability:
      "Busca un Aliado en el Mazo Castillo oponente y destiérralo. Luego, puedes destruir un Aliado en juego con el mismo nombre. Si lo haces, puedes robar una carta.",
  },
  "loch lein": {
    canonicalName: "Loch Lein",
    ability:
      "Sólo puedes tener un Loch Lein en juego. Mientras este Tótem esté en juego, una vez por turno, cuando un Aliado entra en juego bajo tu control, tu oponente debe elegir entre descartar una carta de su Mano o botar 2 cartas.",
  },
  "torc fianna": {
    canonicalName: "Torc Fianna",
    ability:
      "Sólo puedes tener un Torc Fianna en juego. Si este Oro está en tu Reserva de Oros, los Aliados que controles en tu Línea de Ataque ganan 1 a la fuerza.",
  },
  "nombre de ra": {
    canonicalName: "Nombre de Ra",
    ability: "Prevén que una carta que controles sea puesta o barajada en tu Mazo Castillo.",
  },
  "nudo de isis": {
    canonicalName: "Nudo de Isis",
    ability:
      "Si este Oro está en tu Reserva de Oros, los jugadores no pueden barajar cartas de su Cementerio en su Mazo Castillo. Una vez por turno, tu oponente puede pagar 2 Oros o botar 3 cartas para que este Oro y todas sus copias en juego pierdan su habilidad hasta la Fase Final.",
  },

  // =========================================================================
  // LOOTBOX PRIMER BLOQUE 2025 + PROMOS EXCLUSIVAS PB
  // =========================================================================
  melchor: {
    canonicalName: "Melchor",
    ability:
      "Cuando entra en juego, puedes buscar un Arma en tu Mazo Castillo y ponerla en tu Cementerio. Si lo haces, puedes robar 1 carta.",
  },
  gaspar: {
    canonicalName: "Gaspar",
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes elegir entre barajar una carta de tu Cementerio en tu Mazo Castillo o 2 Aliados de raza Dragón de tu Cementerio en tu Mazo Castillo.",
  },
  baltasar: {
    canonicalName: "Baltasar",
    ability:
      "Sólo puedes tener un Baltasar en juego. Imbloqueable. Una vez por turno, puedes desterrar un Aliado de raza Faerie que controles para cancelar la habilidad de una carta oponente en juego que no sea Oro.",
  },
  "estrella de belen": {
    canonicalName: "Estrella de Belén",
    ability:
      "Cuando entra en juego, puedes mostrar las 3 primeras cartas de tu Mazo Castillo. Si entre esas cartas hay un Oro, puedes ponerlo en tu Mano. Luego, baraja las demás cartas en tu Mazo Castillo.",
  },
  "epicuro de samos": {
    canonicalName: "Epicuro de Samos",
    ability:
      "Sólo puedes tener un Epicuro de Samos en juego. En tu Fase de Vigilia, una vez por turno, puedes subir un Aliado que controles a la Mano de su dueño para que tu oponente bote 3 cartas.",
  },
  comus: {
    canonicalName: "Comus",
    ability:
      "Cuando entra en juego, puedes poner un Aliado o Tótem de coste 3 o menos de tu Cementerio en la parte superior de tu Mazo Castillo.",
  },
  dione: {
    canonicalName: "Dione",
    ability: "Cuando entra en juego, puedes desterrar una carta de tu Cementerio para robar 1 carta.",
  },
  "vino de la eternidad": {
    canonicalName: "Vino de la Eternidad",
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes desterrar este Oro de tu Reserva y pagar 2 Oros para poner un Talismán de coste 3 o menos de tu Cementerio en tu Mano.",
  },
  "san patricio": {
    canonicalName: "San Patricio",
    ability:
      "Puede atacar cuando entra en juego. Cuando este Aliado sea movido de tu Línea de Defensa a tu Línea de Ataque por un efecto o una habilidad de una carta que controles, puedes destruir un Aliado oponente de fuerza 3 o menos.",
  },
  gancanagh: {
    canonicalName: "Gancanagh",
    ability:
      "Imbloqueable. Cuando entra en juego o sea descartado de tu Mano, puedes buscar una copia de esta carta en tu Mazo Castillo y ponerla en tu Mano.",
  },
  oillipheist: {
    canonicalName: "Oillipheist",
    ability:
      "Imbloqueable. Cuando entra en juego, mira las primeras 3 cartas del Mazo Castillo oponente. Elige una de esas cartas y destiérrala. Luego, tu oponente baraja su Mazo Castillo.",
  },
  "cerveza verde": {
    canonicalName: "Cerveza Verde",
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes pagar este y otro Oro que controles para que tu oponente destierre la primera carta de su Mazo Castillo.",
  },
  renpet: {
    canonicalName: "Renpet",
    ability:
      "Cuando entre o salga del juego, puedes mirar las 2 primeras cartas de tu Mazo Castillo, pon una en tu Mano y la otra en la parte inferior de tu Mazo Castillo.",
  },
  "ramses ix": {
    canonicalName: "Ramsés IX",
    ability:
      "Cuando es declarado atacante, cada jugador bota 1 carta. Si entre esas cartas hay un Oro o un Aliado, tu oponente bota 2 cartas adicionales.",
  },
  amenhotep: {
    canonicalName: "Amenhotep",
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes generar 1 Oro para jugar Tótem o para Aliados de raza Sacerdote.",
  },
  "wep renpet": {
    canonicalName: "Wep Renpet",
    ability: "Cuando entra en juego, si controlas uno o más Tótem, puedes robar una carta.",
  },
  "draco putrido": {
    canonicalName: "Draco Pútrido",
    ability:
      "Puede atacar cuando entra en juego. Cuando salga del juego, puedes desterrar un Aliado oponente de coste 4 o menos.",
    subtypes: "Draco",
  },
  "asterion el minotauro": {
    canonicalName: "Asterión el Minotauro",
    ability:
      "Sólo puedes tener un Asterión el Minotauro en juego. Indesterrable. Tus Aliados Minotauro ganan 1 a la fuerza.",
    subtypes: "Minotauro",
  },
  "uaisle sidhe": {
    canonicalName: "Uaisle Sidhe",
    ability:
      "Si controlas 2 o más cartas Sidhe este Aliado es Imbloqueable. Una vez por turno, si descartaste 1 o más cartas este turno, este Aliado gana 1 a la fuerza hasta la Fase Final.",
  },
  "guerrero ptolemaico": {
    canonicalName: "Guerrero Ptolemaico",
    ability:
      "Imbloqueable. Cuando entra en juego, puedes buscar un Aliado Guerrero o un Arma en tu Mazo Castillo y ponerlo en tu Mano.",
  },

  // =========================================================================
  // COLMILLOS DE AVALÓN & COLMILLOS DEL INFRAMUNDO
  // =========================================================================
  "maldicion lunar": {
    canonicalName: "Maldición Lunar",
    ability:
      "Mira hasta 2 cartas al azar de la Mano de tu oponente. Si entre esas cartas hay uno o más Aliados, puedes elegir un Aliado y descartarlo. Luego, devuelve las otras cartas a la Mano de tu oponente.",
  },
  "caceria infernal": {
    canonicalName: "Cacería Infernal",
    ability:
      "En respuesta a que un Aliado que controles salga del juego por un efecto oponente, juega Cacería Infernal para buscar un Aliado de igual o menor coste en tu Mazo Castillo y ponerlo en tu Mano.",
  },
  "totem del lobo": {
    canonicalName: "Tótem del Lobo",
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes desterrar la primera carta de tu Mazo Castillo, para que un Aliado en juego gane 1 a la fuerza permanentemente.",
  },
  "vinculo del aullido": {
    canonicalName: "Vínculo del Aullido",
    ability:
      "Cuando entra en juego, puedes pagar este y otro Oro que controles para robar 2 cartas. Luego, debes descartar 1 carta de tu Mano.",
  },
  "cazar al mal": {
    canonicalName: "Cazar al Mal",
    ability:
      "Sólo puedes jugar esta carta en tu Fase de Vigilia. Baraja todos los Aliados en juego de fuerza 4 o más.",
  },
  "musica de la bestia": {
    canonicalName: "Música de la Bestia",
    ability:
      "Sólo puedes jugar este Talismán en Guerra de Talismanes. Tus Aliados ganan 1 a la fuerza hasta la Fase Final. En tu Fase Final, puedes agrupar todos tus Aliados que no fueron bloqueados este turno.",
  },
  "tearmann mac tire": {
    canonicalName: "Tearmann Mac Tire",
    ability:
      "En tu Fase de Vigilia, una vez por turno, puedes mostrar las primeras 2 cartas de tu Mazo Castillo. Si mostraste uno o más Aliados, tu oponente bota 3 cartas. Luego, baraja las cartas mostradas en tu Mazo Castillo.",
  },
  "ceangal an fhanaigh": {
    canonicalName: "Ceangal an Fhanaigh",
    ability:
      "Cuando entra en juego, puedes mover este Oro a tu Zona de Oro Pagado y pagar el coste de una carta en juego que no sea Oro para destruirla.",
  },
  lykaia: {
    canonicalName: "Lykaia",
    ability:
      "Hasta dos Aliados que controles ganan 2 a la fuerza y son Imbloqueables hasta la Fase Final. Si juegas este Talismán en el turno oponente, ganan 2 a la fuerza y son Indestructibles hasta la Fase Final.",
  },
  "lobos de zeus": {
    canonicalName: "Lobos de Zeus",
    ability: "Única. Anula una carta oponente que no sea Aliado de coste 3 o más.",
    isUnique: true,
  },
  liceo: {
    canonicalName: "Liceo",
    ability:
      "En tu Fase de Vigilia, puedes desterrar este Tótem y pagar cualquier cantidad de Oros. Luego, destruye todas las cartas en juego de coste igual a la cantidad de Oros pagados por esta habilidad.",
  },
  soteira: {
    canonicalName: "Soteira",
    ability:
      "Si este Oro está en tu Reserva de Oros, puedes desterrarlo para prevenir que un Aliado que controles sea destruido por daño de combate. Si lo haces, ese Aliado gana 1 a la fuerza permanentemente.",
  },
  "nacer de la muerte": {
    canonicalName: "Nacer de la Muerte",
    ability:
      "Sólo puedes jugar este Talismán en tu Fase de Vigilia. Busca en el Mazo Castillo oponente un Aliado y juégalo bajo tu control sin pagar su coste.",
  },
  "secretos del chacal": {
    canonicalName: "Secretos del Chacal",
    ability:
      "Cuando juegues este Talismán, destiérralo. Busca un Tótem de coste 3 o menos en tu Cementerio y juégalo sin pagar su coste.",
  },
  "qubbet el hawa": {
    canonicalName: "Qubbet el-Hawa",
    ability:
      "Sólo puedes tener un Qubbet el-Hawa en juego. En tu Fase Final, si controlas 2 o más Tótem, puedes agrupar un Oro o un Aliado que controles.",
  },
  "ib mut": {
    canonicalName: "Ib-Mut",
    ability:
      "Cuando entra en juego, cada jugador baraja una carta de su Cementerio en su Mazo Castillo. Luego, puedes mover este Oro a tu Zona de Oro pagado para robar 1 carta.",
  },

  // =========================================================================
  // ANIVERSARIO RA / KIT DE BATALLA DE RA / CAMPAÑA TOOLKIT / LOOTBOX 2024
  // =========================================================================
  "amenofis ii": {
    canonicalName: "Amenofis II",
    ability:
      "Tus Aliados de raza Faraón ganan 2 a la fuerza y son Imbloqueables. Si este Aliado porta un Arma, todos tus Aliados de raza Faraón en Línea de Ataque no pueden ser afectados por Talismanes oponentes.",
  },
  tanutamani: {
    canonicalName: "Tanutamani",
    ability:
      "Puede atacar cuando entra en juego. En tu Fase Final, si hizo daño al Mazo Castillo oponente, puedes barajar un Aliado de tu Cementerio en tu Mazo Castillo.",
  },
  merenptah: {
    canonicalName: "Merenptah",
    ability:
      "Cuando entra en juego, puedes elegir otro Aliado que controles para que sea Imbloqueable hasta la Fase Final. Si ese Aliado hace daño al Mazo Castillo oponente este turno, puedes robar una carta en tu Fase Final.",
  },
  "serpientes de irlanda": {
    canonicalName: "Serpientes de Irlanda",
    ability:
      "Imbloqueable. Cuando entra en juego, puedes mirar las 2 primeras cartas de tu Mazo Castillo. Pon una en tu Mano y la otra en tu Cementerio. Si controlas 1 o más Aliados Crom, gana 1 a la fuerza.",
  },
  "asesino de pheist": {
    canonicalName: "Asesino de Pheist",
    ability:
      "Puede atacar cuando entra en juego. Cuando sea declarado atacante, tu oponente bota 1 carta por cada Aliado en tu Línea de Ataque. Sólo puedes disparar un Asesino de Pheist por turno.",
  },
  "alberitch sidhe": {
    canonicalName: "Alberitch Sidhe",
    ability:
      "Sólo puedes tener un Alberitch Sidhe en juego. En tu Fase de Vigilia, una vez por turno, puedes robar una carta por cada Aliado Sidhe que controles.",
  },
  "mercado egipcio": {
    canonicalName: "Mercado Egipcio",
    ability: "Única. Tu oponente bota una carta por cada Oro que controle.",
    isUnique: true,
  },
};
