import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import type {
  Principal,
  SettingsPatch,
  UserSettings,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { UsersService } from "./users.service";

const DEFAULT_SETTINGS: Omit<UserSettings, "version"> = {
  appearance: {
    profile: {
      color: "#d5deeb",
      font: "",
      shape: "Circle",
      card: "Default",
      colorStyle: "Solid color",
      ring: false,
      buttonFill: "",
      buttonOutline: "",
    },
    site: {
      version: 2,
      name: "Daylight",
      values: null,
      mode: "light",
    },
  },
  privacy: {
    publicProfile: true,
    showComments: true,
    showPosts: true,
    showStatistics: true,
    showMangaTypes: true,
    showGenres: true,
    showReadingLog: true,
    enableWall: true,
  },
  notifications: {
    commentReplies: true,
    wallPosts: true,
    commentMentions: true,
    likes: true,
    dislikes: true,
    newFollowers: true,
    directMessages: true,
    postsFromPeopleYouFollow: true,
    reviewsFromPeopleYouFollow: true,
    postsInCategoriesYouFollow: true,
    listSaves: true,
    allowDirectMessages: true,
    allowGroupChatInvites: true,
    newChapters: true,
  },
  discovery: {
    ratings: ["safe", "suggestive"],
    excludedGenreIds: [],
    excludedTagIds: [],
    sectionOrder: [
      "trending",
      "most_bookmarked",
      "account_prompt",
      "popular",
      "top_rated",
    ],
    hiddenSections: [],
    types: [],
    medium: "novel",
    autoReading: "when_bookmarked",
  },
};

type SettingsRow = {
  appearance: UserSettings["appearance"];
  privacy: UserSettings["privacy"];
  notifications: UserSettings["notifications"];
  discovery: UserSettings["discovery"];
  version: number;
};

@Injectable()
export class UserSettingsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private mapRow(row: SettingsRow): UserSettings {
    return {
      appearance: { ...DEFAULT_SETTINGS.appearance, ...row.appearance },
      privacy: { ...DEFAULT_SETTINGS.privacy, ...row.privacy },
      notifications: {
        ...DEFAULT_SETTINGS.notifications,
        ...row.notifications,
      },
      discovery: { ...DEFAULT_SETTINGS.discovery, ...row.discovery },
      version: row.version,
    };
  }

  async getSettings(p: Principal): Promise<UserSettings> {
    return this.db.transaction(async (tx) => {
      await this.users.assertSession(tx, p);
      const now = this.clock.now();
      await tx.$executeRaw`
        INSERT INTO user_settings (user_id, appearance, privacy, notifications, discovery, version, created_at, updated_at)
        VALUES (
          ${p.userId}::uuid,
          ${JSON.stringify(DEFAULT_SETTINGS.appearance)}::jsonb,
          ${JSON.stringify(DEFAULT_SETTINGS.privacy)}::jsonb,
          ${JSON.stringify(DEFAULT_SETTINGS.notifications)}::jsonb,
          ${JSON.stringify(DEFAULT_SETTINGS.discovery)}::jsonb,
          1,
          ${now},
          ${now}
        )
        ON CONFLICT (user_id) DO NOTHING
      `;
      const [row] = await tx.$queryRaw<SettingsRow[]>`
        SELECT appearance, privacy, notifications, discovery, version
        FROM user_settings WHERE user_id = ${p.userId}::uuid
      `;
      return this.mapRow(row);
    });
  }

  async updateSettings(
    p: Principal,
    patch: SettingsPatch,
  ): Promise<UserSettings> {
    return this.db.transaction(async (tx) => {
      await this.users.assertSession(tx, p);
      const now = this.clock.now();
      await tx.$executeRaw`
        INSERT INTO user_settings (user_id, appearance, privacy, notifications, discovery, version, created_at, updated_at)
        VALUES (
          ${p.userId}::uuid,
          ${JSON.stringify(DEFAULT_SETTINGS.appearance)}::jsonb,
          ${JSON.stringify(DEFAULT_SETTINGS.privacy)}::jsonb,
          ${JSON.stringify(DEFAULT_SETTINGS.notifications)}::jsonb,
          ${JSON.stringify(DEFAULT_SETTINGS.discovery)}::jsonb,
          1,
          ${now},
          ${now}
        )
        ON CONFLICT (user_id) DO NOTHING
      `;
      const [current] = await tx.$queryRaw<SettingsRow[]>`
        SELECT appearance, privacy, notifications, discovery, version
        FROM user_settings WHERE user_id = ${p.userId}::uuid FOR UPDATE
      `;
      if (current.version !== patch.expectedVersion) {
        throw new ApiFailure(
          409,
          "VERSION_409",
          "Settings were modified elsewhere. Reload and try again.",
        );
      }

      const nextAppearance = patch.appearance ?? current.appearance;
      const nextPrivacy = patch.privacy ?? current.privacy;
      const nextNotifications = patch.notifications ?? current.notifications;
      const nextDiscovery = patch.discovery ?? current.discovery;

      const [updated] = await tx.$queryRaw<SettingsRow[]>`
        UPDATE user_settings
        SET appearance = ${JSON.stringify(nextAppearance)}::jsonb,
            privacy = ${JSON.stringify(nextPrivacy)}::jsonb,
            notifications = ${JSON.stringify(nextNotifications)}::jsonb,
            discovery = ${JSON.stringify(nextDiscovery)}::jsonb,
            version = version + 1,
            updated_at = ${now}
        WHERE user_id = ${p.userId}::uuid
        RETURNING appearance, privacy, notifications, discovery, version
      `;
      return this.mapRow(updated);
    });
  }
}
