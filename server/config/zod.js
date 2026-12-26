import { z } from 'zod'

// ---------- Reusable fields ----------
const username = z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters long")
    .max(30, "Username must be at most 30 characters long")
    .regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers and underscores")

const email = z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email format")

const strongPassword = (minLength) =>
    z
        .string()
        .min(minLength, `Password must be at least ${minLength} characters long`)
        .max(10, "Password must be at most 10 characters long") 
        .regex(/[a-z]/, "Password must containowercase letter")
        .regex(/[A-Z]/, "Password must contain an upp a lercase letter")
        .regex(/[0-9]/, "Password must contain a number")
        .regex(/[^a-zA-Z0-9]/, "Password must contain a special character")

const passwordsMatch = (data) => data.password === data.confirmPassword
const mismatch = { message: "Passwords do not match", path: ["confirmPassword"] }


export const registerUserSchema = z
    .object({
        username,
        email,
        password: strongPassword(8),
        confirmPassword: z.string(),
    })
    .refine(passwordsMatch, mismatch)

