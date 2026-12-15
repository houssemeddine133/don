import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server.ts';
import { normalizeVercelApiRequestUrl } from '../src/lib/vercel-routing.ts';

const appPromise = createApiApp({ mountFrontend: false });

type VercelIncomingRequest = IncomingMessage & {
  body?: unknown;
  _body?: boolean;
};

export default async function handler(req: VercelIncomingRequest, res: ServerResponse) {
  req.url = normalizeVercelApiRequestUrl(req.url);

  // If Vercel's Node runtime pre-parsed req.body, signal Express body-parser not to re-consume the stream
  if (req.body !== undefined && req._body === undefined) {
    if (typeof req.body === 'object' && req.body !== null) {
      req._body = true;
    } else if (
      typeof req.body === 'string' &&
      String(req.headers['content-type'] || '').includes('application/json')
    ) {
      try {
        req.body = JSON.parse(req.body);
        req._body = true;
      } catch {
        // Let express.json() handle malformed JSON error reporting if readable
      }
    }
  }

  try {
    const app = await appPromise;
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    console.error('Vercel API invocation error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'API server initialization failed.' }));
    }
  }
}
