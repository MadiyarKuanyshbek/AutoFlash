// Всё временное из тестов складывается в одну папку и удаляется после прогона (раньше копились гигабайты).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default function setup() {
  const dir = mkdtempSync(join(tmpdir(), "af-tests-"));
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = dir;
  return () => rmSync(dir, { recursive: true, force: true });
}
