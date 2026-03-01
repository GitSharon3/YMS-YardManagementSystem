# YMS (Yard Management System)

A full-stack Yard Management System with a React (Vite) frontend and an ASP.NET Core (.NET 8) backend.

## Tech Stack

- Frontend: React, Vite, TypeScript
- Backend: ASP.NET Core Web API (.NET 8), Entity Framework Core
- Database: PostgreSQL

## Project Structure

- `yms-frontend/` - React/Vite app
- `yms-backend/` - .NET solution/projects

## Getting Started

### Prerequisites

- Node.js (LTS recommended)
- .NET SDK 8
- PostgreSQL

### Frontend Setup

```bash
cd yms-frontend
npm install
```

Create `yms-frontend/.env`:

```bash
VITE_API_BASE_URL=http://localhost:5113
```

Run the frontend:

```bash
npm run dev
```

### Backend Setup

Update the backend configuration before running:

- `yms-backend/src/Yms.Api/appsettings.json`
- `yms-backend/src/Yms.Api/appsettings.Development.json`

You must set:

- `ConnectionStrings:DefaultConnection`
- `Jwt:SigningKey`
- (optional) `Smtp:*`
- (optional) `AdminSeed:*`

Run the API:

```bash
cd yms-backend/src/Yms.Api
dotnet restore
dotnet run
```

The API should be available at:

- http://localhost:5113 (or the port shown in the console)

## Notes on Secrets

This repository is intended to be public. Do not commit real credentials.

- Keep `.env` files local (they are ignored by git).
- Use placeholders in `appsettings*.json` and set real values locally.

## Screenshots


