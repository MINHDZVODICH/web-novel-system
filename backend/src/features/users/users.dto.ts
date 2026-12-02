import { z } from "zod";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type {
  PasswordInput,
  ProfilePatch,
  SettingsPatch,
} from "../../shared/contracts/auth";

const passwordRule = z
  .string()
  .regex(/^(?=.*[A-Za-z])(?=.*[0-9])[\x21-\x7e]{8,128}$/);

const profilePatchSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    username: z
      .string()
      .trim()
      .regex(/^(?!.*_.*_)[A-Za-z0-9_]{3,22}$/)
      .optional(),
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
    currentPassword: z.string().min(1).max(128).optional(),
    displayName: z.string().trim().min(1).max(100).optional(),
    penName: z.string().trim().max(100).nullable().optional(),
    bio: z.string().trim().max(2500).optional(),
    avatarId: z.uuid().nullable().optional(),
    bannerId: z.uuid().nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.username === undefined && v.email === undefined) ||
      Boolean(v.currentPassword),
    {
      message: "currentPassword is required when changing username or email.",
      path: ["currentPassword"],
    },
  );

const passwordInputSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordRule,
  })
  .strict();

export const customizationSchema = z
  .object({
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    font: z.enum([
      "",
      "Lora",
      "JetBrains Mono",
      "Space Grotesk",
      "Baloo 2",
      "Zilla Slab",
      "Bebas Neue",
      "Cinzel",
      "Orbitron",
      "Dancing Script",
      "Pacifico",
      "Permanent Marker",
      "Caveat",
      "Bangers",
      "UnifrakturCook",
      "Press Start 2P",
    ]),
    shape: z.enum([
      "Circle",
      "Rounded",
      "Square",
      "Squircle",
      "Hexagon",
      "Diamond",
      "Flower",
    ]),
    card: z.enum(["Default", "Solid card", "Gradient card"]),
    colorStyle: z.enum(["Solid color", "Gradient", "Animated gradient"]),
    ring: z.boolean(),
    buttonFill: z.string().regex(/^(#[0-9a-fA-F]{6})?$/),
    buttonOutline: z.string().regex(/^(#[0-9a-fA-F]{6})?$/),
  })
  .strict();

const siteThemeSchema = z
  .object({
    version: z.literal(2),
    name: z.enum([
      "Daylight",
      "Custom",
      "Kasumi",
      "Yoru",
      "Kuro",
      "Ash",
      "Ember",
      "Sakura",
      "Matcha",
      "Amethyst",
      "Kōhī",
    ]),
    values: z
      .tuple([
        z.number().min(0).max(360),
        z.number().min(0).max(40),
        z.number().min(2).max(24),
        z.number().min(0).max(360),
        z.number().min(0).max(100),
      ])
      .nullable(),
    mode: z.enum(["light", "dark"]),
  })
  .strict();

const sectionEnum = z.enum([
  "trending",
  "most_bookmarked",
  "account_prompt",
  "popular",
  "top_rated",
  "complete_bingeable",
  "latest_lists",
  "updated",
  "added",
  "popular_lists",
]);

const settingsPatchSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    appearance: z
      .object({
        profile: customizationSchema,
        site: siteThemeSchema,
      })
      .strict()
      .optional(),
    privacy: z
      .object({
        publicProfile: z.boolean(),
        showComments: z.boolean(),
        showPosts: z.boolean(),
        showStatistics: z.boolean(),
        showMangaTypes: z.boolean(),
        showGenres: z.boolean(),
        showReadingLog: z.boolean(),
        enableWall: z.boolean(),
      })
      .strict()
      .optional(),
    notifications: z
      .object({
        commentReplies: z.boolean(),
        wallPosts: z.boolean(),
        commentMentions: z.boolean(),
        likes: z.boolean(),
        dislikes: z.boolean(),
        newFollowers: z.boolean(),
        directMessages: z.boolean(),
        postsFromPeopleYouFollow: z.boolean(),
        reviewsFromPeopleYouFollow: z.boolean(),
        postsInCategoriesYouFollow: z.boolean(),
        listSaves: z.boolean(),
        allowDirectMessages: z.boolean(),
        allowGroupChatInvites: z.boolean(),
        newChapters: z.boolean(),
      })
      .strict()
      .optional(),
    discovery: z
      .object({
        ratings: z
          .array(z.enum(["safe", "suggestive", "erotica", "pornographic"]))
          .max(4),
        excludedGenreIds: z.array(z.uuid()).max(100),
        excludedTagIds: z.array(z.uuid()).max(100),
        sectionOrder: z.array(sectionEnum).max(10),
        hiddenSections: z.array(sectionEnum).max(10),
        types: z.array(z.string().max(30)).max(20),
        medium: z.enum(["novel", "comic"]),
        autoReading: z.enum(["never", "when_bookmarked", "always"]),
      })
      .strict()
      .optional(),
  })
  .strict();

const emptyBodySchema = z.object({}).strict();

const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(8),
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => {
      const cleaned = (v || "").replace(/^@+/, "").trim();
      return cleaned || undefined;
    }),
  role: z.enum(["member", "admin"]).optional(),
  status: z.enum(["active", "locked"]).optional(),
});

const updateUserStatusSchema = z
  .object({
    status: z.enum(["active", "locked"]),
    reason: z.string().trim().min(1).max(1000),
    expectedVersion: z.number().int().min(1),
  })
  .strict();

function parseWith<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const k = String(issue.path[0] || "request");
      fields[k] = issue.message;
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

export const parseProfilePatch = (v: unknown): ProfilePatch =>
  parseWith(profilePatchSchema, v) as ProfilePatch;
export const parsePasswordInput = (v: unknown): PasswordInput =>
  parseWith(passwordInputSchema, v);
export const parseSettingsPatch = (v: unknown): SettingsPatch =>
  parseWith(settingsPatchSchema, v) as SettingsPatch;
export const parseEmptyBody = (v: unknown) => parseWith(emptyBodySchema, v);
export const parsePageQuery = (v: unknown) => parseWith(pageQuerySchema, v);
export const parseAdminUsersQuery = (v: unknown) =>
  parseWith(adminUsersQuerySchema, v);
export const parseUpdateUserStatus = (v: unknown) =>
  parseWith(updateUserStatusSchema, v);
