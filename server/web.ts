import {createServer} from 'node:http';
import {parseArgs} from 'node:util';
import next from 'next';
import {plazaWorldPath} from '../shared/plaza-world';
import {createWorldSocket} from './plaza/world-socket';

async function start() {
  const {values} = parseArgs({options: {
    dev: {type: 'boolean'},
    hostname: {type: 'string', short: 'H', default: '0.0.0.0'},
    port: {type: 'string', short: 'p', default: process.env.PORT || '3000'},
  }});
  const dev = values.dev ?? false;
  const hostname = values.hostname;
  const port = Number(values.port);
  Object.assign(process.env, {NODE_ENV: dev ? 'development' : 'production'});

  // Next installs its own upgrade listener. Route HMR upgrades to that listener
  // and reserve the world path for the authenticated plaza socket.
  const nextEvents = createServer();
  const app = next({dev, hostname, port, webpack: dev, httpServer: nextEvents});
  await app.prepare();
  const handleRequest = app.getRequestHandler();
  const upgradeWorld = createWorldSocket();
  const server = createServer((request, response) => {
    void handleRequest(request, response).catch(() => {
      if (!response.headersSent) response.statusCode = 500;
      response.end();
    });
  });
  server.on('upgrade', (request, socket, head) => {
    if (request.url === plazaWorldPath) {
      void upgradeWorld(request, socket, head).catch(() => socket.destroy());
    } else if (!nextEvents.emit('upgrade', request, socket, head)) {
      socket.destroy();
    }
  });
  server.listen(port, hostname, () => console.log(`Listening on ${hostname}:${port}`));
}

void start().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
