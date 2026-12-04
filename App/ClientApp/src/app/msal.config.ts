import {
  MsalGuardConfiguration,
  MsalInterceptorConfiguration,
} from '@azure/msal-angular';
import {
  BrowserCacheLocation,
  InteractionType,
  IPublicClientApplication,
  PublicClientApplication,
} from '@azure/msal-browser';
import { AppInfoService } from './app-info.service';

type RuntimeConfig = Pick<AppInfoService, 'config'>;

export function msalInstanceFactory(appInfo: RuntimeConfig): IPublicClientApplication {
  const { clientId, tenantId, authority, redirectUri, knownAuthorities } = appInfo.config.azureAd;
  if (!clientId.trim() || (!authority.trim() && !tenantId.trim())) {
    throw new Error('Azure AD configuration requires a client ID and an authority or tenant ID.');
  }

  return new PublicClientApplication({
    auth: {
      clientId: clientId.trim(),
      authority: authority.trim() || `https://login.microsoftonline.com/${encodeURIComponent(tenantId.trim())}`,
      redirectUri: redirectUri.trim() || undefined,
      knownAuthorities: knownAuthorities.map(host => host.trim()).filter(Boolean),
    },
    cache: {
      cacheLocation: BrowserCacheLocation.SessionStorage,
    },
  });
}

export function msalGuardConfigFactory(appInfo: RuntimeConfig): MsalGuardConfiguration {
  const scopes = appInfo.config.azureAd.scopes.map(scope => scope.trim()).filter(Boolean);
  return {
    interactionType: InteractionType.Redirect,
    authRequest: { scopes },
  };
}

export function msalInterceptorConfigFactory(appInfo: RuntimeConfig): MsalInterceptorConfiguration {
  const apiUri = appInfo.config.apiUri.trim();
  const scopes = appInfo.config.azureAd.scopes.map(scope => scope.trim()).filter(Boolean);
  const protectedResourceMap = new Map<string, string[]>();

  if (apiUri || scopes.length) {
    if (!apiUri || !scopes.length) {
      throw new Error('API authentication requires both an API URI and at least one scope.');
    }

    let url: URL;
    let decodedPath: string;
    try {
      url = new URL(apiUri);
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      throw new Error('API URI must be an absolute HTTP or HTTPS URL with a valid path.');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.search || url.hash || decodedPath.includes('*') || url.host.includes('*')) {
      throw new Error('API URI must be an absolute HTTP or HTTPS URL without credentials, query, fragment, or wildcards.');
    }

    const baseUri = url.href.replace(/\/+$/, '');
    protectedResourceMap.set(baseUri, scopes);
    protectedResourceMap.set(`${baseUri}/*`, scopes);
  }

  return {
    interactionType: InteractionType.Redirect,
    strictMatching: true,
    protectedResourceMap,
  };
}
