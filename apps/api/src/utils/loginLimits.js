// An account allows this many wrong passwords in each window, whatever address they come from.
export const MAX_LOGIN_ATTEMPTS = 10;
export const LOGIN_WINDOW_MINUTES = 15;
// Shown for every failed sign-in, so it never says whether the account exists, is paused, or had the right password.
export const LOGIN_FAILED = `Invalid workplace, email or password. After ${MAX_LOGIN_ATTEMPTS} wrong tries, an account is paused for up to ${LOGIN_WINDOW_MINUTES} minutes.`;
