/** Someone read from a contacts file, with a number that can be called. */
export type FilePerson = { name: string; phone: string };

/** An Indian number as +91..., or null when it is not a complete one. */
export function toIndian(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  const match = digits.match(/^(?:\+91|0091|91(?=\d{10}$)|0)?([1-9]\d{9})$/);
  return match ? `+91${match[1]}` : null;
}

/** Enough to recognise a number without showing it. */
export const mask = (phone: string) => `number ending ${phone.slice(-4)}`;

/** Older phones write Tamil and other scripts as =E0=AE=95. */
function decodeQuoted(value: string) {
  try {
    return decodeURIComponent(
      value.replace(/%/g, "%25").replace(/=([0-9A-F]{2})/gi, "%$1"),
    );
  } catch {
    return value;
  }
}

function fromVcf(text: string) {
  const people: { name: string; phones: string[] }[] = [];
  let card = { name: "", phones: [] as string[] };
  const lines = text
    .replace(/=\r?\n/g, "") // a quoted line that carries on
    .replace(/\r?\n[ \t]/g, "") // a folded line
    .split(/\r?\n/);
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const [key, ...options] = line.slice(0, colon).toUpperCase().split(";");
    const raw = line.slice(colon + 1).trim();
    const value = options.some((o) => o.includes("QUOTED-PRINTABLE"))
      ? decodeQuoted(raw)
      : raw;
    const field = key.split(".").pop();
    if (field === "BEGIN") card = { name: "", phones: [] };
    else if (field === "FN") card.name = value.replace(/\\(.)/g, "$1");
    else if (field === "N" && !card.name) {
      const [last = "", first = ""] = value.split(";");
      card.name = `${first} ${last}`.trim();
    } else if (field === "TEL") card.phones.push(value.replace(/^tel:/i, ""));
    else if (field === "END") people.push(card);
  }
  return people;
}

function csvRows(text: string) {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === "\n") {
      rows[rows.length - 1].push(cell.trim());
      cell = "";
      if (c === "\n") rows.push([]);
    } else cell += c;
  }
  rows[rows.length - 1].push(cell.trim());
  return rows;
}

function fromCsv(text: string) {
  const [head, ...rows] = csvRows(text);
  const titles = head.map((t) => t.toLowerCase());
  const full = titles.findIndex((t) => t === "name" || t === "full name");
  const parts = ["first name", "middle name", "last name"].map((t) =>
    titles.indexOf(t),
  );
  const phones = titles.flatMap((t, i) =>
    /phone|mobile|^tel/.test(t) && !/label|type/.test(t) ? [i] : [],
  );
  return rows.map((row) => ({
    name:
      row[full] ||
      parts
        .map((i) => row[i])
        .filter(Boolean)
        .join(" "),
    // Google puts several numbers in one cell, split by :::
    phones: phones.flatMap((i) => (row[i] ?? "").split(":::")),
  }));
}

/** Reads a .vcf or .csv contacts export. Numbers outside India are left out. */
export function readContactFile(text: string): FilePerson[] {
  const clean = text.replace(/^\uFEFF/, "");
  const cards = /^BEGIN:VCARD/im.test(clean) ? fromVcf(clean) : fromCsv(clean);
  const found = new Map<string, FilePerson>();
  for (const { name, phones } of cards)
    for (const value of phones) {
      const phone = toIndian(value);
      if (phone && !found.has(phone)) found.set(phone, { name, phone });
    }
  return [...found.values()].sort((a, b) =>
    (a.name || "~").localeCompare(b.name || "~"),
  );
}
