/* Turns text from the JSON files into page elements.

   *italic*  **bold**  ***both***  ~~struck out~~   (_ works like *)
   "- " at the start of a line makes a bullet; a new line is a new line;
   a backslash shows the next symbol as it is: \*

   Everything is built as text nodes, so HTML in a file is never run. */
const Text = (() => {
  const PUNCTUATION = "[!-\\/:-@\\[-`{-~]";
  const span = (mark, inner) => `${mark}(?=\\S)(${inner})(?<=\\S)${mark}`;
  const any = "(?:\\\\.|[^\\\\])+?";
  const MARKUP = new RegExp([
    `\\\\(${PUNCTUATION})`,
    span("\\*\\*\\*", any),
    `${span("\\*\\*", any)}(?!\\*)`,
    span("\\*", "(?:\\\\.|\\*\\*(?=\\S).+?\\*\\*|[^\\\\*])+?"),
    `(?<!\\w)${span("___", any)}(?!\\w)`,
    `(?<!\\w)${span("__", any)}(?!\\w)`,
    `(?<!\\w)${span("_", "(?:\\\\.|__(?=\\S).+?__|[^\\\\_])+?")}(?!\\w)`,
    span("~~", any),
  ].join("|"), "g");
  // Tags for each group above, outermost first.
  const TAGS = [null, ["strong", "em"], ["strong"], ["em"], ["strong", "em"], ["strong"], ["em"], ["s"]];

  /* Formatting within one line. */
  function inline(value) {
    const text = String(value ?? "");
    const nodes = [];
    let end = 0;
    for (const match of text.matchAll(MARKUP)) {
      if (match.index > end) nodes.push(text.slice(end, match.index));
      const group = match.slice(1).findIndex((g) => g !== undefined);
      const content = match[group + 1];
      if (TAGS[group]) {
        nodes.push(TAGS[group].reduceRight((children, tag) => {
          const element = document.createElement(tag);
          element.append(...children);
          return [element];
        }, inline(content))[0]);
      } else nodes.push(content);
      end = match.index + match[0].length;
    }
    if (end < text.length) nodes.push(text.slice(end));
    return nodes;
  }

  /* Longer text: lines, blank lines and bullets as well. */
  function block(value) {
    const nodes = [];
    let bullets = null;
    for (const line of String(value ?? "").split(/\r?\n/)) {
      const bullet = line.match(/^\s*[-*]\s+(.*)$/);
      const element = document.createElement(bullet ? "li" : "div");
      element.append(...inline(bullet ? bullet[1] : line));
      if (bullet) {
        if (!bullets) nodes.push(bullets = document.createElement("ul"));
        bullets.append(element);
      } else {
        if (!line.trim()) element.className = "gap";
        bullets = null;
        nodes.push(element);
      }
    }
    return nodes;
  }

  /* Distances are in inches: 6, "6" and "6-12" gain the mark, other text is kept. */
  function distance(value) {
    const text = String(value ?? "").trim();
    return /^\d+(\.\d+)?(\s*[-\u2013\/]\s*\d+(\.\d+)?)?$/.test(text) ? `${text}"` : text;
  }

  return { inline, block, distance };
})();
