# Shared Validation Helpers (`src/shared/validation`)

Lightweight parameter and identifier validation utilities shared across controllers and services.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `uuid.ts` | `isUUID(value)` | Regex check validating RFC-style UUID strings (`^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i`). |
