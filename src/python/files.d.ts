declare module 'pyodide/pyodide.asm.mjs' { const create: (settings: unknown) => Promise<unknown>; export default create; }
declare module '*.py?raw' { const text: string; export default text; }
