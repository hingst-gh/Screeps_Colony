// Bundles every file under src/ into the single dist/main.js that Screeps runs.
import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";

export default {
  input: "src/main.ts",
  output: {
    file: "dist/main.js",
    format: "cjs",
    sourcemap: true,
    exports: "named",
  },
  plugins: [resolve(), typescript({ tsconfig: "./tsconfig.json", outDir: "dist" })],
};
