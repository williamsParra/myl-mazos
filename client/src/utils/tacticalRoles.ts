import type { CardDTO, DeckCardEntry, FunctionalRole } from "../types/myl";

/**
 * Utilidades puras de roles tácticos para el editor de mazos.
 * Cada carta se clasifica en un ÚNICO rol principal, de modo que los conteos
 * por sección sumen exactamente el total de cartas del mazo.
 */

export type TacticalRoleKey =
  | "ramp_gold"
  | "negate_control"
  | "removal"
  | "draw_tutor"
  | "graveyard_engine"
  | "threats_aggro"
  | "support_other";

export interface TacticalRoleSection {
  key: TacticalRoleKey;
  label: string;
  shortLabel: string;
  description: string;
}

export interface TacticalRoleGroup extends TacticalRoleSection {
  /** Copias totales de la sección (suma de quantities). */
  count: number;
  items: DeckCardEntry[];
}

export const TACTICAL_ROLE_SECTIONS: readonly TacticalRoleSection[] = [
  {
    key: "ramp_gold",
    label: "Aceleración y Oros",
    shortLabel: "Oros",
    description: "Oros y cartas que generan oro para adelantar tus jugadas.",
  },
  {
    key: "negate_control",
    label: "Anulación y Control",
    shortLabel: "Control",
    description: "Anulan aliados o habilidades y protegen tus cartas.",
  },
  {
    key: "removal",
    label: "Remoción",
    shortLabel: "Remoción",
    description: "Destruyen, destierran, devuelven o debilitan amenazas rivales.",
  },
  {
    key: "draw_tutor",
    label: "Robo y Búsqueda",
    shortLabel: "Robo",
    description: "Roban cartas, buscan en el mazo o reciclan recursos.",
  },
  {
    key: "graveyard_engine",
    label: "Motor de Cementerio",
    shortLabel: "Cementerio",
    description: "Aprovechan el cementerio, los sacrificios y las salidas del juego.",
  },
  {
    key: "threats_aggro",
    label: "Amenazas y Agresión",
    shortLabel: "Amenazas",
    description: "Aliados y armas que presionan al rival y marcan el ritmo.",
  },
  {
    key: "support_other",
    label: "Soporte y Otros",
    shortLabel: "Soporte",
    description: "Apoyo táctico sin un rol dominante.",
  },
];

/** Roles funcionales que asignan cada rol táctico, en orden de prioridad. */
const ROLE_PRIORITY: ReadonlyArray<{
  key: TacticalRoleKey;
  roles: readonly FunctionalRole[];
}> = [
  { key: "ramp_gold", roles: ["gold_ramp"] },
  { key: "negate_control", roles: ["negate_cancel", "protection"] },
  { key: "removal", roles: ["destroy", "exile", "bounce_shuffle", "debuff"] },
  { key: "draw_tutor", roles: ["draw", "tutor", "recycle_deck"] },
  {
    key: "graveyard_engine",
    roles: ["graveyard_recursion", "sacrifice_outlet", "leave_trigger", "self_mill_discard"],
  },
  { key: "threats_aggro", roles: ["haste_aggro", "evasion_unblockable", "buff", "mill_opponent"] },
];

export function classifyCardTacticalRole(card: CardDTO): TacticalRoleKey {
  if (card.typeSlug === "oro") return "ramp_gold";

  const roles = card.semantics?.roles ?? [];
  for (const tier of ROLE_PRIORITY) {
    if (tier.roles.some((role) => roles.includes(role))) return tier.key;
  }

  if (card.typeSlug === "aliado" || card.typeSlug === "arma") return "threats_aggro";
  return "support_other";
}

function compareEntriesByCostAndName(a: DeckCardEntry, b: DeckCardEntry): number {
  return (
    (a.card.cost ?? -1) - (b.card.cost ?? -1) ||
    a.card.name.localeCompare(b.card.name) ||
    a.card.id - b.card.id
  );
}

export function groupDeckByTacticalRole(entries: DeckCardEntry[]): TacticalRoleGroup[] {
  const active = entries.filter((entry) => entry.quantity > 0);
  const groups: TacticalRoleGroup[] = [];

  for (const section of TACTICAL_ROLE_SECTIONS) {
    const items = active
      .filter((entry) => classifyCardTacticalRole(entry.card) === section.key)
      .sort(compareEntriesByCostAndName);
    if (items.length === 0) continue;

    groups.push({
      ...section,
      count: items.reduce((total, entry) => total + entry.quantity, 0),
      items,
    });
  }

  return groups;
}
