export type ChatTextSegment = { text: string; bold: boolean };

/** One line of plain text for lists, where bold and headings are not drawn. */
export function getChatPreview(message: string) {
  return parseChatMarkdown(message)
    .map((segment) => segment.text)
    .join('')
    .replace(/\*\*(?=\S)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Turns the small part of Markdown the AI uses (bold, headings, bullets and inline code) into
 * text segments. Anything else, such as 2 * 3 or snake_case, is left exactly as written.
 */
export function parseChatMarkdown(message: string): ChatTextSegment[] {
  const segments: ChatTextSegment[] = [];

  function add(text: string, bold: boolean) {
    const last = segments[segments.length - 1];

    if (!text) {
      return;
    }

    if (last?.bold === bold) {
      last.text += text;
    } else {
      segments.push({ text, bold });
    }
  }

  message.split('\n').forEach((line, index) => {
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*$/);
    const content = heading ? heading[1] : line.replace(/^(\s*)[-*]\s+(?=\S)/, '$1\u2022 ');

    add(index > 0 ? '\n' : '', false);

    content.split(/(\*\*(?=\S).+?\*\*|`[^`]+`)/).forEach((part) => {
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
        add(part.slice(2, -2), true);
      } else if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
        add(part.slice(1, -1), Boolean(heading));
      } else {
        add(part, Boolean(heading));
      }
    });
  });

  return segments;
}
