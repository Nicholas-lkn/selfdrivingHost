/* The code editor itself. Loaded only when someone opens it. */
import { python } from '@codemirror/lang-python';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { setDiagnostics } from '@codemirror/lint';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { tags as t } from '@lezer/highlight';
import { basicSetup } from 'codemirror';

const look = EditorView.theme({
  '&': { backgroundColor: '#FFFFFF', color: '#1B211F', border: '1px solid #7A857F', borderRadius: '4px', fontSize: '14px' },
  '&.cm-focused': { outline: '3px solid #1257A8' },
  '.cm-scroller': { fontFamily: "'Overpass Mono', ui-monospace, monospace", fontVariantLigatures: 'none', lineHeight: '1.7', minHeight: '320px', maxHeight: '62vh' },
  '.cm-gutters': { backgroundColor: '#FFFFFF', color: '#5E6964', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#ECEFED' },
  '.cm-cursor': { borderLeftColor: '#1B211F' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#BFD9F5 !important' },
  '.cm-tooltip': { backgroundColor: '#FFFFFF', color: '#1B211F', border: '1px solid #7A857F' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#00664B', color: '#FFFFFF' },
}, { dark: false });
const colours = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword], color: '#9A1F6E' }, { tag: [t.number, t.bool, t.null], color: '#8A4400' },
  { tag: [t.string, t.docString], color: '#00664B' }, { tag: t.comment, color: '#5E6964' }, { tag: [t.function(t.variableName), t.definition(t.function(t.variableName)), t.className], color: '#1257A8' },
]);

export interface CodeBox { set(code: string): void; mark(line: number | null, message: string): void; close(): void }
export function openCodeBox(parent: HTMLElement, code: string, onChange: (code: string) => void, onRun: () => void): CodeBox {
  const view = new EditorView({ parent, doc: code, extensions: [
    keymap.of([{ key: 'Mod-Enter', run: () => { onRun(); return true; } }]),
    basicSetup, keymap.of([indentWithTab]), python(), indentUnit.of('    '), look, syntaxHighlighting(colours),
    EditorView.contentAttributes.of({ 'aria-label': 'Python code. Press Escape, then Tab, to leave the editor.' }),
    EditorView.updateListener.of(u => { if (u.docChanged) onChange(u.state.doc.toString()); }),
  ] });
  return {
    // One ordinary edit, so undo brings the old code back.
    set: text => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }),
    mark(line, message) {
      const at = line && line <= view.state.doc.lines ? view.state.doc.line(line) : null;
      view.dispatch(setDiagnostics(view.state, at ? [{ from: at.from + (at.text.length - at.text.trimStart().length), to: at.to, severity: 'error', message }] : []));
      if (at) view.dispatch({ effects: EditorView.scrollIntoView(at.from, { y: 'nearest' }) });
    },
    close: () => view.destroy(),
  };
}
