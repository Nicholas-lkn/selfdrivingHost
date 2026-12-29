/* The code editor itself. Loaded only when someone opens it. */
import { python } from '@codemirror/lang-python';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { setDiagnostics } from '@codemirror/lint';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { tags as t } from '@lezer/highlight';
import { basicSetup } from 'codemirror';

const look = EditorView.theme({
  '&': { backgroundColor: '#23232C', color: '#FFF9EC', borderRadius: '12px', fontSize: '14px' },
  '&.cm-focused': { outline: '3px solid #2FD0FF' },
  '.cm-scroller': { fontFamily: "'Martian Mono', ui-monospace, monospace", lineHeight: '1.7', minHeight: '320px', maxHeight: '62vh' },
  '.cm-gutters': { backgroundColor: '#23232C', color: '#A9A7B8', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#363642' },
  '.cm-cursor': { borderLeftColor: '#FFF9EC' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#4C4C5B !important' },
  '.cm-tooltip': { backgroundColor: '#363642', color: '#FFF9EC', border: '1px solid #8F8E9E' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#FFF9EC', color: '#23232C' },
}, { dark: true });
const colours = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword], color: '#FF9BE0' }, { tag: [t.number, t.bool, t.null], color: '#D6FF3F' },
  { tag: [t.string, t.docString], color: '#FFC58A' }, { tag: t.comment, color: '#B9B6C6' }, { tag: [t.function(t.variableName), t.definition(t.function(t.variableName)), t.className], color: '#2FD0FF' },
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
