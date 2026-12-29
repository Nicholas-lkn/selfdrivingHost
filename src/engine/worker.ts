import { createHost } from './host';
const host = createHost(m => postMessage(m));
onmessage = e => host(e.data);
