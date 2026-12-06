/**
 * CLI fixture control for the blind scorer (GCLI-174; DEC-303 (a108) item 2-3).
 *
 * Exercises the two CLI behaviours added on e4df352c, in a self-contained temp
 * world with a fake bundle (no real glyph, no sample checkout):
 *   1. an index sha256 mismatch refuses with exit 6;
 *   2. --index scores an existing index with exactly the figures the fresh path
 *      gives for the same index;
 *   3. a RELATIVE --dist is resolved to an absolute path before hashing and
 *      spawning, so the run works even though the spawn's cwd is the checkout.
 *
 *   bun test/python-blind-measurement/score-blind-cli-selftest.ts
 *
 * Not a *.test.ts file: no workflow runs it and no gate depends on it.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
	console.log(`${ok ? "ok" : "FAIL"} ${label}${detail === "" ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
}

function sha256(path: string): string {
	return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function sh(cmd: string, args: string[], cwd?: string): ReturnType<typeof spawnSync> {
	return spawnSync(cmd, args, { cwd, encoding: "utf8" });
}

function text(value: unknown): string {
	return value === null || value === undefined ? "" : String(value);
}

const scorer = join(import.meta.dir, "score-blind.ts");
const world = mkdtempSync(join(tmpdir(), "score-blind-cli-"));
const checkout = join(world, "checkout");
mkdirSync(checkout);
writeFileSync(join(checkout, "m.py"), "class A:\n    A()\n");

sh("git", ["-C", checkout, "init", "-q"]);
sh("git", ["-C", checkout, "-c", "user.email=fixture@example.invalid", "-c", "user.name=fixture", "add", "m.py"]);
sh("git", [
	"-C",
	checkout,
	"-c",
	"user.email=fixture@example.invalid",
	"-c",
	"user.name=fixture",
	"commit",
	"-q",
	"-m",
	"fixture",
]);
const pin = text(sh("git", ["-C", checkout, "rev-parse", "HEAD"]).stdout).trim();

const fakeDist = join(world, "fake-dist.mjs");
writeFileSync(
	fakeDist,
	`
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = join(process.env.GLYPH_CACHE_DIR, "idx");
mkdirSync(dir, { recursive: true });
const index = {
  schemaVersion: 3,
  repo: process.cwd(),
  createdAt: "1970-01-01T00:00:00.000Z",
  files: ["m.py"],
  symbols: [{ id: "m.py:1:5", name: "A", container: null, qualname: "A", kind: "class", file: "m.py", startLine: 1, line: 1, column: 5, endLine: 3, exported: true }],
  sites: [{ calleeId: "m.py:1:5", callerId: null, file: "m.py", line: 2, column: 5, kind: "call" }],
  unresolvedSites: 0,
  unresolvedByKind: { call: 0, import: 0, extends: 0, implements: 0, dynamic: 0 }
};
writeFileSync(join(dir, "index.json"), JSON.stringify(index));
process.stdout.write("{}");
`,
);
const distSha = sha256(fakeDist);

const labels = join(world, "labels.json");
writeFileSync(
	labels,
	JSON.stringify({
		repository: "cli-fixture",
		package: "m",
		seed: "fixture",
		stopDrawIndex: 1,
		drawnSites: 1,
		trueSites: 1,
		falseSites: 0,
		excludedSites: 0,
		labels: [
			{
				drawIndex: 1,
				file: "m.py",
				line: 2,
				column: 5,
				label: "true",
				category: "D",
				target: { file: "m.py", line: 1, column: 5, qual: "A" },
			},
		],
	}),
);

const cache = join(world, "fresh-cache");
mkdirSync(cache);

// --- (3) relative --dist is resolved before spawning ----------------------
// cwd is `world`, so the relative "fake-dist.mjs" resolves there; the spawn's
// cwd is the checkout, where that relative path would not exist.
const fresh = sh(
	"bun",
	[
		scorer,
		"--checkout",
		checkout,
		"--pin",
		pin,
		"--labels",
		labels,
		"--dist",
		"fake-dist.mjs",
		"--dist-sha256",
		distSha,
		"--symbol",
		"A",
		"--cache",
		cache,
		"--json",
	],
	world,
);
check("relative --dist: the fresh run succeeds", fresh.status === 0, text(fresh.stderr).trim());
const freshRecord = JSON.parse(text(fresh.stdout) === "" ? "{}" : text(fresh.stdout)) as {
	dist: string;
	indexMode: string;
	indexPath: string;
	indexSha256: string;
	score: unknown;
};
check(
	"relative --dist: resolved to an absolute path",
	isAbsolute(freshRecord.dist) && realpathSync(freshRecord.dist) === realpathSync(fakeDist),
	freshRecord.dist,
);
check("fresh: indexMode is fresh", freshRecord.indexMode === "fresh");

// The one index the fake bundle wrote.
const cacheJson = readdirSync(join(cache, "idx")).filter((name) => name.endsWith(".json"));
const indexFile = join(cache, "idx", cacheJson[0] as string);
const indexSha = sha256(indexFile);

// --- (2) --index scores with the same figures as the fresh path -----------
const byIndex = sh(
	"bun",
	[
		scorer,
		"--checkout",
		checkout,
		"--pin",
		pin,
		"--labels",
		labels,
		"--index",
		indexFile,
		"--index-sha256",
		indexSha,
		"--json",
	],
	world,
);
check("--index: scores the existing index", byIndex.status === 0, text(byIndex.stderr).trim());
const indexRecord = JSON.parse(text(byIndex.stdout) === "" ? "{}" : text(byIndex.stdout)) as {
	indexMode: string;
	dist: string | null;
	score: unknown;
};
check("--index: indexMode is file, no dist", indexRecord.indexMode === "file" && indexRecord.dist === null);
check(
	"--index and fresh give identical figures",
	JSON.stringify(indexRecord.score) === JSON.stringify(freshRecord.score),
);

// --- (1) an index sha256 mismatch refuses with exit 6 ---------------------
const mismatch = sh(
	"bun",
	[
		scorer,
		"--checkout",
		checkout,
		"--pin",
		pin,
		"--labels",
		labels,
		"--index",
		indexFile,
		"--index-sha256",
		"0".repeat(64),
	],
	world,
);
check("index sha256 mismatch: exit 6", mismatch.status === 6, String(mismatch.status));

if (failures > 0) {
	console.log(`\nFAILURES: ${failures}`);
	process.exitCode = 1;
} else {
	console.log("\nall CLI fixture controls green");
}
