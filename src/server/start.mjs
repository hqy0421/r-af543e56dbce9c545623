import { fileURLToPath } from 'node:url';
import { createArchiveServer } from './app.mjs';

const port = Number(process.env.CAPTION_PORT ?? 4176);
const siteRoot = process.argv.includes('--dist') ? fileURLToPath(new URL('../../dist/', import.meta.url)) : undefined;
const server = createArchiveServer({ siteRoot });
server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  console.log(`CaptionBuffer http://127.0.0.1:${address.port}`);
});
for (const event of ['SIGINT', 'SIGTERM']) {
  process.once(event, () => server.close(() => process.exit(0)));
}
