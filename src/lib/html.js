// Template tag for building HTML. Every value is escaped, so text in
// content.json can safely contain quotes, ampersands or angle brackets.

class Html {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function html(strings, ...values) {
  return new Html(strings.reduce((out, string, i) => out + show(values[i - 1]) + string));
}

function show(value) {
  if (value == null || value === false || value === true || value === '') return '';
  if (Array.isArray(value)) return value.map(show).join('');
  if (value instanceof Html) return value.text;
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}
