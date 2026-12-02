# Policies & Author Terms (`src/features/policies`)

Database-backed policy documents (`author-terms`, `rules`, `privacy`) with immutable revision history and admin editing/restoration endpoints (UC13.3).

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `policies.module.ts` | `PoliciesModule` | Global `@Module` registering `PoliciesController` and `AdminPoliciesController` and exporting `POLICY_ACCESS`. |
| `policies.controller.ts` | `PoliciesController` (`policies`): `GET /api/v1/policies/:slug` | Public read endpoint for `author-terms`, `rules`, and `privacy` (`503 POLICY_503` if unseeded or corrupt). |
| `admin-policies.controller.ts` | `AdminPoliciesController` (`admin/policies`, `SessionGuard`): `GET /admin/policies/:slug`, `PUT /admin/policies/:slug`, `POST /admin/policies/:slug/restorations` | Admin inspection, optimistic `expectedVersion` updates, and restoration to baseline revision `1` for `rules` and `privacy`. |
| `policies.service.ts` | `PoliciesService` | Implements `PolicyAccess` (`getDocument`, `lockCurrent` with `FOR SHARE` for author acceptance transactions). |
| `admin-policies.service.ts` | `AdminPoliciesService` | Validates admin privileges via `ADMIN_WORK_ACCESS`, updates `PolicyDocument`, appends `PolicyRevision`, and writes `policy.update` / `policy.restore` `AuditLog` entries. |
| `policy-document.ts` | `InvalidPolicyDocument`, `parsePolicyDocument` | Validates policy document slug, version, updated timestamp, and structured block tags (`h1`..`p`, `li`, etc.). |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
