import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(254)
  .transform((value) => value.toLowerCase());
export const SignupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter at least 2 characters for your name.")
      .max(80),
    email: emailSchema,
    password: z
      .string()
      .min(10, "Use at least 10 characters for your password.")
      .max(128),
    confirmPassword: z.string().max(128),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });
export const LoginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128),
});
