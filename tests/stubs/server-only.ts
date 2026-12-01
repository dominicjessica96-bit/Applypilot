// Stand-in for the `server-only` guard in tests. The real package throws when
// imported outside a React Server Component environment; Vitest runs plain
// Node, so aliasing it here keeps server modules importable.
export {};
