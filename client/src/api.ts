import type { PublicClientApplication, Configuration } from '@azure/msal-browser';
export let revision = 0;
export let demoRole = 'editor';
export function selectRole(role: string) {
  demoRole = role;
}
let identity: PublicClientApplication | undefined;
let scope = '';
export async function configureIdentity(runtime: any) {
  if (runtime.mode === 'demo') return;
  const { PublicClientApplication } = await import('@azure/msal-browser');
  scope = runtime.apiScope;
  const config: Configuration = {
    auth: {
      clientId: runtime.browserClientId,
      authority: `https://login.microsoftonline.com/${runtime.tenantId}`,
      redirectUri: location.origin,
    },
    cache: { cacheLocation: 'sessionStorage' },
  };
  identity = new PublicClientApplication(config);
  await identity.initialize();
  const result = await identity.handleRedirectPromise();
  if (result?.account) identity.setActiveAccount(result.account);
  else if (identity.getAllAccounts()[0]) identity.setActiveAccount(identity.getAllAccounts()[0]);
}
export async function signIn() {
  if (identity) await identity.loginRedirect({ scopes: [scope] });
}
export function hasAccount() {
  return !!identity?.getActiveAccount();
}
export async function api<T = any>(url: string, body?: unknown, method?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Demo-Role': demoRole,
  };
  if (identity) {
    const account = identity.getActiveAccount();
    if (!account) throw Error('Sign in to continue.');
    const token = await identity.acquireTokenSilent({ scopes: [scope], account });
    headers.Authorization = 'Bearer ' + token.accessToken;
  }
  if (body !== undefined) {
    headers['If-Match'] = `"r${revision}"`;
    headers['Idempotency-Key'] = crypto.randomUUID();
  }
  const response = await fetch('/api/v1/' + url, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json();
  if (!response.ok) throw Error(payload.detail ?? 'Request failed.');
  if (payload.meta?.registryRevision !== undefined) revision = payload.meta.registryRevision;
  return payload.data;
}
