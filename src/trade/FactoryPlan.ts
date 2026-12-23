export interface Recipe {
  amount: number;
  cooldown: number;
  level?: number;
  components: Record<string, number>;
}
export type Stock = Record<string, number>;

// What the factory makes next.
//
// The goods worth making are the first step of each production chain:
// a compressed mineral (a "bar") plus the resource of a highway deposit.
// They need no factory level, and they are what buyers pay for. A bar is
// made only when one of those goods is waiting on it, so the factory
// never turns the mineral stock into bars for nothing.
export class FactoryPlan {
  // Each needs a bar and one deposit resource: alloy (zynthium bar and
  // metal), wire (utrium bar and silicon), cell (lemergium bar and
  // biomass), condensate (keanium bar and mist).
  static readonly GOODS: string[] = ["alloy", "wire", "cell", "condensate"];

  private static can(recipe: Recipe | undefined, stock: Stock): boolean {
    return recipe !== undefined && recipe.level === undefined && Object.entries(recipe.components).every(([r, n]) => (stock[r] ?? 0) >= n);
  }

  // The product to make now from what the room holds, or nothing.
  static pick(recipes: Record<string, Recipe>, stock: Stock): string | undefined {
    for (const good of FactoryPlan.GOODS) {
      const recipe = recipes[good];
      if (!recipe || recipe.level !== undefined) continue;
      if (FactoryPlan.can(recipe, stock)) return good;
      const missing = Object.entries(recipe.components).filter(([r, n]) => (stock[r] ?? 0) < n).map(([r]) => r);
      // Only a bar is missing, and it can be pressed from the mineral.
      if (missing.length === 1 && missing[0].endsWith("_bar") && FactoryPlan.can(recipes[missing[0]], stock)) return missing[0];
    }
    return undefined;
  }
}
