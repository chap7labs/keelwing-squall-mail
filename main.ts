import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(formatRefusalReport(outDir, 'game', caps, err));
  process.exitCode = 1;
}

function collectRefusals(dir: string, root: 'game' | 'app', cfg: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');
  const getCap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (cfg as unknown as Record<string, number | undefined>)[`${root}_${k}`];

  const isDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };

  const listDir = (p: string, label: string) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      issues.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const treeDir = join(dir, root);
  const maxEntries = getCap('max_files') ?? Infinity;
  const maxTreeBytes = getCap('max_bytes') ?? Infinity;
  const maxPathBytes = getCap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDir(treeDir)) {
    issues.push(`dossier: ${root}/ is missing or not a directory`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs: string[] = [];
    const longPaths: string[] = [];
    const branchCounts = new Map<string, number>();
    let entries = 0;
    const stack = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const curDir = rel === '' ? treeDir : join(treeDir, rel);
      const label = rel === '' ? `${root}/` : `${root}/${rel}/`;
      for (const entry of listDir(curDir, label)) {
        const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(relPath);
        if (pathBytes > maxPathBytes) {
          longPaths.push(`dossier cap: ${root}/${relPath} is ${fmt(pathBytes)} bytes (max ${fmt(maxPathBytes)})`);
        }
        entries++;
        const top = relPath.split('/')[0]!;
        const st = lstatSync(join(treeDir, relPath));
        if (st.isDirectory()) {
          dirs.push(relPath);
          stack.push(relPath);
        } else if (st.isFile()) {
          files.push({ path: relPath, bytes: st.size });
        } else {
          issues.push(`dossier: ${root}/${relPath} is not a regular file or directory`);
        }
        if (rel !== '') branchCounts.set(top, (branchCounts.get(top) ?? 0) + 1);
      }
    }

    issues.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) {
      issues.push(`dossier cap: ... and ${fmt(longPaths.length - 5)} more paths over ${fmt(maxPathBytes)} bytes`);
    }
    if (entries > maxEntries) {
      const heaviest = [...branchCounts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `${root}/${top}/ (${fmt(count)})`);
      issues.push(
        `dossier cap: ${root}/ has ${fmt(entries)} entries (max ${fmt(maxEntries)})${heaviest.length > 0 ? `; heaviest: ${heaviest.join(', ')}` : ''}`,
      );
    }
    const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
    if (totalBytes > maxTreeBytes) {
      const largest = [...files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((f) => `${root}/${f.path} (${fmt(f.bytes)} bytes)`);
      issues.push(`dossier cap: ${root}/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxTreeBytes)}); largest: ${largest.join(', ')}`);
    }
    const indexFile = files.find((f) => f.path === 'index.html');
    if (dirs.includes('index.html')) {
      issues.push(`dossier: ${root}/index.html is a directory, not a file`);
    } else if (indexFile === undefined) {
      issues.push(`dossier: ${root}/index.html is missing`);
    } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
      issues.push(`dossier cap: ${root}/index.html is ${fmt(indexFile.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(cfg.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(cfg.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isDir(shotsDir)) {
    issues.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = listDir(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) issues.push('dossier: screenshots/ has no images');
    if (shots.length > maxShots) {
      issues.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
    }
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const shotPath = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const bytes = lstatSync(shotPath).size;
      if (bytes > maxShotBytes) {
        issues.push(`dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(shotPath, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngSig);
      const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpg) {
        issues.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
      }
    }
  }
  return issues;
}

function formatRefusalReport(dir: string, root: 'game' | 'app', cfg: DossierCaps, err: Error): string {
  let issues: string[] = [];
  try {
    issues = collectRefusals(dir, root, cfg);
  } catch {
    // Fallback to DossierError message below
  }
  if (issues.length === 0) return `main.ts: dossier refused (${err.message})`;
  return [
    `main.ts: buildDossier refused entry (${issues.length} ${issues.length === 1 ? 'reason' : 'reasons'}):`,
    ...issues.map((line) => `  ${line}`),
    `(first refusal: ${err.message})`,
  ].join('\n');
}
