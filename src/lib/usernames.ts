// Sign-in is by username. The account system needs an email-shaped id, so each
// username maps to one fixed internal address that never receives mail.
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@gms.local`;
}
