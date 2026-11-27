const fs = require("node:fs");
const path = require("node:path");
if (![24, 26].includes(Number(process.versions.node.split(".")[0])))
  throw Error("請使用 .nvmrc 指定的 Node 26 建置桌面版");
const root = path.resolve(__dirname, "..");
const target = path.join(root, "desktop", "server");
if (!fs.existsSync(path.join(root, ".next/standalone/server.js")))
  throw Error("請先執行 npm run build");
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(root, ".next/standalone"), target, {
  recursive: true,
  dereference: true,
});
fs.cpSync(path.join(root, ".next/static"), path.join(target, ".next/static"), {
  recursive: true,
});
fs.cpSync(path.join(root, "public"), path.join(target, "public"), {
  recursive: true,
});
const runtime = path.join(
  target,
  process.platform === "win32" ? "node.exe" : "node",
);
fs.copyFileSync(process.execPath, runtime);
fs.chmodSync(runtime, 0o755);
// Include Node's distribution license alongside its binary.
const licenseCandidates = [
  path.join(path.dirname(process.execPath), "../LICENSE"),
  path.join(path.dirname(process.execPath), "../share/doc/node/LICENSE"),
  path.join(path.dirname(process.execPath), "LICENSE"),
];
const license = licenseCandidates.find((p) => fs.existsSync(p));
if (license) fs.copyFileSync(license, path.join(target, "NODE-LICENSE"));
else throw Error("找不到 Node LICENSE；請使用官方 Node 發行版建置。");
console.log("桌面伺服器已準備，包含平台專用 Node 執行檔。");
// Preserve the license texts of traced runtime packages in one distributable file.
const notices=[];
function collectModules(directory) {
 if(!fs.existsSync(directory))return;
 for(const entry of fs.readdirSync(directory,{withFileTypes:true})) {
  if(!entry.isDirectory() || entry.name.startsWith('.'))continue;
  const packageDir=path.join(directory,entry.name);
  if(entry.name.startsWith('@')) {collectModules(packageDir);continue;}
  const metadataPath=path.join(packageDir,'package.json');
  if(fs.existsSync(metadataPath)) {
   const metadata=JSON.parse(fs.readFileSync(metadataPath,'utf8'));
   const source=path.join(root,'node_modules',metadata.name||entry.name);
   if(fs.existsSync(source))for(const name of fs.readdirSync(source))if(/^(license|licence|copying|notice)(\.|$)/i.test(name)&&fs.statSync(path.join(source,name)).isFile())notices.push(`${metadata.name} ${metadata.version}\n${fs.readFileSync(path.join(source,name),'utf8')}`);
  }
  collectModules(path.join(packageDir,'node_modules'));
 }
}
collectModules(path.join(target,'node_modules'));
fs.writeFileSync(path.join(target,'THIRD-PARTY-NOTICES.txt'),notices.join('\n\n----------------\n\n'));
