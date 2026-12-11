// Topes diarios de misiones: cada una cuesta dinero, así que se cuentan por usuario y en total.
// En memoria; el día se cuenta en hora de la Ciudad de México.

export interface DailyLimits {
  /** Aparta una misión para `who`. Dice qué tope se alcanzó, o "ok". */
  take(who: string): "ok" | "user" | "global";
  /** Devuelve una búsqueda apartada que al final no se lanzó. */
  give(who: string): void;
}

const dayCdmx = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });

export function dailyLimits(opts: { perUser: number; perDay: number; now?: () => Date }): DailyLimits {
  const now = opts.now ?? (() => new Date());
  let day = "";
  let total = 0;
  const byUser = new Map<string, number>();
  return {
    take(who) {
      const today = dayCdmx(now());
      if (today !== day) {
        day = today;
        total = 0;
        byUser.clear();
      }
      const mine = byUser.get(who) ?? 0;
      if (mine >= opts.perUser) return "user";
      if (total >= opts.perDay) return "global";
      byUser.set(who, mine + 1);
      total += 1;
      return "ok";
    },
    give(who) {
      const mine = byUser.get(who) ?? 0;
      if (mine > 0) byUser.set(who, mine - 1);
      if (total > 0) total -= 1;
    },
  };
}

/** El usuario de un JWT ya verificado (campo sub). Nulo si no se puede leer. */
export function subject(token: string): string | null {
  try {
    const sub = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()).sub;
    return typeof sub === "string" && sub.length > 0 ? sub : null;
  } catch {
    return null;
  }
}
