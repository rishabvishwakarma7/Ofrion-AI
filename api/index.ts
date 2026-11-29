process.env.OFRION_NO_AUTOSTART = '1';

import { createApiApp } from '../server';
import type { IncomingMessage, ServerResponse } from 'node:http';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
