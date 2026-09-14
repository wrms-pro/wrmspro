const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
]);

/**
 * Reduces HTML to the tags Tiptap produces, with no attributes.
 *
 * Works on every angle bracket in the input. A bracket that opens or closes
 * an allowed tag is re-emitted as exactly that tag; one that belongs to any
 * other tag is dropped along with the tag; a bracket that is part of no tag
 * at all becomes an entity. So the output can only ever contain the tags
 * listed above, and only in the spelling written here.
 *
 * The previous version ran one regex pass that removed disallowed tags and
 * left the rest of the text alone. `<<script>script>alert(1)<</script>/script>`
 * survived it as `<script>alert(1)</script>`: removing the inner tag
 * assembled the outer one. The share pages render the result into the DOM.
 */
export function sanitizeHtml(html: string): string {
  return html.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*>|<|>/g, (match, tag?: string) => {
    if (match === "<") return "&lt;";
    if (match === ">") return "&gt;";
    const lower = (tag as string).toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) return "";
    // Self-closing tags
    if (lower === "br") return "<br>";
    // Strip all attributes, keep only the tag
    if (match.startsWith("</")) return `</${lower}>`;
    return `<${lower}>`;
  });
}
