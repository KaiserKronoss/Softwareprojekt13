/**
 * Liest Namen, Kurse und Noten aus einer .xlsx-Datei
 * direkt im Browser, ohne externe Bibliotheken.
 */
import { legacyGradeToSymbol, readStudentGender, STUDENT_GRADE_FIELDS, STUDENT_GRADES } from "./students.js";

const GRADE_COLUMNS = new Map([
  ["qualität", "qualityGrade"], ["qualitaet", "qualityGrade"],
  ["quantität", "quantityGrade"], ["quantitaet", "quantityGrade"],
  ["note", "legacy"], ["noten", "legacy"]
]);

function gradeColumn(header) {
  return GRADE_COLUMNS.get(header?.normalize("NFC").toLowerCase());
}

export async function parseXlsx(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const files = new Map();

  // 1. ZIP-Inhaltsverzeichnis lesen. Anders als lokale Header enthält es
  // die Dateigrößen auch bei ZIP-Dateien mit nachgestellten Data Descriptors.
  let end = view.byteLength - 22;
  const firstPossibleEnd = Math.max(0, end - 65535);
  while (end >= firstPossibleEnd) {
    if (view.getUint32(end, true) === 0x06054b50 &&
        end + 22 + view.getUint16(end + 20, true) === view.byteLength) break;
    end--;
  }
  if (end < firstPossibleEnd) throw new Error("Keine gültige XLSX-Datei.");

  let offset = view.getUint32(end + 16, true);
  const fileCount = view.getUint16(end + 10, true);
  for (let i = 0; i < fileCount; i++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error("Das ZIP-Inhaltsverzeichnis ist beschädigt.");
    }
    if (view.getUint16(offset + 8, true) & 1) {
      throw new Error("Passwortgeschützte Dateien werden nicht unterstützt.");
    }
    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraFieldLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const fileNameBytes = new Uint8Array(arrayBuffer, offset + 46, fileNameLength);
    const fileName = new TextDecoder().decode(fileNameBytes);
    if (localOffset + 30 > view.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error("Ein ZIP-Dateieintrag ist beschädigt.");
    }
    const dataOffset = localOffset + 30 + view.getUint16(localOffset + 26, true) +
      view.getUint16(localOffset + 28, true);
    const compressedData = new Uint8Array(arrayBuffer, dataOffset, compressedSize);
    files.set(fileName, { compressionMethod, compressedData });
    offset += 46 + fileNameLength + extraFieldLength + commentLength;
  }

  // Hilfsfunktion zum Entpacken oder Lesen einer Datei aus dem ZIP.
  async function getFileText(filename) {
    const file = files.get(filename);
    if (!file) return null;
    if (file.compressionMethod === 0) {
      return new TextDecoder().decode(file.compressedData);
    } else if (file.compressionMethod === 8) {
      const ds = new DecompressionStream("deflate-raw");
      const stream = new Blob([file.compressedData]).stream().pipeThrough(ds);
      return new Response(stream).text();
    }
    throw new Error("Nicht unterstützte ZIP-Komprimierung.");
  }

  const parser = new DOMParser();
  function parseXml(xml) {
    const doc = parser.parseFromString(xml, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) {
      throw new Error("Die Excel-Datei enthält ungültiges XML.");
    }
    return doc;
  }
  function getText(element) {
    return Array.from(element.getElementsByTagNameNS("*", "t"), t => t.textContent).join("");
  }

  // 2. Shared Strings laden (Excel speichert Texte oft zentral).
  const sharedStringsXml = await getFileText("xl/sharedStrings.xml");
  const sharedStrings = [];
  if (sharedStringsXml) {
    const doc = parseXml(sharedStringsXml);
    // Ein Eintrag kann mehrere formatierte Textteile enthalten.
    for (const item of doc.getElementsByTagNameNS("*", "si")) {
      sharedStrings.push(getText(item));
    }
  }

  // 3. Das erste Blatt aus der Arbeitsmappe wählen. Nach Löschen oder Umsortieren
  // kann die zugehörige XML-Datei eine andere Nummer als 1 haben.
  let sheetPath = "xl/worksheets/sheet1.xml";
  const workbook = await getFileText("xl/workbook.xml");
  const relationships = await getFileText("xl/_rels/workbook.xml.rels");
  if (workbook && relationships) {
    const firstSheet = parseXml(workbook).getElementsByTagNameNS("*", "sheet")[0];
    const id = Array.from(firstSheet?.attributes ?? []).find(attribute => attribute.localName === "id")?.value;
    const links = parseXml(relationships).getElementsByTagNameNS("*", "Relationship");
    const link = Array.from(links).find(item => item.getAttribute("Id") === id);
    if (!link || link.getAttribute("TargetMode") === "External") {
      throw new Error("Das erste Tabellenblatt konnte nicht gefunden werden.");
    }
    const base = "https://xlsx.invalid/xl/workbook.xml";
    const path = new URL(link.getAttribute("Target"), base);
    sheetPath = decodeURIComponent(path.pathname.slice(1));
  }
  const sheetXml = await getFileText(sheetPath);
  if (!sheetXml) throw new Error("Das erste Tabellenblatt fehlt in der Excel-Datei.");
  const rows = parseXml(sheetXml).getElementsByTagNameNS("*", "row");
  const dataRows = [];
  const headers = Object.create(null);

  // 4. Zeilen und Zellen durchgehen.
  for (let i = 0; i < rows.length; i++) {
    const cNodes = rows[i].getElementsByTagNameNS("*", "c");
    const rowData = Object.create(null);
    for (let j = 0; j < cNodes.length; j++) {
      const c = cNodes[j];
      const r = c.getAttribute("r"); // z.B. A1, B1
      const t = c.getAttribute("t");
      const vNode = c.getElementsByTagNameNS("*", "v")[0];
      if (!r || (!vNode && t !== "inlineStr")) continue;

      const colLetter = r.replace(/[0-9]/g, "");
      if (t === "e" && !gradeColumn(headers[colLetter])) continue;

      let val = t === "inlineStr" ? getText(c) : vNode.textContent;
      if (t === "s") val = sharedStrings[parseInt(val, 10)] || "";
      rowData[colLetter] = { value: val, type: t };
    }
    if (i === 0) {
      // Erste Zeile als Kopfzeile interpretieren.
      for (const col in rowData) headers[col] = rowData[col].value.trim();
    } else {
      const cells = Object.create(null);
      for (const col in rowData) {
        const headerName = headers[col];
        if (headerName) cells[headerName] = rowData[col];
      }
      dataRows.push({ cells, rowNumber: rows[i].getAttribute("r") || i + 1 });
    }
  }

  // 5. Zeilen mit Namen und Kursangaben übernehmen und die optionalen Noten prüfen.
  const personen = [];
  for (const { cells, rowNumber } of dataRows) {
    const keys = Object.keys(cells);
    const vornameKey = keys.find(k => k.toLowerCase().includes("vorname"));
    const nameKey = keys.find(k => k.toLowerCase() === "name" || k.toLowerCase().includes("nachname"));
    const vorname = vornameKey ? cells[vornameKey].value.trim() : "";
    const name = nameKey ? cells[nameKey].value.trim() : "";
    if (!vorname && !name) continue;

    const kursKey = keys.find(k => k.toLowerCase() === "kurs");
    const kurs = kursKey ? cells[kursKey].value.trim() : "";
    const genderKey = keys.find(k => k.toLowerCase() === "geschlecht");
    const person = { vorname, name, kurs, ...readStudentGender(cells[genderKey]?.value) };
    for (const [field, label] of Object.entries(STUDENT_GRADE_FIELDS)) {
      const key = keys.find(header => gradeColumn(header) === field);
      const legacyKey = !key && field === "qualityGrade" ? keys.find(header => gradeColumn(header) === "legacy") : undefined;
      const gradeKey = key ?? legacyKey;
      if (!gradeKey) continue;
      const gradeCell = cells[gradeKey];
      const value = gradeCell.value.trim();
      if (!value) continue;
      const grade = legacyKey && !STUDENT_GRADES.includes(value)
        ? legacyGradeToSymbol(Number(value.replace(",", "."))) : value;
      if (gradeCell.type === "e" || gradeCell.type === "b" || !STUDENT_GRADES.includes(grade)) {
        throw new Error(`Ungültige Note für ${label} in Excel-Zeile ${rowNumber}. Erlaubt sind --, -, 0, + und ++.`);
      }
      person[field] = grade;
    }
    personen.push(person);
  }
  return personen;
}
