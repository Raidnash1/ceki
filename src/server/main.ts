import { APP_NAME, LEGACY_ROOM_CODE } from '../shared/constants.js';
import { createApp, parseBindHost, parsePort } from './app.js';

const bindHost = parseBindHost(process.env.CEKI_BIND_HOST);
const port = parsePort(process.env.PORT);
const app = createApp({
  onLegacyHostKey: (key) => {
    console.log(`${APP_NAME} host URL untuk room ${LEGACY_ROOM_CODE}: http://${bindHost}:${port}/r/${LEGACY_ROOM_CODE}?host=${key}`);
  },
});

try {
  await app.listen({ host: parseBindHost(process.env.CEKI_BIND_HOST), port });
  console.log(`${APP_NAME} berjalan di http://${bindHost}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
