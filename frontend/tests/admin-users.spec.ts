import { expect, test } from "@playwright/test";

const admin = { id: "admin-id", username: "admin", displayName: "Admin", email: "admin@local.com", role: "admin", status: "active", isSuperAdmin: true, version: 1 };
const member = {
  id: "member-id", username: "linh", displayName: "Trần Linh", email: "linh@example.test",
  role: "member", status: "locked", version: 2, bio: "My profile bio.",
  penName: "Linh Stories", avatarUrl: "/test-avatar.png", createdAt: "2026-11-17T09:00:00Z",
};

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/auth/refresh", (route) => route.fulfill({
    json: { success: true, data: { user: admin, accessToken: "test-token" }, meta: {} },
  }));
  await page.route("**/api/v1/admin/users?**", (route) => route.fulfill({
    json: { success: true, data: [admin, member], meta: { hasNext: false } },
  }));
  await page.route("**/api/v1/admin/users/by-username/linh", (route) => route.fulfill({
    json: { success: true, data: member, meta: {} },
  }));
  await page.route("**/test-avatar.png", (route) => route.abort());
  await page.goto("/admin/users");
});

test("filters the directory and opens the locked member's profile", async ({ page }) => {
  const roleFilter = page.getByRole("combobox", { name: "Role", exact: true });
  await expect(roleFilter.locator("option")).toHaveText(["All roles", "Member", "Admin"]);
  await roleFilter.selectOption("member");
  const search = page.getByRole("searchbox", { name: "Search users" });
  await search.fill("tran linh");
  const row = page.getByRole("row").filter({ hasText: member.email });
  await expect(row).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);

  const avatar = row.locator(".admin-avatar-placeholder");
  await expect(avatar).toBeVisible();
  const circle = await avatar.boundingBox();
  const icon = await avatar.locator("svg").boundingBox();
  expect(circle).not.toBeNull();
  expect(icon).not.toBeNull();
  expect(Math.abs(circle!.x + circle!.width / 2 - icon!.x - icon!.width / 2)).toBeLessThan(1);
  expect(Math.abs(circle!.y + circle!.height / 2 - icon!.y - icon!.height / 2)).toBeLessThan(1);

  const details = row.getByRole("link", { name: "View details for Trần Linh" });
  await expect(details).toHaveAttribute("href", "/u/linh");
  await details.click();
  await expect(page).toHaveURL(/\/u\/linh$/);
  const profile = page.getByRole("main");
  await expect(profile.getByRole("heading", { name: member.displayName, exact: true })).toBeVisible();
  await expect(profile.getByText("Member since 11/17/2026")).toBeVisible();
  await expect(profile.getByText("@linh", { exact: true })).toHaveCount(0);
  await expect(profile.getByRole("button", { name: "Edit display name" })).toHaveCount(0);
  await expect(profile.locator(".profile-banner")).toBeVisible();
  await expect(profile.locator(".profile-connections")).toBeVisible();
  await expect(profile.locator(".profile-links")).toBeVisible();
  await expect(profile.getByRole("heading", { name: "Reading statistics" })).toBeVisible();
  await expect(profile.getByLabel("Reading activity over the last year")).toBeVisible();
  await expect(profile.getByRole("heading", { name: "Reputation", level: 2 })).toBeVisible();
  await expect(profile.getByText("Sample data", { exact: true })).toHaveCount(0);
  await expect(profile.locator(".avatar-placeholder")).toBeVisible();
  await expect(profile.getByText(member.bio)).toBeVisible();
  await expect(profile.getByText(member.penName, { exact: true })).toHaveCount(0);
  await expect(profile.getByText("Locked account")).toBeVisible();
});

test("changes role inline and protects the super admin", async ({ page }) => {
  await page.route("**/api/v1/admin/users/member-id/role", async (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ role: "admin", expectedVersion: member.version });
    await route.fulfill({ json: { success: true, data: { ...member, role: "admin", version: 3 }, meta: {} } });
  });
  await expect(page.getByRole("combobox", { name: "Role for Admin", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Change role/ })).toHaveCount(0);
  const select = page.getByRole("combobox", { name: "Role for Trần Linh" });
  await expect(select.locator("option")).toHaveText(["Member", "Admin"]);
  await select.selectOption("admin");
  await expect(select).toHaveValue("admin");
  await expect(page.getByText("Role updated for Trần Linh.")).toBeVisible();
});

test("another admin can filter, view and manage status with read-only roles", async ({ page }) => {
  const otherAdmin = { ...admin, id: "other-admin", email: "other-admin@example.test", isSuperAdmin: false };
  const active = { ...member, status: "active", violations: 2 };
  await page.route("**/api/v1/auth/refresh", route => route.fulfill({
    json: { success: true, data: { user: otherAdmin, accessToken: "test-token" }, meta: {} },
  }));
  await page.route("**/api/v1/admin/users?**", route => route.fulfill({
    json: { success: true, data: [admin, active], meta: { hasNext: false } },
  }));
  await page.reload();

  const status = page.getByRole("combobox", { name: "Status", exact: true });
  await expect(status.locator("option")).toHaveText(["All statuses", "Active", "Locked"]);
  await status.selectOption("active");
  const row = page.getByRole("row").filter({ hasText: member.email });
  await expect(row).toBeVisible();
  await expect(row.getByText("Flagged")).toHaveCount(0);
  await expect(row.getByRole("combobox", { name: "Role for Trần Linh" })).toBeDisabled();
  await expect(row.getByRole("link", { name: "View details for Trần Linh" })).toBeVisible();
  await row.getByRole("button", { name: "Lock Trần Linh" }).click();
  await expect(page.getByRole("dialog", { name: "Lock account" })).toBeVisible();
});

test("deletes a member account from the directory after confirmation while protecting super admin", async ({ page }) => {
  let deleted = false;
  await page.route("**/api/v1/admin/users?**", (route) => route.fulfill({
    json: { success: true, data: deleted ? [admin] : [admin, member], meta: { hasNext: false } },
  }));
  await page.route(`**/api/v1/admin/users/${member.id}?*`, async (route) => {
    expect(route.request().method()).toBe("DELETE");
    expect(new URL(route.request().url()).searchParams.get("expectedVersion")).toBe(String(member.version));
    deleted = true;
    await route.fulfill({
      json: { success: true, data: { id: member.id, deleted: true }, meta: {} },
    });
  });
  await page.reload();

  await expect(page.getByRole("button", { name: `Delete ${admin.displayName}`, exact: true })).toBeDisabled();
  const deleteBtn = page.getByRole("button", { name: `Delete ${member.displayName}`, exact: true });
  await expect(deleteBtn).toBeEnabled();
  await deleteBtn.click();

  const dialog = page.getByRole("dialog", { name: "Delete account" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Confirm delete", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText(`Account deleted for ${member.displayName}.`)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: member.email })).toHaveCount(0);
});

test("only admin@local.com can delete other admin accounts; regular admins cannot delete each other", async ({ page }) => {
  const otherAdmin = { ...admin, id: "other-admin", username: "otheradmin", displayName: "Other Admin", email: "other-admin@example.test", isSuperAdmin: false };
  const secondAdmin = { ...admin, id: "second-admin", username: "secondadmin", displayName: "Second Admin", email: "second-admin@example.test", isSuperAdmin: false };
  let secondAdminDeleted = false;
  let currentActor = otherAdmin;

  await page.route("**/api/v1/auth/refresh", (route) => route.fulfill({
    json: { success: true, data: { user: currentActor, accessToken: "test-token" }, meta: {} },
  }));
  await page.route("**/api/v1/me", (route) => route.fulfill({
    json: { success: true, data: currentActor, meta: {} },
  }));
  await page.route("**/api/v1/admin/users?**", (route) => route.fulfill({
    json: {
      success: true,
      data: secondAdminDeleted ? [admin, otherAdmin, member] : [admin, otherAdmin, secondAdmin, member],
      meta: { hasNext: false },
    },
  }));
  await page.route(`**/api/v1/admin/users/${secondAdmin.id}?*`, async (route) => {
    expect(route.request().method()).toBe("DELETE");
    secondAdminDeleted = true;
    await route.fulfill({
      json: { success: true, data: { id: secondAdmin.id, deleted: true }, meta: {} },
    });
  });

  // 1. Regular admin cannot delete any admin account (only member)
  await page.reload();
  await expect(page.getByRole("button", { name: "Delete Second Admin", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Delete Admin", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Delete Other Admin", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: `Delete ${member.displayName}`, exact: true })).toBeEnabled();

  // 2. admin@local.com CAN delete another admin account
  currentActor = admin;
  await page.reload();
  await expect(page.getByRole("button", { name: "Delete Admin", exact: true })).toBeDisabled();
  const deleteSecond = page.getByRole("button", { name: "Delete Second Admin", exact: true });
  await expect(deleteSecond).toBeEnabled();
  await deleteSecond.click();
  await page.getByRole("dialog", { name: "Delete account" }).getByRole("button", { name: "Confirm delete", exact: true }).click();
  await expect(page.getByText("Account deleted for Second Admin.")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: secondAdmin.email })).toHaveCount(0);
});

test("keeps account status confirmation and fits the viewport", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "User management" })).toBeVisible();
  const unlock = page.getByRole("button", { name: "Unlock Trần Linh" });
  await unlock.click();
  const dialog = page.getByRole("dialog", { name: "Unlock account" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(unlock).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the profile owner gets editing controls and saves bio through the account API", async ({ page }) => {
  let account = { ...admin, bio: "Original bio", avatarUrl: null as string | null, bannerUrl: null };
  const assetId = "c588f255-f85b-4186-9f23-bb4925e0f8c4";
  await page.route("**/api/v1/auth/refresh", route => route.fulfill({
    json: { success: true, data: { user: account, accessToken: "test-token" }, meta: {} },
  }));
  await page.route("**/api/v1/media/uploads", async route => {
    expect(route.request().postDataJSON()).toMatchObject({ purpose: "avatar", contentType: "image/png" });
    await route.fulfill({ json: { success: true, data: {
      assetId, upload: { url: `/api/v1/media/uploads/${assetId}/local-file`, fields: {} },
    }, meta: {} } });
  });
  await page.route(`**/api/v1/media/uploads/${assetId}/*`, route => route.fulfill({
    json: { success: true, data: {}, meta: {} },
  }));
  await page.route(/\/api\/v1\/admin\/users\/by-username\/admin$/i, (route) => route.fulfill({
    json: { success: true, data: account, meta: {} },
  }));
  await page.route("**/api/v1/me", async (route) => {
    if (route.request().method() === "PATCH") {
      const patch = route.request().postDataJSON();
      if (account.version === 1) {
        expect(patch).toEqual({ bio: "Updated bio", expectedVersion: 1 });
        account = { ...account, bio: "Updated bio", version: 2 };
      } else if (account.version === 2) {
        expect(patch).toEqual({ avatarId: assetId, expectedVersion: 2 });
        account = { ...account, avatarUrl: "/test-avatar.png", version: 3 };
      } else {
        expect(patch).toEqual({ displayName: "NovelVerse Admin", expectedVersion: 3 });
        account = { ...account, displayName: "NovelVerse Admin", version: 4 };
      }
    }
    await route.fulfill({ json: { success: true, data: account, meta: {} } });
  });
  await page.goto("/u/ADMIN");
  const profile = page.getByRole("main");
  await expect(profile.getByRole("button", { name: /^(Follow|Block|Report)$/ })).toHaveCount(0);
  await expect(profile.getByRole("button", { name: "View avatar" })).toBeVisible();
  await expect(profile.getByRole("button", { name: "View banner" })).toBeAttached();
  await profile.getByRole("button", { name: "Edit bio" }).click();
  await profile.getByLabel("Bio", { exact: true }).fill("Updated bio");
  await profile.getByRole("button", { name: "Save", exact: true }).click();
  await expect(profile.getByText("Updated bio")).toBeVisible();
  await page.reload();
  await expect(profile.getByText("Updated bio")).toBeVisible();
  await profile.getByRole("button", { name: "View avatar" }).click();
  const avatar = page.getByRole("dialog", { name: "Profile avatar" });
  await avatar.getByLabel("Change avatar").setInputFiles({
    name: "avatar.png", mimeType: "image/png", buffer: Buffer.from("test image"),
  });
  await expect(avatar.getByAltText("Profile avatar")).toHaveAttribute("src", "/test-avatar.png");
  await avatar.getByRole("button", { name: "Close" }).click();
  await profile.getByRole("button", { name: "Edit display name" }).click();
  const name = profile.getByRole("textbox", { name: "Display name" });
  await expect(name).toHaveValue(admin.displayName);
  await name.fill("NovelVerse Admin");
  await profile.getByRole("button", { name: "Save", exact: true }).click();
  await expect(profile.getByRole("heading", { name: "NovelVerse Admin", exact: true })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/u\/ADMIN$/);
  await expect(profile.getByRole("heading", { name: "NovelVerse Admin", exact: true })).toBeVisible();
});

test("a visitor uses server follow, report and block actions", async ({ page }) => {
  const target = { ...member, status: "active" };
  await page.route("**/api/v1/admin/users/by-username/linh", (route) => route.fulfill({
    json: { success: true, data: target, meta: {} },
  }));
  for (const kind of ["follows", "blocks"]) {
    await page.route(`**/api/v1/me/${kind}?**`, (route) => route.fulfill({
      json: { success: true, data: [], meta: { hasNext: false } },
    }));
    await page.route(`**/api/v1/me/${kind}/${target.id}`, async (route) => {
      expect(route.request().method()).toBe("PUT");
      expect(route.request().postDataJSON()).toEqual({});
      await route.fulfill({ json: { success: true, data: null, meta: {} } });
    });
  }
  await page.route("**/api/v1/reports", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ target: { type: "user", id: target.id }, reason: "Spam" });
    await route.fulfill({ json: { success: true, data: {}, meta: {} } });
  });
  await page.goto("/u/linh");
  const profile = page.getByRole("main");
  await expect(profile.getByRole("button", { name: "Edit bio" })).toHaveCount(0);
  await profile.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(profile.getByRole("button", { name: "Following", exact: true })).toBeVisible();
  await profile.getByRole("button", { name: "Report", exact: true }).click();
  const report = page.getByRole("dialog", { name: "Report" });
  await report.getByRole("button", { name: "Submit report" }).click();
  await expect(report.getByText("Report submitted.")).toBeVisible();
  await report.getByRole("button", { name: "Close" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await profile.getByRole("button", { name: "Block", exact: true }).click();
  await expect(profile.getByRole("button", { name: "Unblock" })).toBeVisible();
  await expect(profile.getByRole("button", { name: "Follow", exact: true })).toBeDisabled();
});
