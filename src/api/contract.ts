/** API contract shared by server and client. */
import { z } from 'zod';

export const SessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().optional(),
});
export type SessionUser = z.infer<typeof SessionUserSchema>;

export const MeResponseSchema = z.object({ user: SessionUserSchema });
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const ApiErrorCodeSchema = z.enum([
  'unauthorized',
  'forbidden',
  'not-found',
  'bad-request',
  'too-large',
  'unsupported-media-type',
  'gone',
  'conflict',
  'taken',
  'closed',
  'stale',
  'locked',
  'tie',
  'invalid',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorSchema = z.object({ error: ApiErrorCodeSchema, message: z.string().optional() });
export type ApiError = z.infer<typeof ApiErrorSchema>;
