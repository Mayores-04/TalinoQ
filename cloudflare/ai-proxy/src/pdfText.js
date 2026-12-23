// Small PDF text extractor for the Worker. It only decodes page content and font maps, which keeps
// CPU time low, and it maps each font separately because subset fonts reuse the same glyph codes.

const MAX_PAGES = 200;

export async function extractPdfText(bytes, maxLength = 30000) {
  const pdf = await openPdf(bytes);
  const chunks = [];
  let length = 0;

  for (const page of pdf.pages) {
    const fonts = await pdf.getFonts(page);
    const content = await pdf.getContent(page);
    const text = cleanText(readContentStream(content, fonts));

    if (text) {
      chunks.push(text);
      length += text.length + 2;
    }

    if (length >= maxLength) {
      break;
    }
  }

  return chunks.join('\n\n').slice(0, maxLength).trim();
}

async function openPdf(bytes) {
  const source = latin1FromBytes(bytes);

  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(source)) {
    const error = new Error(
      'This PDF is password protected or encrypted. Upload an unlocked copy.'
    );
    error.status = 400;
    throw error;
  }

  const objects = new Map();
  const objectPattern = /(?:^|[^0-9])(\d+)\s+(\d+)\s+obj\b/g;
  let match;

  while ((match = objectPattern.exec(source))) {
    const start = objectPattern.lastIndex;
    const streamStart = findStreamStart(source, start);
    const endObject = source.indexOf('endobj', start);
    const end = endObject === -1 ? source.length : endObject;

    if (streamStart && streamStart.keyword < end) {
      const endStream = source.indexOf('endstream', streamStart.data);
      objects.set(Number(match[1]), {
        body: source.slice(start, streamStart.keyword),
        dataStart: streamStart.data,
        dataEnd: endStream === -1 ? source.length : endStream,
      });
      objectPattern.lastIndex = endStream === -1 ? source.length : endStream;
    } else {
      objects.set(Number(match[1]), { body: source.slice(start, end) });
      objectPattern.lastIndex = end;
    }
  }

  const resolveBody = (value) => {
    const ref = value?.match(/^\s*(\d+)\s+\d+\s+R/);
    return ref ? (objects.get(Number(ref[1]))?.body ?? '') : (value ?? '');
  };

  const decodeObject = async (number) => {
    const object = objects.get(number);

    if (!object || object.dataStart === undefined) {
      return '';
    }

    const declaredLength = Number.parseInt(resolveBody(readValue(object.body, 'Length')), 10);
    const available = object.dataEnd - object.dataStart;
    const size =
      Number.isFinite(declaredLength) && declaredLength > 0 && declaredLength <= available
        ? declaredLength
        : available;
    const decoded = await decodeStream(
      object.body,
      bytes.subarray(object.dataStart, object.dataStart + size)
    );

    return decoded ? latin1FromBytes(decoded) : '';
  };

  // PDF 1.5+ files keep most dictionaries inside compressed object streams.
  for (const [number, object] of [...objects]) {
    if (object.dataStart === undefined || !/\/Type\s*\/ObjStm\b/.test(object.body)) {
      continue;
    }

    const content = await decodeObject(number);
    const count = Number.parseInt(readValue(object.body, 'N'), 10) || 0;
    const first = Number.parseInt(readValue(object.body, 'First'), 10) || 0;
    const header = content.slice(0, first).trim().split(/\s+/).map(Number);

    for (let index = 0; index < count; index += 1) {
      const objectNumber = header[index * 2];
      const offset = header[index * 2 + 1];
      const nextOffset = header[index * 2 + 3];

      if (Number.isFinite(objectNumber) && Number.isFinite(offset) && !objects.has(objectNumber)) {
        objects.set(objectNumber, {
          body: content.slice(
            first + offset,
            Number.isFinite(nextOffset) ? first + nextOffset : undefined
          ),
        });
      }
    }
  }

  const pages = listPages(objects);
  const fontCache = new Map();

  return {
    pages,
    async getContent(page) {
      let contents = readValue(page, 'Contents') ?? '';
      const singleRef = contents.match(/^\s*(\d+)\s+\d+\s+R/);

      // /Contents can point at a stream, or at an array of streams.
      if (singleRef && objects.get(Number(singleRef[1]))?.dataStart === undefined) {
        contents = resolveBody(contents);
      }

      const parts = [];
      for (const number of readRefs(contents)) {
        parts.push(await decodeObject(number));
      }
      return parts.join('\n');
    },
    async getFonts(page) {
      const fonts = new Map();
      const resources = resolveBody(findInherited(page, 'Resources', objects));
      const fontDictionary = resolveBody(readValue(resources, 'Font'));

      for (const entry of fontDictionary.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
        const number = Number(entry[2]);

        if (!fontCache.has(number)) {
          const body = objects.get(number)?.body ?? '';
          const toUnicode = readRefs(readValue(body, 'ToUnicode') ?? '')[0];
          fontCache.set(number, {
            isComposite: /\/Subtype\s*\/Type0\b/.test(body),
            map: toUnicode ? parseCMap(await decodeObject(toUnicode)) : null,
          });
        }

        fonts.set(entry[1], fontCache.get(number));
      }

      return fonts;
    },
  };
}

function findStreamStart(source, from) {
  const keyword = source.indexOf('stream', from);

  if (keyword === -1) {
    return null;
  }

  let data = keyword + 6;
  if (source[data] === '\r') data += 1;
  if (source[data] === '\n') data += 1;
  return { keyword, data };
}

function listPages(objects) {
  const isPage = (body) => /\/Type\s*\/Page(?![A-Za-z])/.test(body);
  const root = [...objects.values()].find(
    ({ body }) => /\/Type\s*\/Pages\b/.test(body) && readValue(body, 'Parent') === undefined
  );
  const pages = [];
  const visited = new Set();

  const visit = (body) => {
    for (const number of readRefs(readValue(body, 'Kids') ?? '')) {
      if (visited.has(number) || pages.length >= MAX_PAGES) {
        continue;
      }

      visited.add(number);
      const child = objects.get(number)?.body ?? '';
      if (isPage(child)) {
        pages.push(child);
      } else {
        visit(child);
      }
    }
  };

  if (root) {
    visit(root.body);
  }

  return pages.length > 0
    ? pages
    : [...objects.values()]
        .map(({ body }) => body)
        .filter(isPage)
        .slice(0, MAX_PAGES);
}

function findInherited(body, key, objects) {
  let current = body;

  for (let depth = 0; depth < 20 && current; depth += 1) {
    const value = readValue(current, key);
    if (value !== undefined) {
      return value;
    }

    const parent = readRefs(readValue(current, 'Parent') ?? '')[0];
    current = parent === undefined ? '' : objects.get(parent)?.body;
  }

  return '';
}

function readRefs(value) {
  return [...value.matchAll(/(\d+)\s+\d+\s+R\b/g)].map((match) => Number(match[1]));
}

/** Reads the raw value of a key from the outermost dictionary in `body`. */
function readValue(body, key) {
  let depth = 0;
  let index = 0;

  while (index < body.length) {
    if (body.startsWith('<<', index)) {
      depth += 1;
      index += 2;
    } else if (body.startsWith('>>', index)) {
      depth -= 1;
      index += 2;
    } else if (body[index] === '(') {
      index = skipLiteral(body, index);
    } else if (body[index] === '/') {
      const name = body.slice(index + 1).match(/^[^\s/<>[\]()]*/)[0];
      index += 1 + name.length;
      if (depth === 1 && name === key) {
        return body.slice(index, skipValue(body, index)).trim();
      }
    } else {
      index += 1;
    }
  }

  return undefined;
}

function skipValue(body, from) {
  let index = from;
  while (/\s/.test(body[index] ?? '')) index += 1;

  if (body.startsWith('<<', index) || body[index] === '[') {
    let depth = 0;
    while (index < body.length) {
      if (body.startsWith('<<', index)) {
        depth += 1;
        index += 2;
      } else if (body.startsWith('>>', index)) {
        depth -= 1;
        index += 2;
      } else if (body[index] === '(') {
        index = skipLiteral(body, index);
      } else {
        if (body[index] === '[') depth += 1;
        if (body[index] === ']') depth -= 1;
        index += 1;
      }
      if (depth === 0) return index;
    }
    return index;
  }

  if (body[index] === '(') return skipLiteral(body, index);
  if (body[index] === '/') index += 1;
  while (index < body.length && !/[/>\]]/.test(body[index])) index += 1;
  return index;
}

function skipLiteral(value, from) {
  let depth = 0;

  for (let index = from; index < value.length; index += 1) {
    if (value[index] === '\\') index += 1;
    else if (value[index] === '(') depth += 1;
    else if (value[index] === ')') {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }

  return value.length;
}

function readContentStream(content, fonts) {
  let output = '';
  let operands = [];
  let font = null;
  let lineY = null;
  let index = 0;

  const breakLine = () => {
    if (output && !output.endsWith('\n')) output += '\n';
  };
  const addSpace = () => {
    if (output && !/\s$/.test(output)) output += ' ';
  };
  const show = (operand) => {
    if (operand?.type === 'string') output += decodeWithFont(operand.value, font);
  };

  while (index < content.length) {
    const char = content[index];

    if (/\s/.test(char)) {
      index += 1;
    } else if (char === '%') {
      while (index < content.length && content[index] !== '\n' && content[index] !== '\r') {
        index += 1;
      }
    } else if (char === '(') {
      const end = skipLiteral(content, index);
      operands.push({ type: 'string', value: decodeLiteral(content.slice(index + 1, end - 1)) });
      index = end;
    } else if (char === '<' && content[index + 1] !== '<') {
      const end = content.indexOf('>', index);
      const stop = end === -1 ? content.length : end;
      operands.push({ type: 'string', value: decodeHex(content.slice(index + 1, stop)) });
      index = stop + 1;
    } else if (char === '[') {
      operands.push({ type: 'arrayStart' });
      index += 1;
    } else if (char === ']') {
      const start = operands.findLastIndex((operand) => operand.type === 'arrayStart');
      operands.push({ type: 'array', value: operands.splice(start).slice(1) });
      index += 1;
    } else if (char === '<' || char === '>') {
      index += 2;
    } else if (char === '/') {
      const name = content.slice(index + 1, index + 128).match(/^[^\s/<>[\]()%]*/)[0];
      operands.push({ type: 'name', value: name });
      index += 1 + name.length;
    } else {
      const token = content.slice(index, index + 64).match(/^[^\s/<>[\]()%]+/)?.[0] ?? char;
      index += token.length;

      if (/^[-+.\d]/.test(token)) {
        operands.push({ type: 'number', value: Number.parseFloat(token) || 0 });
        continue;
      }

      const last = operands.at(-1);
      if (token === 'Tf') {
        font = fonts.get(operands.at(-2)?.value) ?? null;
      } else if (token === 'Tj') {
        show(last);
      } else if (token === "'" || token === '"') {
        breakLine();
        show(last);
      } else if (token === 'TJ') {
        for (const item of last?.type === 'array' ? last.value : []) {
          // Large negative adjustments are how most generators draw the gap between words.
          if (item.type === 'number' && item.value < -180) addSpace();
          else show(item);
        }
      } else if (token === 'Td' || token === 'TD') {
        if (Math.abs(last?.value ?? 0) > 0.5) breakLine();
        else if ((operands.at(-2)?.value ?? 0) > 0) addSpace();
      } else if (token === 'T*') {
        breakLine();
      } else if (token === 'Tm') {
        const y = last?.value ?? 0;
        if (lineY !== null && Math.abs(y - lineY) > 0.5) breakLine();
        else addSpace();
        lineY = y;
      } else if (token === 'ET') {
        addSpace();
      } else if (token === 'BI') {
        // Skip inline image data.
        const end = content.indexOf('EI', index);
        index = end === -1 ? content.length : end + 2;
      }

      operands = [];
    }
  }

  return output;
}

function decodeWithFont(value, font) {
  if (value.startsWith('\xfe\xff')) {
    return decodeUtf16(value.slice(2));
  }

  if (!font?.map) {
    // Without a map, two-byte glyph IDs cannot be turned into text.
    return font?.isComposite ? '' : decodeWinAnsi(value);
  }

  const width = font.isComposite ? 2 : 1;
  let output = '';

  for (let index = 0; index < value.length; index += width) {
    let code = 0;
    for (let offset = 0; offset < width; offset += 1) {
      code = code * 256 + (value.charCodeAt(index + offset) || 0);
    }
    output += font.map.get(code) ?? (width === 1 ? decodeWinAnsi(value[index]) : '');
  }

  return output;
}

function parseCMap(content) {
  const map = new Map();

  for (const block of content.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const match of block[1].matchAll(/<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]*)>/g)) {
      map.set(parseInt(match[1], 16), decodeUtf16(decodeHex(match[2])));
    }
  }

  for (const block of content.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const match of block[1].matchAll(
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f\s]+)>|\[([^\]]*)\])/g
    )) {
      const start = parseInt(match[1], 16);
      const end = Math.min(parseInt(match[2], 16), start + 0xffff);

      if (match[4] !== undefined) {
        [...match[4].matchAll(/<([0-9A-Fa-f\s]+)>/g)].forEach((item, offset) => {
          map.set(start + offset, decodeUtf16(decodeHex(item[1])));
        });
        continue;
      }

      const base = decodeUtf16(decodeHex(match[3]));
      const prefix = base.slice(0, -1);
      const lastCode = base.charCodeAt(base.length - 1);
      for (let code = start; code <= end; code += 1) {
        map.set(code, prefix + String.fromCharCode(lastCode + code - start));
      }
    }
  }

  return map;
}

function decodeUtf16(value) {
  let output = '';
  for (let index = 0; index + 1 < value.length; index += 2) {
    output += String.fromCharCode(value.charCodeAt(index) * 256 + value.charCodeAt(index + 1));
  }
  return output;
}

function decodeHex(value) {
  const hex = value.replace(/[^0-9A-Fa-f]/g, '');
  let output = '';
  for (let index = 0; index < hex.length; index += 2) {
    output += String.fromCharCode(parseInt(hex.slice(index, index + 2).padEnd(2, '0'), 16));
  }
  return output;
}

function decodeLiteral(value) {
  const escapes = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

  // One pass, so an escaped backslash is never read as the start of another escape.
  return value.replace(/\\(?:([0-7]{1,3})|(\r\n|\r|\n)|([\s\S]))/g, (_, octal, newline, char) => {
    if (octal) return String.fromCharCode(parseInt(octal, 8) & 0xff);
    if (newline) return '';
    return escapes[char] ?? char;
  });
}

const winAnsi = {
  0x80: '€',
  0x82: '‚',
  0x84: '„',
  0x85: '…',
  0x8a: 'Š',
  0x8c: 'Œ',
  0x91: '‘',
  0x92: '’',
  0x93: '“',
  0x94: '”',
  0x95: '•',
  0x96: '–',
  0x97: '—',
  0x99: '™',
  0x9a: 'š',
  0x9c: 'œ',
};

function decodeWinAnsi(value) {
  return value.replace(/[\x80-\x9f]/g, (char) => winAnsi[char.charCodeAt(0)] ?? '');
}

async function decodeStream(dictionary, bytes) {
  const filters = [...(readValue(dictionary, 'Filter') ?? '').matchAll(/\/([A-Za-z0-9]+)/g)];
  let decoded = bytes;

  for (const [, filter] of filters) {
    if (filter === 'FlateDecode' || filter === 'Fl') decoded = await inflate(decoded);
    else if (filter === 'ASCIIHexDecode' || filter === 'AHx')
      decoded = bytesFromLatin1(decodeHex(latin1FromBytes(decoded).split('>')[0]));
    else if (filter === 'ASCII85Decode' || filter === 'A85')
      decoded = decodeAscii85(latin1FromBytes(decoded));
    else return null;
  }

  return decoded;
}

async function inflate(bytes) {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  const chunks = [];
  let size = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
  } catch {
    // Trailing bytes after the compressed data raise an error; keep what was decoded.
  }

  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function decodeAscii85(value) {
  const output = [];
  let group = [];
  const flush = (count) => {
    const number = group.reduce((total, digit) => total * 85 + digit, 0);
    const bytes = [24, 16, 8, 0].map((shift) => (number >>> shift) & 0xff);
    output.push(...bytes.slice(0, count));
    group = [];
  };

  for (const char of value.replace(/^\s*<~/, '').split('~>')[0]) {
    if (char === 'z' && group.length === 0) {
      output.push(0, 0, 0, 0);
      continue;
    }

    const code = char.charCodeAt(0);
    if (code < 33 || code > 117) continue;
    group.push(code - 33);
    if (group.length === 5) flush(4);
  }

  if (group.length > 1) {
    const count = group.length - 1;
    while (group.length < 5) group.push(84);
    flush(count);
  }

  return new Uint8Array(output);
}

function cleanText(value) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function bytesFromLatin1(value) {
  return Uint8Array.from(value, (char) => char.charCodeAt(0) & 0xff);
}

export function latin1FromBytes(bytes) {
  let output = '';
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    output += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return output;
}
