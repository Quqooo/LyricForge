import fs from "node:fs";
import path from "node:path";
import cp from "node:child_process";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(rootDir, "dist");

function findEsbuild() {
  const candidates = [
    process.env.ESBUILD_BIN,
    path.join(rootDir, "node_modules", "@esbuild", "win32-x64", "esbuild.exe"),
    path.join(rootDir, "node_modules", ".bin", process.platform === "win32" ? "esbuild.cmd" : "esbuild"),
    path.join(rootDir, "node_modules", "esbuild", "bin", "esbuild"),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const bin = findEsbuild();
if (!bin) {
  console.error("[LyricForge] 未找到 esbuild，请先在项目根目录运行 `npm install`（或通过 ESBUILD_BIN 指定路径）。");
  process.exit(1);
}

const args = [
  path.join(rootDir, "src", "index.js"),
  "--bundle",
  "--platform=browser",
  "--format=iife",
  "--target=chrome91",
  `--outfile=${path.join(distDir, "main.js")}`,
];

fs.mkdirSync(distDir, { recursive: true });

const res = bin.endsWith(".cmd")
  ? cp.spawnSync(bin, args, { stdio: "inherit", shell: true, cwd: rootDir })
  : bin.endsWith(".exe")
    ? cp.spawnSync(bin, args, { stdio: "inherit", cwd: rootDir })
    : cp.spawnSync(process.execPath, [bin, ...args], { stdio: "inherit", cwd: rootDir });

if (res.status !== 0) {
  process.exit(res.status || 1);
}

for (const file of ["manifest.json", "style.css", "LICENSE", "THIRD_PARTY_NOTICES.md"]) {
  const srcPath = path.join(rootDir, file);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(distDir, file));
  }
}

const coverSrc = path.join(rootDir, "assets", "cover.jpg");
if (fs.existsSync(coverSrc)) {
  fs.copyFileSync(coverSrc, path.join(distDir, "cover.jpg"));
}

console.log("[LyricForge] JS 打包与静态资源复制完成 -> dist/");
