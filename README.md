# Knowledge Collector

Knowledge Collector is a .NET 10 application with an Angular client. Its API uses Azure OpenAI to
interview users about their team and elicit processes and information that can later be used to
generate quizzes assessing others' knowledge of that team. The AI can read PDF documents from links
and use them as context when forming questions. SharePoint links (`*.sharepoint.com/sites/...`) are
read through Microsoft Graph; other links are downloaded directly over HTTP(S).

The API authenticates to Azure using an Entra ID application registration and a certificate-backed
service principal. It does not use an Azure client secret. Incoming chat requests require a Microsoft
Entra ID access token; the health check remains public.

## Requirements

- .NET 10 SDK
- Node.js and npm (for the Angular client)
- A running MongoDB instance (the development configuration uses `mongodb://localhost:27017`)
- An Entra ID tenant and app registration
- An Azure OpenAI resource with a chat model deployment
- For SharePoint document links, Microsoft Graph application permissions to the relevant files or
  sites

## Azure setup

1. Create a single-tenant Entra ID app registration for the API. No redirect URI is required on
   this registration; the API uses the client-credentials flow for outgoing calls.
2. Create or obtain a PFX certificate for the app registration. Register its public certificate
   with the app, and keep the private PFX file out of source control.
3. If the API needs to read SharePoint links, grant the app Microsoft Graph application permission
   `Files.Read.All` or `Sites.Read.All`, then grant admin consent.
4. Create or reuse an Azure OpenAI resource and deploy a chat model. Record the endpoint and
   deployment name.
5. Assign the app registration's service principal the `Cognitive Services OpenAI User` role on the
   Azure OpenAI resource.

### Entra ID setup for incoming requests

1. In the existing API app registration, under **Expose an API**, set an Application ID URI and
   define a delegated scope such as `chat.access`. Record the full scope URI.
2. Register the frontend as a separate single-page application in the same tenant, configure its
   redirect URI, and grant it the API's delegated scope.
3. The frontend must request the full scope URI and send the resulting **access token**, not an ID
   token, as `Authorization: Bearer <access-token>`.

The API uses the same registration's tenant and client ID for incoming token validation and outgoing
certificate-based Azure and Graph calls. These are separate authentication flows.

Chat actions require a valid access token for this API, but do not enforce a particular permission
or distinguish users or client applications. Missing or invalid tokens receive 401. Microsoft.Identity.Web
rejects tokens without any scope or role. Health checks and the development OpenAPI document are public;
other endpoints require authentication by default. The Angular app does not yet sign users in or
acquire tokens, so it cannot call protected chat endpoints until client integration is added.

**Important:** Authentication does not yet isolate chat sessions by signed-in user. Existing session
ownership is not derived from the token, so do not treat chat data as private between authenticated
users until per-user authorization is implemented.

## Build and deploy (GitHub Actions)

Three workflows build and deploy the project. They are in `.github/workflows/`.

| Workflow | File | Trigger | What it does |
|----------|------|---------|--------------|
| Build | `build.yml` | Push to `main`, or manual (**Actions** tab → **Build** → **Run workflow**) | Publishes both services and uploads `api` and `app` artifacts. |
| Deploy App | `deploy-app.yml` | Automatically after a successful **Build** run | Deploys the `app` artifact. |
| Deploy API | `deploy-api.yml` | Automatically after a successful **Build** run | Deploys the `api` artifact. |

Pushing to `main`, including merging a pull request, builds the pushed commit; closing a pull request
without merging does not build. A manual **Build** or push to `main` publishes both services regardless
of which files changed. After a successful Build, both deploy workflows run. If either build fails,
neither service is deployed from that run. Because `workflow_run` workflows only run from the
repository's default branch, both deploy workflows must be merged there before they trigger. These
workflows are not PR validation checks; the automatic build runs after the push to `main`.

### One-time setup

**Azure**

1. Create separate App Services for the App and API with a **.NET 10** runtime stack. Configure the
   API's Azure, MongoDB, and certificate settings in its App Service.
2. Enable basic authentication for deployment on each App Service. New App Services have it off, and the publish profile
   download fails with "basic authentication is turned off" until it is on. Under
   **Settings** → **Configuration** → **General settings**, set **SCM Basic Auth Publishing
   Credentials** to **On** (also set **FTP Basic Auth Publishing Credentials** to **On** if the
   profile still won't download), then **Save**.
3. Download each publish profile from its **Overview** page (**Get publish profile**).

**GitHub** (**Settings** → **Secrets and variables** → **Actions**)

Where a value lives depends on which job reads it. Jobs that declare an `environment:` (the deploy
job uses `Development`) can read that environment's values and repository values. Jobs without one
(the Build job) can read **repository** values only.

1. Create an environment named `Development` (**Settings** → **Environments** → **New
   environment**). Optionally add required reviewers there to gate deployments.
2. Add these to the **`Development` environment** (**Environments** → `Development` →
   **Environment secrets** / **Environment variables**). They are specific to the dev App Services
   and are only read by the deploy jobs:

   | Type | Name | Value |
   |------|------|-------|
   | Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | Full contents of the App Service publish profile |
   | Variable | `AZURE_WEBAPP_NAME` | App Service name |
   | Secret | `AZURE_API_WEBAPP_PUBLISH_PROFILE` | Full contents of the API App Service publish profile |
   | Variable | `AZURE_API_WEBAPP_NAME` | API App Service name |

3. Add this as a **repository secret** (**Secrets and variables** → **Actions** → **Repository
   secrets**). The Build job has no environment, so it can't read environment secrets:

   | Type | Name | Value |
   |------|------|-------|
   | Secret | `API_CERTIFICATE_PFX_BASE64` | Base64-encoded private PFX used by the API (see below) |

The deployment jobs currently target `Development`; deploying to another environment requires
updating the workflows and configuring that environment's service names and publish profiles.

**API certificate secret.** The API project includes `API/Certificates/knowledgecollector.pfx` in its
build output. The file is intentionally excluded from source control, so the **Build** workflow
recreates it from `API_CERTIFICATE_PFX_BASE64` and fails clearly if the secret is missing. Create
the value on macOS or Linux with:

```sh
base64 -i API/Certificates/knowledgecollector.pfx | tr -d '\n'
```

Keep both the PFX and its encoded value private.
The API deployment artifact also contains the private PFX. Restrict repository and Actions artifact
access accordingly and use an appropriate artifact retention policy.

### Deploying

1. Merge a pull request into `main`, or open the repository's **Actions** tab, select **Build**,
   and choose **Run workflow**.
2. When Build succeeds, **Deploy App** and **Deploy API** start automatically. Track them in the
   same tab.
3. Check both App Services to confirm the deployments work.

If a deployment fails, check the corresponding deploy workflow logs and verify the service's name,
publish profile, and `Development` environment configuration.

## Configure and run the API

The API reads its configuration from `API/appsettings.json`, environment variables, or .NET User
Secrets. User Secrets are recommended for local development. Configure the existing API app
registration under `AzureAd`, for example alongside the other settings in
`API/appsettings.Development.json`:

```json
{
  "AzureAd": {
    "Instance": "https://login.microsoftonline.com/",
    "TenantId": "<tenant-id>",
    "ClientId": "<api-application-client-id>",
    "CertificateRelativePath": "<certificate-path>"
  }
}
```

Alternatively, configure these settings using User Secrets:

```sh
dotnet user-secrets set "AzureAd:Instance" "https://login.microsoftonline.com/" --project API/API.csproj
dotnet user-secrets set "AzureAd:TenantId" "<tenant-id>" --project API/API.csproj
dotnet user-secrets set "AzureAd:ClientId" "<api-application-client-id>" --project API/API.csproj
dotnet user-secrets set "AzureAd:CertificateRelativePath" "<certificate-path>" --project API/API.csproj
```

Microsoft.Identity.Web validates its configuration when authentication is used; missing or invalid
settings can cause protected requests to fail. If using a custom Application ID URI rather than the
default, configure `AzureAd:Audience` as described in Microsoft's
[API configuration guidance](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-protected-web-api-app-configuration#using-a-custom-app-id-uri-for-a-web-api).
In App Service, configure the same settings using double underscores, for example
`AzureAd__ClientId`. The client ID and tenant ID are identifiers rather than client secrets.
Existing `AzureAdB2C` settings are no longer used.

`AzureAd:CertificateRelativePath` must resolve to the private PFX file relative to the API's
application output directory. Ensure the file is available there when running the API; do not
commit the private certificate or its password.

The API also requires `AzureOpenAI:Endpoint` and `AzureOpenAI:DeploymentName`. They are present in
the default application settings; use User Secrets to override them if your Azure resource differs:

```sh
dotnet user-secrets set "AzureOpenAI:Endpoint" "<azure-openai-endpoint>" --project API/API.csproj
dotnet user-secrets set "AzureOpenAI:DeploymentName" "<deployment-name>" --project API/API.csproj
```

The MongoDB connection string and database name are configured under `MongoDbSettings` in
`API/appsettings.json`. Update them for your local MongoDB instance if needed.

Start the API with the HTTPS launch profile:

```sh
dotnet run --project API/API.csproj --launch-profile https
```

The API listens on `https://localhost:7191` and `http://localhost:5214`. In Development, its OpenAPI
document is available at `/openapi/v1.json`.

To validate the tenant configuration, request an Entra ID access token for the API's scope and
call the running API.

## Run the Angular client

The Angular application is in `App/ClientApp`. To run it independently from the API:

```sh
cd App/ClientApp
npm install
npx ng serve
```

Open [http://localhost:4200](http://localhost:4200). This starts only the Angular development
server, not the API. See [App/ClientApp/README.md](App/ClientApp/README.md) for VS Code launch
instructions.

## Run from VS Code

Open the repository root in VS Code and use **Run and Debug** (`F5`):

- **App** builds the Angular client and ASP.NET Core host, then serves the built client at
  `https://localhost:4200`. The build task runs `ng build`; Angular CLI must be available on the
  task shell's `PATH`.
- **API** builds and starts the API. Configure Azure and MongoDB first.

Launch configurations are in `.vscode/launch.json`; build tasks are in `.vscode/tasks.json`.

## Issue and PR automation

GitHub Actions can add the `api-ready` label to issues linked from a merged PR and create a
frontend-integration issue when a qualifying backend issue closes.

### Link and label a backend issue

1. Add the `back-end` label to the backend issue.
2. In the PR's merge commit message, include both a closing reference and `api-ready`. For example:

   ```text
   Closes #12
   api-ready
   ```

   The merge workflow checks the **merge commit message** for these strings. A closing reference in
   the PR description alone may not cause this workflow to add `api-ready`.
3. Merge the PR. GitHub processes the closing reference, and the workflow adds `api-ready` to the
   linked issue.
4. When the issue is closed and has both `back-end` and `api-ready`, the workflow creates a
   frontend integration issue labeled `frontend` and `integration`. It avoids creating a duplicate
   for the same backend issue.

The workflows are `.github/workflows/label-linked-issues-on-merge.yml` and
`.github/workflows/spawn-frontend-integration.yaml`. The latter can optionally assign the generated
issue with the `FE_ASSIGNEE` repository variable and add it to a GitHub Project using the
`FE_AUTOMATION_TOKEN`, `FE_PROJECT_ID`, `FE_STATUS_FIELD_ID`, and `FE_TODO_OPTION_ID` repository
secrets.

### Draft a frontend backlog

Use the [frontend-pbl skill](.github/skills/frontend-pbl/SKILL.md), or ask Copilot to create a
frontend product backlog for a feature. The skill prepares a scratch draft for review and waits for
explicit approval before creating GitHub issues. By default, drafts are stored in the Git-ignored
`.github/skills/frontend-pbl/scratch/` directory.

## Project structure

- `API` — ASP.NET Core API, controllers, startup, and OpenAPI configuration
- `App` — ASP.NET Core host for the built Angular client
- `App/ClientApp` — Angular frontend
- `Command` and `Query` — chat commands and queries
- `Data` — MongoDB data access and session mapping
- `Intelligence` — Azure OpenAI, Azure authentication, and document-reading tools
- `Mediator` — command/query dispatch
