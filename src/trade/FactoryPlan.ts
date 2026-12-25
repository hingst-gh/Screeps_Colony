export interface Recipe {
  amount: number;
  cooldown: number;
  level?: number;
  components: Record<string, number>;
}
export type Stock = Record<string, number>;
export interface FactoryOptions {
  level?: number; // the factory's level, given once by a power creep
  powered?: boolean; // that power creep's effect is on it now
  unpack?: string[]; // minerals the labs are short of: bars are turned back
  press?: string[]; // minerals the room holds too much of: pressed into bars
  batteries?: "make" | "open"; // energy into batteries, or back
  commonsKeep?: number; // composite, crystal and liquid are made up to this
}
export interface FactoryFacts {
  energy: number; // energy in storage
  labs: number; // labs standing
  minerals: string[]; // the base minerals
  unpackBelow: number; // labs want at least this much of a mineral
  pressAbove: number; // a mineral above this is pressed whatever bars sell for
  sellAbove: number; // a mineral above this is surplus
  barPays: (mineral: string, bar: string) => boolean; // do bars sell for more than the mineral in them?
  batteryAbove: number;
  batteryBelow: number;
}

// What the factory makes next.
//
// In order: energy out of batteries when the room has run low; minerals
// out of bars when the labs are short; the goods of the factory's own
// level while a power creep keeps it running; the first goods of each
// chain (a bar plus the resource of a highway deposit); bars from
// mineral the room has too much of; batteries from energy it has too
// much of. A bar for a good is made only when the good is waiting on
// it.
export class FactoryPlan {
  // Each needs a bar and one deposit resource: alloy (zynthium bar and
  // metal), wire (utrium bar and silicon), cell (lemergium bar and
  // biomass), condensate (keanium bar and mist).
  static readonly GOODS: string[] = ["alloy", "wire", "cell", "condensate"];
  // Made at a level and used in many chains; never the end of one.
  static readonly COMMONS: string[] = ["composite", "crystal", "liquid"];

  private static can(recipe: Recipe | undefined, stock: Stock, level?: number): boolean {
    return recipe !== undefined && (recipe.level === undefined || recipe.level === level) && Object.entries(recipe.components).every(([r, n]) => (stock[r] ?? 0) >= n);
  }

  // The bar a mineral is pressed into (500 mineral and 200 energy make
  // 100), read from the recipes.
  static barOf(recipes: Record<string, Recipe>, mineral: string): string | undefined {
    return Object.keys(recipes).find((name) => {
      const parts = Object.keys(recipes[name].components);
      return recipes[name].level === undefined && recipes[name].amount === 100 && parts.length === 2 && parts.includes(mineral) && parts.includes("energy") && recipes[name].components[mineral] === 500;
    });
  }

  // `product` if it can be made now, or the first thing it is waiting
  // for that can. Only things the factory can make at its level.
  private static toward(recipes: Record<string, Recipe>, stock: Stock, product: string, level: number | undefined, depth = 0): string | undefined {
    const recipe = recipes[product];
    if (!recipe || depth > 3 || (recipe.level !== undefined && recipe.level !== level)) return undefined;
    if (FactoryPlan.can(recipe, stock, level)) return product;
    for (const [part, n] of Object.entries(recipe.components)) {
      if ((stock[part] ?? 0) >= n) continue;
      // Energy and minerals are not made for a good: a mineral is dug,
      // and bars are opened only when the labs ask (their recipes give
      // 500 at a time, which is how they are told apart here).
      if (part === "energy" || !recipes[part] || recipes[part].amount >= 500) return undefined;
      // The first thing missing decides: without it nothing else helps.
      return FactoryPlan.toward(recipes, stock, part, level, depth + 1);
    }
    return undefined;
  }

  // The product to make now from what the room holds, or nothing.
  static pick(recipes: Record<string, Recipe>, stock: Stock, opts: FactoryOptions = {}): string | undefined {
    const has = (r: string): number => stock[r] ?? 0;
    if (opts.batteries === "open" && FactoryPlan.can(recipes["energy"], stock)) return "energy";
    for (const mineral of opts.unpack ?? []) if (FactoryPlan.can(recipes[mineral], stock)) return mineral;

    // The goods of the factory's level, while it is powered.
    const level = opts.powered ? opts.level : undefined;
    if (level !== undefined) {
      const mine = Object.keys(recipes).filter((name) => recipes[name].level === level).sort();
      const ends = mine.filter((name) => !FactoryPlan.COMMONS.includes(name));
      for (const name of ends) {
        const make = FactoryPlan.toward(recipes, stock, name, level);
        if (make) return make;
      }
      for (const name of mine.filter((n) => FactoryPlan.COMMONS.includes(n))) {
        if (has(name) < (opts.commonsKeep ?? 0) && FactoryPlan.can(recipes[name], stock, level)) return name;
      }
    }

    for (const good of FactoryPlan.GOODS) {
      const recipe = recipes[good];
      if (!recipe || recipe.level !== undefined) continue;
      if (FactoryPlan.can(recipe, stock)) return good;
      const missing = Object.entries(recipe.components).filter(([r, n]) => (stock[r] ?? 0) < n).map(([r]) => r);
      // Only a bar is missing, and it can be pressed from the mineral.
      if (missing.length === 1 && missing[0].endsWith("_bar") && FactoryPlan.can(recipes[missing[0]], stock)) return missing[0];
    }

    for (const mineral of opts.press ?? []) {
      const bar = FactoryPlan.barOf(recipes, mineral);
      if (bar && FactoryPlan.can(recipes[bar], stock)) return bar;
    }
    if (opts.batteries === "make" && FactoryPlan.can(recipes["battery"], stock)) return "battery";
    return undefined;
  }

  // What the room's state asks of the factory besides goods.
  static wishes(recipes: Record<string, Recipe>, stock: Stock, f: FactoryFacts): Pick<FactoryOptions, "unpack" | "press" | "batteries"> {
    const has = (r: string): number => stock[r] ?? 0;
    const unpack = f.labs >= 3 ? f.minerals.filter((m) => has(m) < f.unpackBelow && recipes[m] !== undefined) : [];
    const press = f.minerals.filter((m) => {
      const bar = FactoryPlan.barOf(recipes, m);
      if (!bar) return false;
      // Pressing 500 must leave the room at or above what it keeps.
      return has(m) >= f.pressAbove + 500 || (has(m) >= f.sellAbove + 500 && f.barPays(m, bar));
    });
    const batteries = f.energy < f.batteryBelow ? "open" : f.energy > f.batteryAbove ? "make" : undefined;
    return { unpack, press, batteries };
  }

  // What we make and nothing of ours uses up: these are sold. The first
  // goods of each chain, unless a factory of ours has a level that
  // turns them into something better; and the goods of our factories'
  // levels that no level of ours takes further.
  static finished(recipes: Record<string, Recipe>, levels: number[]): string[] {
    const used = new Set<string>();
    for (const recipe of Object.values(recipes)) {
      if (recipe.level !== undefined && levels.includes(recipe.level)) for (const part of Object.keys(recipe.components)) used.add(part);
    }
    const made = [...FactoryPlan.GOODS, ...Object.keys(recipes).filter((name) => recipes[name].level !== undefined && levels.includes(recipes[name].level as number)).sort()];
    return made.filter((name) => !used.has(name));
  }
}
