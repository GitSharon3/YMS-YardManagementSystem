# Contributing

Thanks for your interest in contributing.

## Setup

- Frontend lives in `yms-frontend/`
- Backend lives in `yms-backend/`

## Guidelines

- Keep changes focused and small.
- Run formatting/linting/tests when applicable.

### Frontend

```bash
cd yms-frontend
npm run lint
npm test
```

### Backend

```bash
cd yms-backend/src/Yms.Api
dotnet build
```

## Security

Do not commit secrets (API keys, passwords, tokens). Use environment-specific configuration locally.
