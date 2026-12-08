/**
 * Script de préparation et de packaging pour déploiement sur Obambu (cPanel)
 * Usage: node scripts/package-obambu.js
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const distDir = path.join(rootDir, 'dist');
const obambuBackendDir = path.join(rootDir, 'obambu-backend');
const outputDir = path.join(rootDir, 'obambu-dist');
const zipFile = path.join(rootDir, 'carnetier-obambu.zip');

console.log('📦 [1/4] Compilation de Carnetier avec Vite...');
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });

console.log('📂 [2/4] Préparation du dossier obambu-dist...');
if (fs.existsSync(outputDir)) {
  fs.rmSync(outputDir, { recursive: true, force: true });
}
fs.mkdirSync(outputDir, { recursive: true });

// Copie récursive
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// 1. Copier le frontend compilé (dist -> obambu-dist)
copyDir(distDir, outputDir);

// 2. Copier le backend PHP (api)
const apiSrc = path.join(obambuBackendDir, 'api');
const apiDest = path.join(outputDir, 'api');
copyDir(apiSrc, apiDest);

// 3. Copier les fichiers de configuration et schéma SQL
fs.copyFileSync(
  path.join(obambuBackendDir, '.htaccess'),
  path.join(outputDir, '.htaccess')
);
fs.copyFileSync(
  path.join(obambuBackendDir, 'config.sample.php'),
  path.join(outputDir, 'config.sample.php')
);
fs.copyFileSync(
  path.join(obambuBackendDir, 'schema.sql'),
  path.join(outputDir, 'schema.sql')
);

console.log('🗜️ [3/4] Création du fichier ZIP prêt pour cPanel File Manager...');
try {
  execSync(
    `python3 -c "import os, zipfile; z = zipfile.ZipFile('${zipFile}', 'w', zipfile.ZIP_DEFLATED); [z.write(os.path.join(r, f), os.path.relpath(os.path.join(r, f), '${outputDir}')) for r, d, fs in os.walk('${outputDir}') for f in fs]; z.close()"`,
    { cwd: rootDir }
  );
  const stats = fs.statSync(zipFile);
  console.log(`✅ Fichier ZIP généré : carnetier-obambu.zip (${(stats.size / 1024 / 1024).toFixed(2)} Mo)`);
} catch (err) {
  console.warn('Création du zip échouée, mais le dossier obambu-dist est prêt !', err);
}

console.log('\n🎉 [4/4] Package prêt ! Vous pouvez envoyer :');
console.log('   - Soit le fichier carnetier-obambu.zip à extraire dans cPanel');
console.log('   - Soit directement le contenu du dossier obambu-dist/ par FTP.');
