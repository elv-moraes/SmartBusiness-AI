import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Request } from 'express';

const maxBomBytes = 4;
const emptyJson = new WeakSet<IncomingMessage>();

export function configureJsonParser(app: NestExpressApplication) {
  app.useBodyParser('json', {
    verify(req: IncomingMessage, _res: ServerResponse, bytes: Buffer) {
      // Express treats zero decoded characters as {}. Check after inflation,
      // including a UTF byte order mark alone. Every valid UTF JSON object
      // contains a '{' byte. Keep neither the body nor any request alive.
      if (bytes.length <= maxBomBytes && !bytes.includes('{'))
        emptyJson.add(req);
    },
  });
}

export function hasJsonObject(req: Request) {
  return (
    !!req.is('application/json') && req.readableDidRead && !emptyJson.has(req)
  );
}
