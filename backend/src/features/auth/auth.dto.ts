import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type {
  RegisterInput,
  LoginInput,
  PasswordInput,
  ResetInput,
  ResetConfirmationInput,
} from "../../shared/contracts/auth";
const passwordRule = z
  .string()
  .regex(/^(?=.*[A-Za-z])(?=.*[0-9])[\x21-\x7e]{8,128}$/);
const register = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^(?!.*_.*_)[A-Za-z0-9_]{3,22}$/),
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    password: passwordRule,
  })
  .strict();
const login = z
  .object({
    login: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(128),
  })
  .strict();
const passwordChange = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordRule,
  })
  .strict();
const resetRequest = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  })
  .strict();
const resetConfirm = z
  .object({
    token: z.string().trim().min(32).max(256),
    newPassword: passwordRule,
  })
  .strict();
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const e of r.error.issues) {
      const k = String(e.path[0] || "request");
      fields[k] =
        k === "password"
          ? "Use 8–128 characters without whitespace, including a letter and a number."
          : "Invalid " + k + ".";
    }
    throw new ApiFailure(
      400,
      "VALIDATION_400",
      "Please check the highlighted fields.",
      { fields },
    );
  }
  return r.data;
}
export const parseRegister = (value: unknown): RegisterInput =>
  parse(register, value);
export const parseLogin = (value: unknown): LoginInput => parse(login, value);
export const parsePasswordChange = (value: unknown): PasswordInput =>
  parse(passwordChange, value);
export const parseResetRequest = (value: unknown): ResetInput =>
  parse(resetRequest, value);
export const parseResetConfirm = (value: unknown): ResetConfirmationInput =>
  parse(resetConfirm, value);
