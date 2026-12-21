/* Límites de solicitudes por persona (anti-abuso).
   Detrás del proxy de Railway, req.ip es la IP del proxy, no la de la clienta: si se usara,
   todas las visitantes compartirían el mismo contador. Railway entrega la IP real en
   X-Real-IP; se usa solo con TRUST_PROXY=1 y si es una IP válida. */
import net from 'node:net';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { CONFIG } from './config.js';

export function ipCliente(req) {
  const real = CONFIG.trustProxy ? String(req.get('x-real-ip') || '').trim() : '';
  return net.isIP(real) ? real : req.ip;
}

export const limitar = (opciones) => rateLimit({
  standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(ipCliente(req)),
  ...opciones,
});
