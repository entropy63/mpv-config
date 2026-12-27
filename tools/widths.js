// node tools/widths.js : letter widths of Windows' Segoe UI (1/1000 em), so that most texts need no measuring.
const fs = require('fs'), path = require('path');
const CHARS = [...Array(95).keys()].map(i => String.fromCharCode(32 + i)).join('') + '…·éèüöäßçñ';
function widths(file) {
  const b = fs.readFileSync('C:/Windows/Fonts/' + file), t = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) t[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(t.head + 18), long = b.readUInt16BE(t.hhea + 34), glyph = {};
  for (let i = 0; i < b.readUInt16BE(t.cmap + 2); i++) {
    const o = t.cmap + b.readUInt32BE(t.cmap + 8 + i * 8);
    if (b.readUInt16BE(o) !== 4) continue;
    const n = b.readUInt16BE(o + 6) / 2, at = (part, j) => o + 14 + part * n * 2 + (part ? 2 : 0) + j * 2;
    for (const c of CHARS) for (let j = 0; j < n; j++) {
      const code = c.charCodeAt(0), first = b.readUInt16BE(at(1, j));
      if (code > b.readUInt16BE(at(0, j))) continue;
      if (code < first) break;
      const range = b.readUInt16BE(at(3, j)), delta = b.readUInt16BE(at(2, j));
      glyph[c] = ((range ? b.readUInt16BE(at(3, j) + range + (code - first) * 2) : code) + delta) & 65535;
      break;
    }
  }
  return [...CHARS].map(c => Math.round(b.readUInt16BE(t.hmtx + Math.min(glyph[c], long - 1) * 4) / em * 1000));
}
const rows = Object.entries({ 400: 'segoeui.ttf', 600: 'seguisb.ttf', 700: 'segoeuib.ttf' }).map(([w, f]) => `    [${w}] = { ${widths(f).join(', ')} },`);
const lua = `-- Made by tools/widths.js: widths of these letters in Segoe UI, in 1/1000 of the text size.\nreturn {\n    letters = ${JSON.stringify(CHARS)},\n${rows.join('\n')}\n}\n`;
fs.writeFileSync(path.join(__dirname, '../config/scripts/home/widths.lua'), lua);
console.log('widths', CHARS.length);
