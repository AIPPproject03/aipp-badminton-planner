import { execSync } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);
const rootDir = process.cwd();
const sqliteDir = path.join(rootDir, 'node_modules', 'better-sqlite3');
const forgeMetaPath = path.join(sqliteDir, 'build', 'Release', '.forge-meta');

function canLoadBetterSqlite3() {
  try {
    const Database = require('better-sqlite3');
    const db = new Database(':memory:');
    db.close();
    return true;
  } catch (err) {
    if (err && err.code === 'ERR_DLOPEN_FAILED') {
      return false;
    }
    throw err;
  }
}

if (!canLoadBetterSqlite3()) {
  console.log(
    `Switching better-sqlite3 native binary to Node.js ABI ${process.versions.modules}...`
  );
  if (fs.existsSync(forgeMetaPath)) {
    fs.rmSync(forgeMetaPath, { force: true });
  }
  execSync('npx --yes prebuild-install', {
    cwd: sqliteDir,
    stdio: 'inherit',
  });
}
