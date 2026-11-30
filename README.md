# TechNara

An electronics storefront with a React frontend and ASP.NET Core API.

## Project layout

- `frontend/` - React + Vite frontend
- `backend/` - .NET solution and API/application/domain/infrastructure projects

## Run locally

Start PostgreSQL from the project root (Docker Desktop must be running):

```powershell
$env:POSTGRES_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host "Choose a local PostgreSQL password" -AsSecureString)).Password
docker compose up -d postgres
```

In the same PowerShell window, configure the API and start it:

```powershell
$env:ConnectionStrings__Default = "Host=localhost;Port=5432;Database=technara;Username=technara;Password=$env:POSTGRES_PASSWORD"
$env:DOTNET_ROLL_FORWARD = "Major"
dotnet run --project ".\backend\TechNara.API\TechNara.API.csproj" --launch-profile http
```

Start the frontend in a second terminal:

```powershell
cd ".\frontend"
npm run dev -- --host 127.0.0.1
```

The frontend is available at `http://127.0.0.1:5173`. The API runs at
`http://localhost:5177`; its endpoint overview is at `/api` and its interactive
documentation is at `/swagger` (in Development). API routes are under `/api`,
for example `/api/products`. Administrators sign in at
`http://127.0.0.1:5173/admin/login`; the protected dashboard is at
`http://127.0.0.1:5173/admin/dashboard`. Dashboard metrics are served by the
administrator-only `GET /api/admin/dashboard` endpoint. Customer management is
available at `http://127.0.0.1:5173/admin/customers`, with detail pages under
`/admin/customers/{customerId}` and administrator-only APIs under
`/api/v1/admin/customers`. The customer list refreshes automatically while
open.

Customer registration accepts an optional phone number. The API stores
registration/login timestamps and customer activity, and audits registration,
successful login, profile changes, account status changes, and administrator
notifications. Customer passwords are excluded from all admin responses.

## Customer authentication and PostgreSQL

The API requires PostgreSQL in every environment and no longer silently falls
back to an in-memory database. The local Compose service stores data in the
`technara-postgres-data` volume, which survives API restarts, container restarts,
and computer restarts. Keep the same `ConnectionStrings__Default` for both
registration and login. Configure `InitialAdmin__Email` and
`InitialAdmin__Password` only when provisioning the administrator.

Accounts created while running the former in-memory development setup cannot be
recovered after that API process has stopped; in-memory data was never written
to PostgreSQL. New accounts registered after connecting PostgreSQL persist
across logouts and restarts.

The first administrator is provisioned only when both `InitialAdmin__Email`
and `InitialAdmin__Password` are configured. Do not use a default or
development password.

Password recovery requires SMTP configuration through `Email__SmtpHost`,
`Email__SmtpPort`, `Email__Username`, `Email__Password`, `Email__FromAddress`,
and `Email__EnableSsl`. Set `Frontend__BaseUrl` to the public frontend origin
when it differs from the local development URL. Reset links are single-use,
expire after one hour, and are stored as hashes.
