import { mkdtemp, cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Project } from './project.ts';
import { binaryAsset } from './images.ts';
import { safeSitePath } from './core.ts';
import { staticChecks } from './checks.ts';
export async function restoreProduction(work: Project, production: Project, commit: string, expectedHead: string) {
  if ((await work.head()) !== expectedHead) throw Error('Návrh se mezitím změnil.');
  const temporary = await mkdtemp(join(work.root, '..', 'restore-published-'));
  try {
    await cp(work.root, temporary, { recursive: true });
    const draft = new Project(temporary),
      files = await production.committedFiles(commit);
    await draft.writeSnapshot(files);
    for (const path of Object.keys(files).filter(binaryAsset)) {
      await mkdir(join(safeSitePath(temporary, path), '..'), { recursive: true });
      await writeFile(safeSitePath(temporary, path), await production.binary(commit, path));
    }
    const tests = staticChecks(files);
    if (!tests.passed) throw Error('Vybraná verze neprošla kontrolou: ' + tests.errors.join('; '));
    await draft.git(['add', 'site']);
    await draft.git(['commit', '--allow-empty', '-m', 'Načtení publikované verze ' + commit.slice(0, 8)]);
    const result = await draft.head();
    if ((await draft.git(['rev-parse', result + ':site'])) !== (await production.git(['rev-parse', commit + ':site'])))
      throw Error('Načtené soubory neodpovídají vybrané verzi.');
    if ((await work.head()) !== expectedHead) throw Error('Návrh se mezitím změnil.');
    await work.git(['fetch', temporary, 'main']);
    await work.git(['merge', '--ff-only', 'FETCH_HEAD']);
    return { commit: result, restoredFrom: commit, tests };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
