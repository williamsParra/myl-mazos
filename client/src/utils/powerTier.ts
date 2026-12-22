export type PowerTier = "S" | "A" | "B" | "C" | "D";

export interface PowerTierInfo {
  tier: PowerTier;
  label: string;
  badgeClass: string;
}

export function getPowerTierInfo(score: number): PowerTierInfo {
  if (score >= 88) {
    return {
      tier: "S",
      label: "Staple / Top",
      badgeClass: "border-[#E5A93B]/65 bg-[#E5A93B]/15 text-[#E5A93B]",
    };
  }
  if (score >= 72) {
    return {
      tier: "A",
      label: "Fuerte",
      badgeClass: "border-emerald-500/45 bg-emerald-500/15 text-emerald-300",
    };
  }
  if (score >= 55) {
    return {
      tier: "B",
      label: "Sólida",
      badgeClass: "border-sky-500/40 bg-sky-500/10 text-sky-300",
    };
  }
  if (score >= 38) {
    return {
      tier: "C",
      label: "Situacional",
      badgeClass: "border-[#34343E] bg-[#19191E] text-[#A1A1AA]",
    };
  }
  return {
    tier: "D",
    label: "Baja",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };
}
