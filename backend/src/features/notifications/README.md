# Notifications (`src/features/notifications`)

Authenticated user notification inbox listing and read-state management.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `notifications.module.ts` | `NotificationsModule` | Registers `NotificationsController` and exports `NotificationsService`. |
| `notifications.controller.ts` | `NotificationsController` (`me`, `SessionGuard`): `GET /me/notifications`, `PATCH /me/notifications/:id`, `POST /me/notification-read-batches` | Lists paginated notifications (with optional `type` and `read` filters plus `unreadCount` metadata) and marks individual notifications or batches/all notifications as read. |
| `notifications.service.ts` | `NotificationsService` | Executes repeatable-read paginated queries and transactional read-timestamp updates locked via `lockReaderUsers`. |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
