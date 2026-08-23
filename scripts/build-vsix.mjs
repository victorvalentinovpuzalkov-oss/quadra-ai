/**
 * Impacchetta ./extension in public/quadra-ai.vsix.
 * Un .vsix è uno zip: lo scriviamo a mano per non dipendere da vsce.
 *
 *   node scripts/build-vsix.mjs
 */
import { deflateRawSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  readFileSync(join(root, "extension", "package.json"), "utf8"),
);

const CRC_TABLE = Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const vsixManifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${manifest.name}" Version="${manifest.version}" Publisher="${manifest.publisher}" />
    <DisplayName>${manifest.displayName}</DisplayName>
    <Description xml:space="preserve">${manifest.description}</Description>
    <Tags>${(manifest.keywords ?? []).join(",")}</Tags>
    <Categories>${(manifest.categories ?? ["Other"]).join(",")}</Categories>
    <GalleryFlags>Public</GalleryFlags>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
  </Assets>
</PackageManifest>
`;

const contentTypes = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="json" ContentType="application/json" />
  <Default Extension="js" ContentType="application/javascript" />
  <Default Extension="css" ContentType="text/css" />
  <Default Extension="html" ContentType="text/html" />
  <Default Extension="md" ContentType="text/markdown" />
  <Default Extension="svg" ContentType="image/svg+xml" />
  <Default Extension="vsixmanifest" ContentType="text/xml" />
  <Default Extension="xml" ContentType="text/xml" />
</Types>
`;

/**
 * Tutti i file di ./extension, sottocartelle comprese: l'agente vive in
 * `extension/agent/`, e un elenco scritto a mano si dimentica sempre un file.
 */
function collect(dir) {
  const found = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collect(full));
    else if (entry.isFile()) found.push(full);
  }

  return found;
}

const source = join(root, "extension");
const entries = [
  ["extension.vsixmanifest", Buffer.from(vsixManifest, "utf8")],
  ["[Content_Types].xml", Buffer.from(contentTypes, "utf8")],
  ...collect(source)
    .sort()
    .map((file) => [
      // Dentro lo zip i separatori sono sempre `/`, anche su Windows.
      "extension/" + relative(source, file).split(sep).join("/"),
      readFileSync(file),
    ]),
];

const locals = [];
const central = [];
let offset = 0;

for (const [name, data] of entries) {
  const nameBuf = Buffer.from(name, "utf8");
  const deflated = deflateRawSync(data);
  const compressed = deflated.length < data.length;
  const body = compressed ? deflated : data;
  const crc = crc32(data);

  const local = Buffer.alloc(30 + nameBuf.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // versione minima
  local.writeUInt16LE(0, 6); // flag
  local.writeUInt16LE(compressed ? 8 : 0, 8); // metodo
  local.writeUInt32LE(0, 10); // data/ora: fisse, build riproducibile
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(local, 30);

  const dir = Buffer.alloc(46 + nameBuf.length);
  dir.writeUInt32LE(0x02014b50, 0);
  dir.writeUInt16LE(20, 4);
  dir.writeUInt16LE(20, 6);
  dir.writeUInt16LE(0, 8);
  dir.writeUInt16LE(compressed ? 8 : 0, 10);
  dir.writeUInt32LE(0, 12);
  dir.writeUInt32LE(crc, 16);
  dir.writeUInt32LE(body.length, 20);
  dir.writeUInt32LE(data.length, 24);
  dir.writeUInt16LE(nameBuf.length, 28);
  dir.writeUInt32LE(offset, 42);
  nameBuf.copy(dir, 46);

  locals.push(local, body);
  central.push(dir);
  offset += local.length + body.length;
}

const centralBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(centralBuf.length, 12);
end.writeUInt32LE(offset, 16);

const out = join(root, "public", "quadra-ai.vsix");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([...locals, centralBuf, end]));

console.log(`✓ ${out} (${manifest.name}-${manifest.version})`);
