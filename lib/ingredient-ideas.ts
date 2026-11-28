export interface IngredientIdea {
  name: string;
  quantity: number;
  unit: string;
}

const PANTRY: Array<{ test: RegExp; lines: IngredientIdea[] }> = [
  { test: /scone/i, lines: [{ name: "Self raising flour", quantity: 250, unit: "g" }, { name: "Butter", quantity: 60, unit: "g" }, { name: "Milk", quantity: 120, unit: "ml" }, { name: "Clotted cream", quantity: 40, unit: "g" }, { name: "Jam", quantity: 30, unit: "g" }] },
  { test: /sandwich|platter|bagel|brioche|bun/i, lines: [{ name: "Bread", quantity: 1, unit: "units" }, { name: "Butter", quantity: 40, unit: "g" }, { name: "Salad leaves", quantity: 30, unit: "g" }, { name: "Filling", quantity: 80, unit: "g" }] },
  { test: /quiche/i, lines: [{ name: "Shortcrust pastry", quantity: 200, unit: "g" }, { name: "Eggs", quantity: 3, unit: "units" }, { name: "Milk", quantity: 150, unit: "ml" }, { name: "Cheese", quantity: 80, unit: "g" }] },
  { test: /sausage|pigs in blankets/i, lines: [{ name: "Sausage meat", quantity: 250, unit: "g" }, { name: "Puff pastry", quantity: 200, unit: "g" }] },
  { test: /cake|sponge|traybake|brownie/i, lines: [{ name: "Self raising flour", quantity: 200, unit: "g" }, { name: "Butter", quantity: 150, unit: "g" }, { name: "Caster sugar", quantity: 150, unit: "g" }, { name: "Eggs", quantity: 3, unit: "units" }] },
  { test: /salad/i, lines: [{ name: "Salad leaves", quantity: 80, unit: "g" }, { name: "Tomatoes", quantity: 60, unit: "g" }, { name: "Dressing", quantity: 20, unit: "ml" }] },
  { test: /soup/i, lines: [{ name: "Stock", quantity: 400, unit: "ml" }, { name: "Vegetables", quantity: 200, unit: "g" }, { name: "Cream", quantity: 40, unit: "ml" }] },
  { test: /tea|coffee/i, lines: [{ name: "Tea or coffee", quantity: 1, unit: "units" }, { name: "Milk", quantity: 30, unit: "ml" }] },
];

export function suggestIngredients(name: string): IngredientIdea[] {
  const match = PANTRY.find((entry) => entry.test.test(name));
  if (match) return match.lines.map((line) => ({ ...line }));
  return [
    { name: "Main ingredient", quantity: 100, unit: "g" },
    { name: "Butter or oil", quantity: 20, unit: "g" },
    { name: "Seasoning", quantity: 1, unit: "units" },
  ];
}
