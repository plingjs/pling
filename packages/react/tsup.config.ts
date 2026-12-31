import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/legacy.tsx"],
  format: ["esm"],
  target: "es2022",
  platform: "browser",
  dts: true,
  sourcemap: true,
  clean: true,
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
  external: [
    "react-dom",
    "@plingjs/core",
    "@plingjs/agent",
    "@plingjs/dom",
    "@plingjs/vanilla",
    "markdown-it",
  ],
  // The legacy entry must not install the Hooks shim (its peer starts at 16.8).
  // Bundle the pinned upstream shim only where imported, while preserving the
  // consumer's React singleton. The shim is CommonJS; convert its require of
  // React to an external ESM bridge instead of a browser-global require.
  // tsup's own external resolver runs before custom plugins. Let this
  // resolver handle the exact "react" specifier and externalize it itself.
  noExternal: ["use-sync-external-store", /^react$/],
  // Ship the upstream production shim; workspace tests still use its normal
  // development entry. No unprovided process global in the shipped browser code.
  define: { "process.env.NODE_ENV": '"production"' },
  esbuildPlugins: [{
    name: "react-shim-esm-bridge",
    setup(build) {
      build.onResolve({ filter: /^react$/ }, (args) => {
        if (args.kind === "require-call" && /[\\/]use-sync-external-store[\\/]/.test(args.importer)) {
          return { path: "react", namespace: "pling-react-shim" };
        }
        return { path: args.path, external: true };
      });
      build.onLoad({ filter: /^react$/, namespace: "pling-react-shim" }, () => ({
        contents: 'export * from "react";',
        loader: "js",
      }));
    },
  }],
  esbuildOptions(options) {
    options.inject = [new URL("./src/react-runtime.ts", import.meta.url).pathname];
    options.tsconfig = undefined;
    options.tsconfigRaw = {
      compilerOptions: {
        jsx: "react",
        jsxFactory: "React.createElement",
        jsxFragment: "React.Fragment",
      },
    };
  },
});
