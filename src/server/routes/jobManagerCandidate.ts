import type { Express } from 'express';
import { registerCandidateApplicationRoutes } from './candidateApplicationRoutes.ts';
import { registerJobDiscoveryRoutes } from './jobDiscoveryRoutes.ts';

export function registerJobManagerCandidateRoutes(app: Express): void {
  registerJobDiscoveryRoutes(app);
  registerCandidateApplicationRoutes(app);
}
