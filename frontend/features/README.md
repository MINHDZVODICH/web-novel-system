# `frontend/features`

Domain-oriented API clients, DTO models, React hooks, and adapters connecting Next.js UI components to the backend `/api/v1` endpoints.

| Subdirectory | Responsibility |
| --- | --- |
| [`author/`](./author/README.md) | Author onboarding, owned work CRUD, publication/visibility mutations, statistics, and taxonomies |
| [`catalog/`](./catalog/README.md) | Public catalog fetching, DTO-to-UI adapters, search, rankings, and Story Advisor catalog mapping |
| [`chapters/`](./chapters/README.md) | Author chapter listing, draft saving, ZIP import, publishing, and scheduling APIs |
| [`media/`](./media/README.md) | Local image validation and pre-signed/local-file media upload completion flow |
| [`reading/`](./reading/README.md) | Public chapter reading endpoint client |
