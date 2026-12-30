import readXlsxFile from 'read-excel-file';
// Fix UTF-8 text that was decoded as Latin-1/CP1252 (e.g. "ðŸ˜Š" -> emoji)
export const fixMojibake = (s) => {
  if (typeof s !== 'string' || !/[ÃÂðâ]/.test(s)) return s;
  try {
    const cp = { 0x20AC:0x80,0x201A:0x82,0x0192:0x83,0x201E:0x84,0x2026:0x85,0x2020:0x86,0x2021:0x87,0x02C6:0x88,0x2030:0x89,0x0160:0x8A,0x2039:0x8B,0x0152:0x8C,0x017D:0x8E,0x2018:0x91,0x2019:0x92,0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2013:0x96,0x2014:0x97,0x02DC:0x98,0x2122:0x99,0x0161:0x9A,0x203A:0x9B,0x0153:0x9C,0x017E:0x9E,0x0178:0x9F };
    const bytes = Uint8Array.from([...s].map(c => cp[c.codePointAt(0)] ?? c.codePointAt(0)));
    if (bytes.some(b => b > 255)) return s;
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch { return s; }
};
// Parses the Debty export: Name, Tags, Total, Currency, Transaction Date, Comment, Transaction Amount
export async function parseDebty(file) {
  const rows = (await readXlsxFile(file)).slice(1);
  const byName = new Map(), txns = [];
  for (const [name, , total, , date, comment, amount] of rows) {
    if (!name) continue;
    if (!byName.has(name)) byName.set(name, { id: byName.size + 1, name, expected: total });
    txns.push({ personId: byName.get(name).id, date: new Date(String(date).replace(' +0000', 'Z').replace(' ', 'T')).toISOString(), amount: Number(amount), description: fixMojibake((comment || '').trim()) });
  }
  const people = [...byName.values()];
  const mismatches = people.filter(p => -txns.filter(t => t.personId === p.id).reduce((a, t) => a + t.amount, 0) !== p.expected).map(p => p.name);
  return { people: people.map(({ id, name }) => ({ id, name })), txns, mismatches };
}
