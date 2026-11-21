import { z } from "zod";

export const DISPLAY_NAME_MIN = 1;
export const DISPLAY_NAME_MAX = 80;
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(320)
  .email()
  .transform((value) => value.toLowerCase());

export const displayNameSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().min(DISPLAY_NAME_MIN).max(DISPLAY_NAME_MAX));

export const passwordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

export const themePreferenceSchema = z.enum(["system", "light", "dark"]);
export type ThemePreference = z.infer<typeof themePreferenceSchema>;

export const userSchema = z.object({
  id: z.string().min(1),
  email: emailSchema,
  displayName: displayNameSchema,
  emailVerified: z.boolean(),
  image: z.string().nullable().optional(),
});

export type User = z.infer<typeof userSchema>;

export const workspaceSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  ownerUserId: z.string().min(1),
  storageUsedBytes: z.number().int().nonnegative(),
  storageQuotaBytes: z.number().int().positive(),
});

export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;

export const provisioningStatusSchema = z.enum(["ready", "pending", "failed"]);
export type ProvisioningStatus = z.infer<typeof provisioningStatusSchema>;

export const meSchema = z.object({
  user: userSchema,
  workspace: workspaceSummarySchema.nullable(),
  provisioning: z.object({
    status: provisioningStatusSchema,
    message: z.string().optional(),
  }),
  preferences: z.object({
    theme: themePreferenceSchema,
    lastPageId: z.string().nullable(),
  }),
});

export type Me = z.infer<typeof meSchema>;

export const updateMeSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    theme: themePreferenceSchema.optional(),
  })
  .refine((value) => value.displayName !== undefined || value.theme !== undefined, {
    message: "At least one preference must be provided.",
  });

export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const signUpInputSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const signInInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX),
});

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: passwordSchema,
});
