import {
  ensureCardSemantics,
  evaluateCardPair,
  getEffectivePowerScore,
} from "./synergyEngine.js";
import type {
  CardDTO,
  CardSemantics,
  DeckCardEntry,
  DeckFormatMode,
  EngineArchetype,
  EnginePieceDTO,
  EnginePieceRole,
  MultiCardEngine,
  SynergyCategory,
} from "../types/domain.js";

interface EvaluatedEdge {
  partner: CardDTO;
  partnerSem: CardSemantics;
  category: SynergyCategory;
  score: number;
  explanation: string;
  inDeck: boolean;
}

function isLegalCandidateForFormat(
  candidate: CardDTO,
  format: DeckFormatMode,
  primaryRaceSlug: string | null,
  primaryEditionSlug: string | null,
): boolean {
  if (candidate.isBasicGold) return false;
  if (format === "racial-edicion" || format === "racial-libre") {
    if (candidate.banStatus === "banned" || candidate.maxCopies === 0) return false;
    if (primaryRaceSlug && candidate.typeSlug === "aliado" && candidate.raceSlug !== primaryRaceSlug) {
      return false;
    }
    if (format === "racial-edicion" && primaryEditionSlug && candidate.editionSlug !== primaryEditionSlug) {
      return false;
    }
  }
  return true;
}

function isCandidateRestrictedOut(sem: CardSemantics, primaryRaceSlug: string | null): boolean {
  const reqRaces = sem.restrictions?.requiredRaces ?? [];
  if (reqRaces.length > 0 && primaryRaceSlug && !reqRaces.includes(primaryRaceSlug)) {
    return true;
  }
  return false;
}

function sortEdges(edges: EvaluatedEdge[]): EvaluatedEdge[] {
  return [...edges].sort((a, b) => {
    // Priorizar ligeramente piezas ya presentes en el mazo para reflejar el motor real del usuario
    const scoreA = a.score + (a.inDeck ? 14 : 0);
    const scoreB = b.score + (b.inDeck ? 14 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    // En empate de puntaje, priorizar Oros reutilizables (ej. Tesoro de Mowa) y cartas más eficientes en coste
    const goldA = a.partner.typeSlug === "oro" ? 1 : 0;
    const goldB = b.partner.typeSlug === "oro" ? 1 : 0;
    if (goldB !== goldA) return goldB - goldA;
    const costA = a.partner.cost ?? 0;
    const costB = b.partner.cost ?? 0;
    if (costA !== costB) return costA - costB;
    return a.partner.name.localeCompare(b.partner.name);
  });
}

function collectEdgesForAnchor(
  anchor: CardDTO,
  anchorSem: CardSemantics,
  pool: Array<{ card: CardDTO; sem: CardSemantics; inDeck: boolean }>,
): EvaluatedEdge[] {
  const edges: EvaluatedEdge[] = [];
  for (const item of pool) {
    if (item.card.id === anchor.id) continue;
    // En piezas sugeridas del catálogo (no presentes en el mazo), filtrar challa de bajo poder
    if (!item.inDeck && getEffectivePowerScore(item.card, item.sem) < 48) continue;
    const ev = evaluateCardPair(anchor, anchorSem, item.card, item.sem);
    if (!ev) continue;
    edges.push({
      partner: item.card,
      partnerSem: item.sem,
      category: ev.category,
      score: ev.score,
      explanation: ev.explanation,
      inDeck: item.inDeck,
    });
  }
  return sortEdges(edges);
}

function takeDistinct(
  edges: EvaluatedEdge[],
  usedIds: Set<number>,
  maxCount: number,
  role: EnginePieceRole,
): EnginePieceDTO[] {
  const picked: EnginePieceDTO[] = [];
  for (const e of edges) {
    if (usedIds.has(e.partner.id)) continue;
    usedIds.add(e.partner.id);
    picked.push({
      card: e.partner,
      role,
      inDeck: e.inDeck,
      reason: e.explanation,
    });
    if (picked.length >= maxCount) break;
  }
  return picked;
}

function buildEnginesAroundAnchor(
  anchor: CardDTO,
  anchorSem: CardSemantics,
  anchorInDeck: boolean,
  edges: EvaluatedEdge[],
): MultiCardEngine[] {
  const built: MultiCardEngine[] = [];
  const byCat = new Map<SynergyCategory, EvaluatedEdge[]>();
  for (const e of edges) {
    const arr = byCat.get(e.category) ?? [];
    arr.push(e);
    byCat.set(e.category, arr);
  }

  const cycles = byCat.get("Ciclo Auto-Alimentado") ?? [];
  const protectAttack = byCat.get("Proteger Motor de Ataque") ?? [];
  const graveyardFuel = byCat.get("Motor de Cementerio") ?? [];
  const sacLeave = byCat.get("Sacrificio + Salida") ?? [];
  const disadvantageAdvantage = byCat.get("Desventaja → Ventaja") ?? [];
  const tutors = byCat.get("Tutor / Reanimación") ?? [];
  const ramps = byCat.get("Ramp + Finisher") ?? [];
  const combat = byCat.get("Combate y Evasión") ?? [];
  const weapons = byCat.get("Soporte Especializado") ?? [];
  const tribal = byCat.get("Sinergia Tribal / Subtipo") ?? [];

  // -------------------------------------------------------------------------
  // 1. MOTOR DE ATAQUE PROTEGIDO + CICLO (ej. Nathair-Teine + Tesoro de Mowa + Orium + Draco Águila)
  // -------------------------------------------------------------------------
  if (cycles.length >= 2 && (protectAttack.length >= 1 || combat.length >= 1)) {
    const used = new Set<number>([anchor.id]);
    const rawProt = protectAttack.length > 0 ? protectAttack : combat;
    // Priorizar Oros reutilizables (ej. Tesoro de Mowa) y evasión barata (C<=2) para proteger motores de ataque
    const protEdges = [...rawProt].sort((a, b) => {
      const bonusA = (a.inDeck ? 20 : 0) + (a.partner.typeSlug === "oro" ? 28 : (a.partner.cost ?? 3) <= 2 ? 16 : 0);
      const bonusB = (b.inDeck ? 20 : 0) + (b.partner.typeSlug === "oro" ? 28 : (b.partner.cost ?? 3) <= 2 ? 16 : 0);
      if (b.score + bonusB !== a.score + bonusA) return b.score + bonusB - (a.score + bonusA);
      return a.partner.name.localeCompare(b.partner.name);
    });
    const protPieces = takeDistinct(protEdges, used, 2, "Protección / Evasión");
    const targetPieces = takeDistinct(cycles, used, 3, "Objetivo de Ciclo");

    if (protPieces.length >= 1 && targetPieces.length >= 2) {
      const pieces: EnginePieceDTO[] = [
        {
          card: anchor,
          role: "Núcleo",
          inDeck: anchorInDeck,
          reason: `Motor central del ciclo (${anchorSem.summary}).`,
        },
        ...protPieces,
        ...targetPieces,
      ];
      const inDeckCount = pieces.filter((p) => p.inDeck).length;
      const protNames = protPieces.map((p) => p.card.name).join(" / ");
      const targetNames = targetPieces.map((p) => p.card.name).join(", ");
      const avgScore = Math.round(
        [...protEdges.slice(0, protPieces.length), ...cycles.slice(0, targetPieces.length)].reduce(
          (s, e) => s + e.score,
          0,
        ) /
          (protPieces.length + targetPieces.length),
      );

      built.push({
        id: `engine:${anchor.id}:attack-cycle`,
        title: `Motor ${anchor.name}: Ciclo Protegido`,
        archetype: "Motor de Ataque Protegido + Ciclo",
        score: Math.min(100, avgScore + 12),
        inDeckCount,
        totalPieces: pieces.length,
        anchorCardId: anchor.id,
        pieces,
        chainSteps: [
          `1. Protege a ${anchor.name} otorgándole evasión con ${protNames} para atacar sin morir bloqueado.`,
          `2. Al atacar, recicla gratis desde el Cementerio a ${targetNames} directo a Línea de Ataque.`,
          `3. Al destruirse en Fase Final, los objetivos vuelven al Cementerio y el ciclo se repite cada turno.`,
        ],
        summary: `Paquete de ${pieces.length} cartas que protege a ${anchor.name} mientras genera presión gratuita turno tras turno con ${targetNames}.`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 2. CADENA CEMENTERIO → SACRIFICIO → SALIDA (ej. Excalibur/Draco Siniestro → Lady Calvaur → Draig Ifanc/Draco Pútrido)
  // -------------------------------------------------------------------------
  if (sacLeave.length >= 1 && (graveyardFuel.length >= 1 || tutors.length >= 1 || ramps.length >= 1)) {
    const isGyExhumeAnchor = anchorSem.keywords.includes("exhumar_cementerio");
    if (isGyExhumeAnchor || graveyardFuel.length >= 1) {
      const used = new Set<number>([anchor.id]);
      const fuelPieces = takeDistinct(graveyardFuel, used, 2, "Habilitador");
      const sacPieces = takeDistinct(sacLeave, used, 2, "Sacrificio / Salida");
      const rampOrTutor = takeDistinct([...ramps, ...tutors], used, 1, "Acelerador / Tutor");

      const pieces: EnginePieceDTO[] = [
        ...fuelPieces,
        {
          card: anchor,
          role: "Núcleo",
          inDeck: anchorInDeck,
          reason: `Articula la cadena desde el Cementerio (${anchorSem.summary}).`,
        },
        ...sacPieces,
        ...rampOrTutor,
      ];

      if (pieces.length >= 3 && sacPieces.length >= 1 && (fuelPieces.length >= 1 || rampOrTutor.length >= 1)) {
        const inDeckCount = pieces.filter((p) => p.inDeck).length;
        const fuelNames = fuelPieces.map((p) => p.card.name).join(" / ");
        const sacNames = sacPieces.map((p) => p.card.name).join(" / ");
        const rampNames = rampOrTutor.map((p) => p.card.name).join(" / ");

        const steps: string[] = [];
        if (fuelPieces.length > 0) {
          steps.push(
            `1. Pon a ${anchor.name} en el Cementerio de forma controlada descartándola con ${fuelNames}.`,
          );
        }
        steps.push(
          `${steps.length + 1}. Activa a ${anchor.name} sacrificando a ${sacNames}, disparando su efecto al salir del juego mientras recuperas a ${anchor.name}.`,
        );
        if (rampOrTutor.length > 0) {
          steps.push(
            `${steps.length + 1}. Acelera o busca la jugada con ${rampNames} para bajar a ${anchor.name} y dominar la mesa.`,
          );
        }

        const scorePool = [
          ...graveyardFuel.slice(0, fuelPieces.length),
          ...sacLeave.slice(0, sacPieces.length),
          ...[...ramps, ...tutors].slice(0, rampOrTutor.length),
        ];
        const avgScore = Math.round(
          scorePool.reduce((s, e) => s + e.score, 0) / Math.max(1, scorePool.length),
        );

        built.push({
          id: `engine:${anchor.id}:gy-sac-chain`,
          title: `Cadena ${anchor.name}: Cementerio y Salida`,
          archetype: "Cadena Cementerio → Sacrificio → Salida",
          score: Math.min(100, avgScore + 14),
          inDeckCount,
          totalPieces: pieces.length,
          anchorCardId: anchor.id,
          pieces,
          chainSteps: steps,
          summary: `Cadena de ${pieces.length} cartas que alimenta a ${anchor.name} y convierte cada sacrificio (${sacNames}) en ventaja de Oros o removal.`,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. PAQUETE DESVENTAJA → VENTAJA + EVASIÓN / SACRIFICIO (ej. Cruz Templaria + Draco Pútrido + Lady/Vouivre; o Cruz/Nathair + Dragón Demonio + Torre/Mowa)
  // Solo aplica si el núcleo NO es ya un motor de ciclo reanimador (evita duplicar Nathair-Teine)
  // -------------------------------------------------------------------------
  const anchorIsReanimator = (anchorSem.abilities ?? []).some((ab) =>
    ab.effects.some((ef) => ef.action === "play_from_graveyard"),
  );
  const explosiveEnablers = anchorIsReanimator
    ? [...disadvantageAdvantage, ...tutors]
    : [...disadvantageAdvantage, ...tutors, ...cycles];
  const explosiveFollowups = [...sacLeave, ...combat];
  if (
    anchor.typeSlug === "aliado" &&
    !anchorIsReanimator &&
    explosiveEnablers.length >= 1 &&
    explosiveFollowups.length >= 1
  ) {
    const used = new Set<number>([anchor.id]);
    const enablers = takeDistinct(explosiveEnablers, used, 2, "Acelerador / Tutor");
    const followRole: EnginePieceRole =
      sacLeave.length >= combat.length ? "Sacrificio / Salida" : "Protección / Evasión";
    const followups = takeDistinct(
      sacLeave.length >= combat.length ? sacLeave : combat,
      used,
      2,
      followRole,
    );

    if (enablers.length >= 1 && followups.length >= 1 && 1 + enablers.length + followups.length >= 3) {
      const pieces: EnginePieceDTO[] = [
        ...enablers,
        {
          card: anchor,
          role: "Núcleo",
          inDeck: anchorInDeck,
          reason: `Pieza explosiva central (${anchorSem.summary}).`,
        },
        ...followups,
      ];
      const inDeckCount = pieces.filter((p) => p.inDeck).length;
      const enNames = enablers.map((p) => p.card.name).join(" / ");
      const foNames = followups.map((p) => p.card.name).join(" / ");
      const scorePool = [
        ...explosiveEnablers.slice(0, enablers.length),
        ...(sacLeave.length >= combat.length ? sacLeave : combat).slice(0, followups.length),
      ];
      const avgScore = Math.round(
        scorePool.reduce((s, e) => s + e.score, 0) / Math.max(1, scorePool.length),
      );

      built.push({
        id: `engine:${anchor.id}:explosive-pkg`,
        title: `Paquete ${anchor.name}: Impacto y Aprovechamiento`,
        archetype: "Paquete Desventaja → Ventaja + Evasión",
        score: Math.min(100, avgScore + 10),
        inDeckCount,
        totalPieces: pieces.length,
        anchorCardId: anchor.id,
        pieces,
        chainSteps: [
          `1. Baja o recicla rápido a ${anchor.name} mediante ${enNames}.`,
          followRole === "Sacrificio / Salida"
            ? `2. Convierte su salida en ventaja adicional usando ${foNames} para disparar su efecto al salir del juego.`
            : `2. Maximiza el turno de ataque de ${anchor.name} con ${foNames} (evasión, daño extra o rescate antes de Fase Final).`,
        ],
        summary: `Combina ${enNames} con ${anchor.name} y ${foNames} para sacar doble valor en el mismo turno.`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 4. MOTOR SACRIFICIO + SALIDA (un leave_trigger con 2+ outlets reales, ej. Draig Ifanc + Lady Calvaur + Vouivre + Cuna de Wurms)
  // -------------------------------------------------------------------------
  if (anchorSem.roles.includes("leave_trigger") && sacLeave.length >= 2) {
    const used = new Set<number>([anchor.id]);
    const outlets = takeDistinct(sacLeave, used, 3, "Sacrificio / Salida");
    if (outlets.length >= 2) {
      const pieces: EnginePieceDTO[] = [
        {
          card: anchor,
          role: "Núcleo",
          inDeck: anchorInDeck,
          reason: `Dispara valor al salir del juego (${anchorSem.summary}).`,
        },
        ...outlets,
      ];
      const inDeckCount = pieces.filter((p) => p.inDeck).length;
      const outNames = outlets.map((p) => p.card.name).join(", ");
      const avgScore = Math.round(
        sacLeave.slice(0, outlets.length).reduce((s, e) => s + e.score, 0) / outlets.length,
      );

      built.push({
        id: `engine:${anchor.id}:sac-engine`,
        title: `Motor de Salida: ${anchor.name}`,
        archetype: "Motor Sacrificio + Salida",
        score: Math.min(100, avgScore + 8),
        inDeckCount,
        totalPieces: pieces.length,
        anchorCardId: anchor.id,
        pieces,
        chainSteps: [
          `1. Juega a ${anchor.name} para obtener su valor inicial y dejarlo listo como combustible en mesa.`,
          `2. Activa cualquiera de tus sacrificadores compatibles (${outNames}) para disparar su habilidad de salida de forma consistente cada partida.`,
        ],
        summary: `Redundancia de ${outlets.length} salidas compatibles (${outNames}) para disparar a ${anchor.name} casi todas las partidas.`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 5. PAQUETE FINISHER ACELERADO (Finisher C5+ con Ramp + Tutor/Evasión, ej. Vouivre/Kilgharrah + Dragones + La Llama Fría + Arco/Mowa)
  // -------------------------------------------------------------------------
  if (
    anchor.typeSlug === "aliado" &&
    (anchor.cost ?? 0) >= 5 &&
    ramps.length >= 1 &&
    (tutors.length >= 1 || combat.length >= 1)
  ) {
    const used = new Set<number>([anchor.id]);
    const rampPieces = takeDistinct(ramps, used, 1, "Acelerador / Tutor");
    const tutorPieces = takeDistinct(tutors, used, 2, "Acelerador / Tutor");
    const evasionPieces = takeDistinct(combat, used, 1, "Protección / Evasión");

    const support = [...rampPieces, ...tutorPieces, ...evasionPieces];
    if (support.length >= 2) {
      const pieces: EnginePieceDTO[] = [
        {
          card: anchor,
          role: "Payoff / Remate",
          inDeck: anchorInDeck,
          reason: `Finisher clave de Coste ${anchor.cost} (${anchorSem.summary}).`,
        },
        ...support,
      ];
      const inDeckCount = pieces.filter((p) => p.inDeck).length;
      const suppNames = support.map((p) => p.card.name).join(", ");
      const scorePool = [
        ...ramps.slice(0, rampPieces.length),
        ...tutors.slice(0, tutorPieces.length),
        ...combat.slice(0, evasionPieces.length),
      ];
      const avgScore = Math.round(
        scorePool.reduce((s, e) => s + e.score, 0) / Math.max(1, scorePool.length),
      );

      built.push({
        id: `engine:${anchor.id}:finisher-pkg`,
        title: `Paquete Finisher: ${anchor.name}`,
        archetype: "Paquete Finisher Acelerado",
        score: Math.min(100, avgScore + 6),
        inDeckCount,
        totalPieces: pieces.length,
        anchorCardId: anchor.id,
        pieces,
        chainSteps: [
          `1. Asegura acceso temprano y mana para ${anchor.name} (Coste ${anchor.cost}) con ${suppNames}.`,
          `2. Baja a ${anchor.name} antes de curva para cerrar la partida o controlar la mesa.`,
        ],
        summary: `Acelera y asegura la llegada de ${anchor.name} con ${suppNames}.`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 6. PAQUETE DE ARMAS / SOPORTE ESPECIALIZADO (ej. Aghast / Juramento Feérico / Herrero + 2-3 Armas)
  // -------------------------------------------------------------------------
  const weaponEdges = [...weapons, ...ramps.filter((r) => r.partner.typeSlug === "arma")];
  if (weaponEdges.length >= 2) {
    const used = new Set<number>([anchor.id]);
    const picked = takeDistinct(weaponEdges, used, 3, "Payoff / Remate");
    if (picked.length >= 2) {
      const pieces: EnginePieceDTO[] = [
        {
          card: anchor,
          role: "Núcleo",
          inDeck: anchorInDeck,
          reason: `Habilitador de paquete especializado (${anchorSem.summary}).`,
        },
        ...picked,
      ];
      const inDeckCount = pieces.filter((p) => p.inDeck).length;
      const wNames = picked.map((p) => p.card.name).join(", ");
      const avgScore = Math.round(
        weaponEdges.slice(0, picked.length).reduce((s, e) => s + e.score, 0) / picked.length,
      );

      built.push({
        id: `engine:${anchor.id}:weapon-pkg`,
        title: `Paquete de Soporte: ${anchor.name}`,
        archetype: "Paquete de Armas / Soporte",
        score: Math.min(100, avgScore + 6),
        inDeckCount,
        totalPieces: pieces.length,
        anchorCardId: anchor.id,
        pieces,
        chainSteps: [
          `1. Usa a ${anchor.name} como motor para buscar, acelerar o aprovechar tus piezas clave (${wNames}).`,
          `2. Mantén al menos 2–3 objetivos compatibles para que ${anchor.name} siempre encuentre valor.`,
        ],
        summary: `Paquete modular alrededor de ${anchor.name} con ${wNames}.`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 7. PAQUETE TRIBAL / SUBTIPO (ej. Tótem del Draco + Draco Siniestro + Draco Cometa + Nathair-Teine)
  // -------------------------------------------------------------------------
  if (tribal.length >= 2) {
    const used = new Set<number>([anchor.id]);
    const picked = takeDistinct(tribal, used, 3, "Payoff / Remate");
    if (picked.length >= 2) {
      const pieces: EnginePieceDTO[] = [
        {
          card: anchor,
          role: "Núcleo",
          inDeck: anchorInDeck,
          reason: `Eje tribal / subtipo (${anchorSem.summary}).`,
        },
        ...picked,
      ];
      const inDeckCount = pieces.filter((p) => p.inDeck).length;
      const pNames = picked.map((p) => p.card.name).join(", ");
      const avgScore = Math.round(
        tribal.slice(0, picked.length).reduce((s, e) => s + e.score, 0) / picked.length,
      );

      built.push({
        id: `engine:${anchor.id}:tribal-pkg`,
        title: `Paquete Tribal: ${anchor.name}`,
        archetype: "Paquete Tribal / Subtipo",
        score: Math.min(100, avgScore + 6),
        inDeckCount,
        totalPieces: pieces.length,
        anchorCardId: anchor.id,
        pieces,
        chainSteps: [
          `1. Junta masa crítica de subtipo con ${anchor.name} junto a ${pNames}.`,
          `2. Cada pieza adicional multiplica el rendimiento conjunto del arquetipo.`,
        ],
        summary: `Núcleo de subtipo compartido entre ${anchor.name} y ${pNames}.`,
      });
    }
  }

  return built;
}

function deduplicateEngines(engines: MultiCardEngine[], limit: number): MultiCardEngine[] {
  const sorted = [...engines].sort((a, b) => {
    const rankA = a.score + a.inDeckCount * 6 + (a.pieces.length >= 4 ? 4 : 0);
    const rankB = b.score + b.inDeckCount * 6 + (b.pieces.length >= 4 ? 4 : 0);
    if (rankB !== rankA) return rankB - rankA;
    return a.title.localeCompare(b.title);
  });

  const selected: MultiCardEngine[] = [];
  for (const cand of sorted) {
    const candIds = new Set(cand.pieces.map((p) => p.card.id));
    const overlapsExisting = selected.some((ex) => {
      if (ex.anchorCardId === cand.anchorCardId && ex.archetype === cand.archetype) return true;
      const exIds = new Set(ex.pieces.map((p) => p.card.id));
      let shared = 0;
      for (const id of candIds) {
        if (exIds.has(id)) shared++;
      }
      const ratio = shared / Math.min(candIds.size, exIds.size);
      return ratio >= 0.67;
    });
    if (overlapsExisting) continue;
    selected.push(cand);
    if (selected.length >= limit) break;
  }

  return selected;
}

/**
 * Detecta Motores / Paquetes Multi-Carta (3 a 5 cartas) para un mazo,
 * combinando piezas que ya tienes en el mazo con piezas legales del catálogo que completan cada motor.
 */
export function detectMultiCardEnginesForDeck(
  entries: DeckCardEntry[],
  catalogCandidates: CardDTO[],
  format: DeckFormatMode,
  primaryRaceSlug: string | null,
  primaryEditionSlug: string | null,
  limit: number = 8,
): MultiCardEngine[] {
  const deckItems = entries
    .filter((e) => e.quantity > 0 && !e.card.isBasicGold)
    .map((e) => ({ card: e.card, sem: ensureCardSemantics(e.card), inDeck: true }));

  if (deckItems.length === 0) return [];

  const deckIds = new Set(deckItems.map((d) => d.card.id));
  const catalogItems = catalogCandidates
    .filter((c) => !deckIds.has(c.id))
    .filter((c) => isLegalCandidateForFormat(c, format, primaryRaceSlug, primaryEditionSlug))
    .map((c) => ({ card: c, sem: ensureCardSemantics(c), inDeck: false }))
    .filter((item) => !isCandidateRestrictedOut(item.sem, primaryRaceSlug));

  const combinedPool = [...deckItems, ...catalogItems];
  const rawEngines: MultiCardEngine[] = [];

  for (const anchorItem of deckItems) {
    const edges = collectEdgesForAnchor(anchorItem.card, anchorItem.sem, combinedPool);
    if (edges.length < 2) continue;
    const engines = buildEnginesAroundAnchor(anchorItem.card, anchorItem.sem, true, edges);
    for (const eng of engines) {
      // Exigir que al menos 1 pieza ya esté en el mazo (el núcleo siempre lo está) y priorizar motores
      // que o bien ya tienen >= 2 piezas en el mazo o tienen un núcleo de puntaje muy alto (>= 72)
      if (eng.inDeckCount >= 2 || eng.score >= 72) {
        rawEngines.push(eng);
      }
    }
  }

  return deduplicateEngines(rawEngines, limit);
}

/**
 * Descubre paquetes multi-carta (3 a 5 cartas) alrededor de una carta seleccionada en el Explorador de Combos.
 * Incluye motores donde la carta es el Núcleo y también motores donde encaja como pieza clave de un partner.
 */
export function exploreEnginesForCard(
  sourceCard: CardDTO,
  catalogCandidates: CardDTO[],
  format: DeckFormatMode,
  limit: number = 4,
): MultiCardEngine[] {
  if (sourceCard.isBasicGold) return [];

  const sourceSem = ensureCardSemantics(sourceCard);
  const primaryRaceSlug =
    sourceCard.typeSlug === "aliado" && sourceCard.raceSlug !== "noraza"
      ? sourceCard.raceSlug
      : (sourceSem.restrictions?.requiredRaces?.[0] ?? null);
  const primaryEditionSlug = sourceCard.editionSlug;

  const legalPool = catalogCandidates
    .filter((c) => c.id !== sourceCard.id)
    .filter((c) => isLegalCandidateForFormat(c, format, primaryRaceSlug, primaryEditionSlug))
    .map((c) => ({ card: c, sem: ensureCardSemantics(c), inDeck: false }))
    .filter((item) => !isCandidateRestrictedOut(item.sem, primaryRaceSlug));

  const fullPool = [{ card: sourceCard, sem: sourceSem, inDeck: true }, ...legalPool];

  // 1. Motores donde sourceCard es el Núcleo
  const sourceEdges = collectEdgesForAnchor(sourceCard, sourceSem, legalPool);
  const rawEngines = buildEnginesAroundAnchor(sourceCard, sourceSem, true, sourceEdges);

  // 2. Motores donde uno de los mejores partners de sourceCard es el Núcleo y sourceCard forma parte del paquete
  // (ej. abrir Orium o Draco Águila descubre el Motor Nathair-Teine completo).
  // Exigimos conexión fuerte (>= 52) para no arrastrar motores ajenos cuando sourceCard solo tiene una relación tangencial.
  const topPartners = sourceEdges.filter((e) => e.score >= 52).slice(0, 5);
  for (const tp of topPartners) {
    const partnerEdges = collectEdgesForAnchor(tp.partner, tp.partnerSem, fullPool);
    const partnerEngines = buildEnginesAroundAnchor(tp.partner, tp.partnerSem, false, partnerEdges);
    for (const eng of partnerEngines) {
      if (eng.pieces.some((p) => p.card.id === sourceCard.id)) {
        rawEngines.push(eng);
      }
    }
  }

  return deduplicateEngines(rawEngines, limit);
}
