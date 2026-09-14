import { z } from "zod";

export const onboardingSchema = z.object({
  workshopName: z
    .string()
    .min(2, "Workshop name must be at least 2 characters")
    .max(100, "Workshop name must be at most 100 characters")
    .trim(),
  loadSampleData: z.boolean().default(true),
  /**
   * The browser's IANA time zone, sent by the wizard. A workshop that has no
   * time zone yet is formatted in the server's -- UTC on the cloud -- so
   * every date on every page is wrong until someone finds the setting.
   * Validated against the runtime's own zone list, since it goes straight
   * into Intl.DateTimeFormat later.
   */
  timezone: z
    .string()
    .max(64)
    .refine(
      (zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      },
      { message: "Unknown time zone" }
    )
    .optional(),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
