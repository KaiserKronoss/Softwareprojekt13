/**
 * Aus dem bereitgestellten Snippet: Liest Namen und Kurse aus einer .xlsx-Datei
 * direkt im Browser, ohne externe Bibliotheken.
 */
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
  const headers = {};

  // 4. Zeilen und Zellen durchgehen.
  for (let i = 0; i < rows.length; i++) {
    const cNodes = rows[i].getElementsByTagNameNS("*", "c");
    const rowData = {};
    for (let j = 0; j < cNodes.length; j++) {
      const c = cNodes[j];
      const r = c.getAttribute("r"); // z.B. A1, B1
      const t = c.getAttribute("t");
      const vNode = c.getElementsByTagNameNS("*", "v")[0];
      if (!r || t === "e" || (!vNode && t !== "inlineStr")) continue;

      let val = t === "inlineStr" ? getText(c) : vNode.textContent;
      if (t === "s") val = sharedStrings[parseInt(val, 10)] || "";
      const colLetter = r.replace(/[0-9]/g, "");
      rowData[colLetter] = val;
    }
    if (i === 0) {
      // Erste Zeile als Kopfzeile interpretieren.
      for (const col in rowData) headers[col] = rowData[col].trim();
    } else {
      const obj = {};
      for (const col in rowData) {
        const headerName = headers[col];
        if (headerName) obj[headerName] = rowData[col];
      }
      dataRows.push(obj);
    }
  }

  // 5. Namen und die optionale Kursangabe auslesen.
  const personen = [];
  dataRows.forEach(row => {
    const vornameKey = Object.keys(row).find(k => k.toLowerCase().includes("vorname"));
    const nameKey = Object.keys(row).find(k => k.toLowerCase() === "name" || k.toLowerCase().includes("nachname"));
    const kursKey = Object.keys(row).find(k => k.toLowerCase() === "kurs");
    const vorname = vornameKey ? row[vornameKey].trim() : "";
    const name = nameKey ? row[nameKey].trim() : "";
    const kurs = kursKey ? row[kursKey].trim() : "";
    if (vorname || name) personen.push({ vorname, name, kurs });
  });
  return personen;
}
