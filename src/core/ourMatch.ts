/** Подходит ли папка сборки («GAC GS8 II», «Changan CS55 Plus») к машине из каталога. */
export function matchesCar(folder: string, car: { make: string; model: string }): boolean {
  const words = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, " ").split(/[^a-z0-9а-я]+/).filter(Boolean);
  const f = words(folder);
  const make = words(car.make)[0];
  const model = words(car.model);
  if (!make || !model.length || f[0] !== make) return false;
  const rest = f.slice(1);
  // Первое слово модели обязано совпасть, а уточнения («Plus», «II») не должны противоречить друг другу.
  if (rest[0] !== model[0]) return false;
  const n = Math.min(rest.length, model.length);
  return rest.slice(0, n).every((w, i) => w === model[i]) && !["plus", "pro"].some((q) => rest.includes(q) !== model.includes(q));
}
