# Knowledge Collector client

The Angular client lives in `App/ClientApp` and is served by the ASP.NET Core app.

## Run locally

Requirements: Node.js and npm.

The client loads its public runtime configuration from `/.info` before starting. Configure
`AppInfo:ApiUri` and the `AppInfo:AzureAd` settings in the ASP.NET Core app, using
environment variables or local configuration as appropriate. These values are sent to the
browser, so do not put secrets in `AppInfo`. The client can access the loaded values through
`AppInfoService.config`. If the request fails, startup fails and the error is logged to the
browser console.

MSAL Angular uses the runtime `AzureAd:ClientId`, `Authority` (or `TenantId` for a Microsoft
Entra authority), `RedirectUri`, `KnownAuthorities`, and `Scopes`. Register the redirect URI as
a single-page application redirect URI in Microsoft Entra. Leave `KnownAuthorities` empty unless
the chosen authority requires it. Authentication uses redirects and session storage; redirect
responses are handled before the app starts. Startup fails if the client ID or authority/tenant
is missing, or redirect handling fails.

To authorize API requests, configure both `AppInfo:ApiUri` as the absolute API base URL and
`AzureAd:Scopes` as the API's delegated scopes. MSAL attaches access tokens to Angular
`HttpClient` requests to that base URL and its descendants, not to other URLs. Leave both empty
if there is no protected API yet. Do not include a query, fragment, credentials, or wildcard in
the API base URL. The runtime configuration request bypasses interceptors.

The landing page is public and does not automatically sign users in. The interview placeholder
at `/#/interview` uses the MSAL redirect guard; configure the redirect URI as a public route such
as the application root, without a URL fragment. Future interview routes must also use the guard.
Client-side guards do not replace API-side token validation and authorization.

From the repository root, install the client dependencies, build the client, and start the app:

```sh
cd App/ClientApp
npm install
npm run build
cd ../..
dotnet run --project App --launch-profile http
```

Open [http://localhost:5214](http://localhost:5214). Rebuild the client after making changes,
or run `npm run watch` in a separate terminal. The Angular development server alone does not
provide the required `/.info` endpoint. The app does not start the separate API.

## Run from VS Code

Open the repository root in VS Code, install the client dependencies as above, and open **Run and
Debug** (`F5`). Choose one of these launch configurations:

- **App** builds the Angular client and the ASP.NET Core app, then starts the app at
  [https://localhost:4200](https://localhost:4200). The app serves the built client from
  `App/ClientApp/dist/browser`. Its pre-launch build task calls `ng build`, so Angular CLI must be
  available on the task shell's `PATH`; if needed, install it with `npm install --global
  @angular/cli`.
- **API** starts only the API. It listens at `https://localhost:7191` and
  `http://localhost:5214`. Configure the required Azure settings first; see the
  [repository README](../../README.md).

The VS Code launch configurations are in `.vscode/launch.json`; their build tasks are in
`.vscode/tasks.json`.