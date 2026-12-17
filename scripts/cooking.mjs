// Some feeds are tagged Entertainment or TV Series instead of Cooking.
const subject = /food|cook|chef|kitchen|culinary|recipe|cuisine|cozinha|cocina|cucina|gastronom|gourmet|yemek|آشپز|غذا|مطبخ|кухн|美食/i;

export function collectCooking(lists) {
  const merged = new Map();
  for (const list of [lists.cooking, lists.all, ...Object.values(lists)]) {
    for (const row of list.c) {
      if (list !== lists.cooking && row[3] !== "cooking" && !subject.test(row[1])) continue;
      const key = row[0] || row[1];
      if (!merged.has(key)) merged.set(key, [...row.slice(0, 3), "cooking", row[4], row[5], []]);
      const dest = merged.get(key);
      if (!dest[2]) dest[2] = row[2];
      dest[6] = [...new Set(dest[6].concat(row[6]))];
    }
  }
  lists.cooking.c = [...merged.values()].sort((a,b) => a[1].localeCompare(b[1],"en"));
  lists.cooking.playable = lists.cooking.c.length;
}
