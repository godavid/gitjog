// Csak tesztnek: a `node --test` alatt feloldja az `@/` aliast és a kiterjesztés
// nélküli importokat, hogy a teszt a valódi API-függvényt hívhassa. A tesztben
// ezt kell elsőként importálni, a vizsgált modult pedig `await import()`-tal.
// A `next/cache` helyett átengedő burkoló jön: a Next szerverén kívül nem fut.

import { registerHooks } from "node:module";

const WEB = new URL("..", import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/cache") {
      return { url: "data:text/javascript,export const unstable_cache = f => f", shortCircuit: true };
    }
    // a függőségek saját feloldásához nem nyúlunk
    if (context.parentURL?.includes("/node_modules/")) return nextResolve(specifier, context);
    const cel = specifier.startsWith("@/") ? new URL(specifier.slice(2), WEB).href : specifier;
    const forras = /^(\.{1,2}\/|file:)/.test(cel) && !/\.[cm]?[jt]sx?$/.test(cel);
    return nextResolve(forras ? `${cel}.ts` : cel, context);
  },
});
