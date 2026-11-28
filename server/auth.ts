import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Actor } from '../shared/model.ts';
import { Problem } from './domain.ts';
export interface AppConfig {
  mode: 'demo' | 'dataverse';
  host: string;
  port: number;
  workspaceId: string;
  dataverseUrl?: string;
  tenantId?: string;
  audience?: string;
  browserClientId?: string;
  apiScope?: string;
  appOrigin?: string;
}
export function config(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const mode = env.AIGO_MODE ?? 'demo';
  if (!['demo', 'dataverse'].includes(mode))
    throw new Error('AIGO_MODE must be demo or dataverse.');
  const host = env.HOST ?? '127.0.0.1';
  if (mode === 'demo' && host !== '127.0.0.1')
    throw new Error('Demonstration mode is restricted to 127.0.0.1.');
  if (mode === 'dataverse')
    for (const key of [
      'DATAVERSE_URL',
      'AIGO_WORKSPACE_ID',
      'ENTRA_TENANT_ID',
      'ENTRA_API_AUDIENCE',
      'ENTRA_BROWSER_CLIENT_ID',
      'ENTRA_API_SCOPE',
      'APP_ORIGIN',
    ])
      if (!env[key])
        throw new Error(key + ' is required. Dataverse mode cannot fall back to demo.');
  if (mode === 'dataverse' && !/^[a-f0-9-]{36}$/i.test(env.ENTRA_TENANT_ID!))
    throw new Error('ENTRA_TENANT_ID must be a tenant UUID.');
  if (mode === 'dataverse') {
    const origin = new URL(env.APP_ORIGIN!);
    if (
      origin.protocol !== 'https:' ||
      origin.origin !== env.APP_ORIGIN ||
      origin.username ||
      origin.password
    )
      throw new Error('APP_ORIGIN must be the approved HTTPS portal origin.');
  }
  const port = Number(env.PORT ?? 3100);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be between 1 and 65535.');
  return {
    mode: mode as AppConfig['mode'],
    host,
    port,
    workspaceId: env.AIGO_WORKSPACE_ID ?? 'demo-workspace',
    dataverseUrl: env.DATAVERSE_URL,
    tenantId: env.ENTRA_TENANT_ID,
    audience: env.ENTRA_API_AUDIENCE,
    browserClientId: env.ENTRA_BROWSER_CLIENT_ID,
    apiScope: env.ENTRA_API_SCOPE,
    appOrigin: env.APP_ORIGIN,
  };
}
const grants: Record<string, string[]> = {
  'Aigo.Reader': ['registry.read'],
  'Aigo.RegistryEditor': ['registry.read', 'registry.write', 'registry.import'],
  'Aigo.SchemaAdmin': ['registry.read', 'schema.manage'],
};
export function authenticator(c: AppConfig) {
  const jwks =
    c.mode === 'dataverse'
      ? createRemoteJWKSet(
          new URL(`https://login.microsoftonline.com/${c.tenantId}/discovery/v2.0/keys`),
        )
      : null;
  return async (headers: Record<string, any>): Promise<Actor> => {
    if (c.mode === 'demo') {
      const auditor = headers['x-demo-role'] === 'auditor';
      return {
        id: auditor ? 'demo-auditor' : 'demo-editor',
        label: auditor ? 'Demo auditor' : 'Demo AIGO editor',
        permissions: auditor
          ? ['registry.read']
          : ['registry.read', 'registry.write', 'registry.import', 'schema.manage'],
      };
    }
    const token = String(headers.authorization ?? '');
    if (!token.startsWith('Bearer '))
      throw new Problem(401, 'SIGN_IN_REQUIRED', 'Sign in with the approved Entra tenant.');
    try {
      const { payload } = await jwtVerify(token.slice(7), jwks!, {
        issuer: `https://login.microsoftonline.com/${c.tenantId}/v2.0`,
        audience: c.audience,
        algorithms: ['RS256'],
      });
      if (
        payload.tid !== c.tenantId ||
        typeof payload.oid !== 'string' ||
        typeof payload.scp !== 'string' ||
        !payload.scp.split(' ').includes('access_as_user') ||
        payload.azp !== c.browserClientId
      )
        throw Error('Unapproved delegated identity');
      const roles = Array.isArray(payload.roles) ? payload.roles : [];
      const permissions = [...new Set(roles.flatMap((role) => grants[String(role)] ?? []))];
      if (!permissions.length)
        throw new Problem(403, 'NO_GRANT', 'No AIGO application role is assigned.');
      return {
        id: payload.oid,
        label: typeof payload.name === 'string' ? payload.name : payload.oid,
        permissions,
      };
    } catch (e) {
      if (e instanceof Problem) throw e;
      throw new Problem(
        401,
        'INVALID_TOKEN',
        'Entra token is invalid, expired or intended for another application.',
      );
    }
  };
}
export function authorize(actor: Actor, permission: string) {
  if (!actor.permissions.includes(permission))
    throw new Problem(403, 'FORBIDDEN', 'Your role cannot perform this action.');
}
