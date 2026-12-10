import {createServer} from 'node:http';
import {parseArgs} from 'node:util';
import next from 'next';
import {plazaWorldPath} from '../shared/plaza-world';
import {pruneExpiredSessions} from './auth/session';
import {disconnectSharedDatabase, getSharedDatabase} from './db/connection';
import {createWorldSocket} from './plaza/world-socket';
import {createUnityAssetHandler} from './static/unity-assets';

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
  const tryServeUnityAsset = createUnityAssetHandler();
  const worldSocket = createWorldSocket();
  const server = createServer((request, response) => {
    if ((request.method === 'GET' || request.method === 'HEAD') && request.url?.split('?')[0] === '/api/health') {
      response.statusCode = 200;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store');
      response.end(request.method === 'HEAD' ? undefined : '{"ok":true}');
      return;
    }
    void (async () => {
      if (await tryServeUnityAsset(request, response)) return;
      await handleRequest(request, response);
    })().catch(() => {
      if (!response.headersSent) response.statusCode = 500;
      response.end();
    });
  });
  server.on('upgrade', (request, socket, head) => {
    const onUpgradeError = () => socket.destroy();
    socket.on('error', onUpgradeError);
    if (request.url === plazaWorldPath) {
      socket.off('error', onUpgradeError);
      void worldSocket.upgrade(request, socket, head).catch(() => socket.destroy());
    } else if (!nextEvents.emit('upgrade', request, socket, head)) {
      socket.destroy();
    }
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  const sessionPruneTimer = setInterval(() => {
    void pruneExpiredSessions(getSharedDatabase);
  }, 60 * 60 * 1000);
  sessionPruneTimer.unref();
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(sessionPruneTimer);
    const forceExit = setTimeout(() => process.exit(0), 10_000);
    forceExit.unref();
    console.log(`Received ${signal}, shutting down gracefully...`);
    void (async () => {
      const drain = Promise.allSettled([
        new Promise<void>(resolve => server.close(() => resolve())),
        worldSocket.close(),
      ]);
      await Promise.race([
        drain,
        new Promise<void>(resolve => {
          const timer = setTimeout(resolve, 6_000);
          timer.unref();
        }),
      ]);
      await disconnectSharedDatabase().catch(() => {});
      process.exit(0);
    })();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  server.listen(port, hostname, () => console.log(`Listening on ${hostname}:${port}`));
}

void start().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
