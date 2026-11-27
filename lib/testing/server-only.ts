// Test-only stub for the `server-only` marker package.
//
// The real package throws when imported outside a React Server Component bundle.
// Vitest runs the server modules directly in Node, so `vitest.config.ts` aliases
// `server-only` to this empty module. Only the import-time guard is removed; all
// module logic still executes exactly as it does on the server.
export {};
