import { once } from 'node:events';
import { createArchiveServer } from '../src/server/app.mjs';

export async function openServer(options) {
  const server = createArchiveServer(options);
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    }
  };
}
