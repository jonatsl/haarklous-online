/* Collects the string literals of a JavaScript source (for the key-names test, issue #198).
 * literals(src) -> [{text, line}] ; a template literal's ${…} parts become "…" (their own strings are collected too).
 * A small lexer: comments, '…', "…", `…${…}…` (nested), regex literals after an operator or keyword. Not a full parser,
 * but good enough for this project's sources. Not a test file itself (no .test. in the name).
 */
'use strict';
function literals(src) {
  const out = [];let i = 0, line = 1;const n = src.length;
  const lineAt = (from, to) => {for (let j = from; j < to; j++) if (src[j] === '\n') line++;};
  let lastSig = '';// last significant token char, for the regex-or-divide guess
  const regexAllowed = () => !lastSig || /[(,=:[!&|?{};+\-*%<>~^]$/.test(lastSig) || /\b(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(lastSig);
  function readQuoted(q) {// i at the opening quote
    const start = i, l0 = line;i++;let s = '';
    while (i < n && src[i] !== q) {if (src[i] === '\\') {s += unescape1(src[i + 1]);i += 2;continue;}if (src[i] === '\n') break;s += src[i++];}
    i++;out.push({text: s, line: l0});lineAt(start, i);
  }
  function unescape1(c) {return c === 'n' ? '\n' : c === 't' ? '\t' : c;}
  function readTemplate() {// i at the backtick
    const l0 = line;i++;let s = '';
    while (i < n && src[i] !== '`') {
      if (src[i] === '\\') {s += unescape1(src[i + 1]);i += 2;continue;}
      if (src[i] === '$' && src[i + 1] === '{') {i += 2;s += '…';readCode('}');continue;}
      if (src[i] === '\n') line++;
      s += src[i++];
    }
    i++;out.push({text: s, line: l0});
  }
  function readCode(close) {// reads code until the matching close brace (or end)
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '\n') {line++;i++;continue;}
      if (c === '/' && src[i + 1] === '/') {while (i < n && src[i] !== '\n') i++;continue;}
      if (c === '/' && src[i + 1] === '*') {const e = src.indexOf('*/', i + 2);const end = e < 0 ? n : e + 2;lineAt(i, end);i = end;continue;}
      if (c === '"' || c === "'") {readQuoted(c);lastSig = 'x';continue;}
      if (c === '`') {readTemplate();lastSig = 'x';continue;}
      if (c === '/' && regexAllowed()) {// regex literal
        i++;let cls = false;
        while (i < n && src[i] !== '\n') {if (src[i] === '\\') {i += 2;continue;}if (src[i] === '[') cls = true;else if (src[i] === ']') cls = false;else if (src[i] === '/' && !cls) break;i++;}
        i++;while (/[a-z]/.test(src[i] || '')) i++;lastSig = 'x';continue;
      }
      if (close && c === '{') depth++;
      if (close && c === '}') {if (depth === 0) {i++;return;}depth--;}
      if (/\s/.test(c)) {i++;continue;}
      if (/[A-Za-z_$0-9]/.test(c)) {let w = '';while (i < n && /[A-Za-z_$0-9.]/.test(src[i])) w += src[i++];lastSig = w;continue;}
      lastSig = c;i++;
    }
  }
  readCode(null);
  return out;
}
module.exports = {literals};
