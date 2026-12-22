// What the server adds before </body> of the app page. The live-site check (scripts/verify-production.mjs) and its test
// build the expected page from this same line, so a script tag added here can never make the live check fail again.
export const BODY_TAIL = '<script src="/external-watch-link.js" defer></script><script src="/watch-live.js" defer></script>';
