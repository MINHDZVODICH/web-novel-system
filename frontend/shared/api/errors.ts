import { ApiError } from "./client";
export function authorError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "QUOTA_409")
      return "Your workspace has reached 50 draft stories. Publish or remove a draft first.";
    if (error.code === "AUTHOR_403")
      return "You cannot create or edit stories while your author access is restricted.";
    return error.message;
  }
  return error instanceof Error
    ? error.message
    : "The service is currently unavailable.";
}
