import type { User } from "better-auth";

export const ADMIN_EMAIL = "clotet89@gmail.com";

export function isAdmin(
	user: Pick<User, "email" | "emailVerified"> | null | undefined,
): boolean {
	return (
		user?.emailVerified === true && user.email.toLowerCase() === ADMIN_EMAIL
	);
}
