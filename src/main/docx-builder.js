const zlib = require("zlib");

function createTranscriptDocxBuffer({
  title,
  sourceUrl,
  exportedAt,
  transcript,
  mediaLabel = "视频"
}) {
  const sourceDocumentTitle = cleanDocumentTitle(title);
  const documentTitle = sourceDocumentTitle
    ? `${sourceDocumentTitle} ${mediaLabel}转写`
    : "Bilibili 视频转写";
  const createdAt = exportedAt instanceof Date ? exportedAt : new Date(exportedAt);
  const safeCreatedAt = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
  const transcriptText = sanitizeXmlText(transcript).trim();
  const entries = [
    ["[Content_Types].xml", createContentTypesXml()],
    ["_rels/.rels", createPackageRelationshipsXml()],
    ["docProps/app.xml", createAppPropertiesXml()],
    [
      "docProps/core.xml",
      createCorePropertiesXml(documentTitle, safeCreatedAt)
    ],
    ["word/document.xml", createTranscriptDocumentXml({
      documentTitle,
      mediaLabel,
      sourceTitle: sanitizeXmlText(title).trim(),
      sourceUrl: sanitizeXmlText(sourceUrl).trim(),
      exportedAt: formatExportTime(safeCreatedAt),
      transcript: transcriptText
    })],
    ["word/styles.xml", createStylesXml()],
    ["word/settings.xml", createSettingsXml()],
    ["word/_rels/document.xml.rels", createDocumentRelationshipsXml()]
  ];

  return createZipBuffer(entries);
}

function createTranscriptDocumentXml({
  documentTitle,
  mediaLabel,
  sourceTitle,
  sourceUrl,
  exportedAt,
  transcript
}) {
  const paragraphs = [
    createParagraphXml([createRunXml(documentTitle)], "Title"),
    ...(sourceTitle
      ? [createParagraphXml([
          createRunXml(`${mediaLabel}：`, { bold: true }),
          createRunXml(sourceTitle)
        ], "Metadata")]
      : []),
    ...(sourceUrl
      ? [createParagraphXml([
          createRunXml("来源：", { bold: true }),
          createRunXml(sourceUrl)
        ], "Metadata")]
      : []),
    createParagraphXml([
      createRunXml("导出时间：", { bold: true }),
      createRunXml(exportedAt)
    ], "Metadata"),
    createParagraphXml([createRunXml("转写正文")], "Heading1")
  ];

  for (const line of String(transcript || "").split(/\r?\n/)) {
    if (!line) {
      paragraphs.push(createParagraphXml([], "Transcript"));
      continue;
    }

    const timestampMatch = line.match(/^(\[[^\]]+\])\s*(.*)$/);

    if (timestampMatch) {
      paragraphs.push(createParagraphXml([
        createRunXml(timestampMatch[1], { bold: true, color: "5F6368" }),
        ...(timestampMatch[2]
          ? [createRunXml(` ${timestampMatch[2]}`)]
          : [])
      ], "Transcript"));
    } else {
      paragraphs.push(createParagraphXml([createRunXml(line)], "Transcript"));
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    "<w:body>",
    paragraphs.join(""),
    "<w:sectPr>",
    '<w:pgSz w:w="12240" w:h="15840"/>',
    '<w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/>',
    '<w:cols w:space="720"/>',
    '<w:docGrid w:linePitch="360"/>',
    "</w:sectPr>",
    "</w:body>",
    "</w:document>"
  ].join("");
}

function createParagraphXml(runs, style) {
  const styleXml = style ? `<w:pStyle w:val="${escapeXml(style)}"/>` : "";

  return `<w:p><w:pPr>${styleXml}</w:pPr>${runs.join("")}</w:p>`;
}

function createRunXml(text, options = {}) {
  const properties = [
    options.bold ? "<w:b/>" : "",
    options.color ? `<w:color w:val="${escapeXml(options.color)}"/>` : ""
  ].join("");
  const runProperties = properties ? `<w:rPr>${properties}</w:rPr>` : "";

  return `<w:r>${runProperties}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function createContentTypesXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
    "</Types>"
  ].join("");
}

function createPackageRelationshipsXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>',
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>',
    "</Relationships>"
  ].join("");
}

function createDocumentRelationshipsXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>',
    "</Relationships>"
  ].join("");
}

function createCorePropertiesXml(title, createdAt) {
  const isoDate = createdAt.toISOString();

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">',
    `<dc:title>${escapeXml(title)}</dc:title>`,
    "<dc:creator>InsightHub</dc:creator>",
    "<cp:lastModifiedBy>InsightHub</cp:lastModifiedBy>",
    `<dcterms:created xsi:type="dcterms:W3CDTF">${isoDate}</dcterms:created>`,
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${isoDate}</dcterms:modified>`,
    "</cp:coreProperties>"
  ].join("");
}

function createAppPropertiesXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">',
    "<Application>InsightHub</Application>",
    "<AppVersion>1.0</AppVersion>",
    "</Properties>"
  ].join("");
}

function createSettingsXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    '<w:zoom w:percent="100"/>',
    '<w:defaultTabStop w:val="720"/>',
    '<w:characterSpacingControl w:val="doNotCompress"/>',
    "</w:settings>"
  ].join("");
}

function createStylesXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Hiragino Sans GB"/><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>',
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>',
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="260"/><w:keepNext/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="000000"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="320" w:after="160"/><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="000000"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Metadata"><w:name w:val="Metadata"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="80"/></w:pPr><w:rPr><w:color w:val="3C4043"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>',
    '<w:style w:type="paragraph" w:styleId="Transcript"><w:name w:val="Transcript"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="100" w:line="300" w:lineRule="auto"/></w:pPr><w:rPr><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>',
    "</w:styles>"
  ].join("");
}

function createZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [entryName, value] of entries) {
    const name = Buffer.from(entryName, "utf8");
    const data = Buffer.isBuffer(value) ? value : Buffer.from(value, "utf8");
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const checksum = crc32(data);
    const { date, time } = getDosDateTime(new Date());
    const localHeader = Buffer.alloc(30);

    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(date, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, name, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(date, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, name);

    offset += localHeader.length + name.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);

  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, end]);
}

function crc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(value) {
  const year = Math.max(1980, value.getFullYear());

  return {
    date: ((year - 1980) << 9) | ((value.getMonth() + 1) << 5) | value.getDate(),
    time: (value.getHours() << 11) | (value.getMinutes() << 5) |
      Math.floor(value.getSeconds() / 2)
  };
}

function cleanDocumentTitle(value) {
  return sanitizeXmlText(value)
    .replace(/[\\/:*?"<>|\[\]{}()（）【】《》“”‘’，。！？：；、·…—-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeXmlText(value) {
  return String(value || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/\t/g, "    ");
}

function escapeXml(value) {
  return sanitizeXmlText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatExportTime(value) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(value);
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let index = 0; index < table.length; index += 1) {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }

    table[index] = value >>> 0;
  }

  return table;
})();

module.exports = {
  createTranscriptDocxBuffer,
  createTranscriptDocumentXml
};
