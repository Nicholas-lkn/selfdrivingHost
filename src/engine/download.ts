/** Fetch a file and report bytes as they come in. */
export async function download(url: string, count: (bytes: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url).catch(() => null);
  if (!r?.ok || !r.body) throw new Error('A file could not be downloaded. Check the connection and try again.');
  const parts: Uint8Array[] = [], reader = r.body.getReader();
  let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); size += value.length; count(value.length); }
  const all = new Uint8Array(size); let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}
