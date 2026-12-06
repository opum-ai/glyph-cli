/**
 * Blind-sample scorer (GCLI-174; DEC-303 (a36) item 7, (a105) item 4).
 *
 * This is the only scorer that reads the blind labels. score-dev.ts keys labels
 * `<target index>.<site index>` into a target-keyed enumeration; the blind census
 * emits site-keyed records, so the build-side had no scorer. This file supplies
 * one.
 *
 * It runs the BUILT `dist/glyph.js` over one checkout at its pin, starting from
 * an empty cache directory (the shipped path, as the S8 gate runner does), reads
 * the one GlyphIndex the run wrote, and scores it against the blind labels.
 *
 * Definitions, from DEC-303 (a1) item 4 as ADR 0008 and test/python-gate/
 * gate_score.py implement them:
 *
 *   recall    = true labelled sites whose emitted edge reaches the labelled
 *               target / the true labels.
 *   Wilson    = the site-level 95% Wilson score lower bound on that fraction,
 *               z = 1.96 (score.py / gate_score.py, copied verbatim).
 *   precision = tp / (tp + fp) over the SCORED edges at the drawn, non-excluded
 *               sites (DEC-303 (a106) item 2). A site's name is the identifier
 *               at its column in its source line; its scored edges are the
 *               emitted in-repository edges at its file and line whose callee
 *               symbol has that name. At a true site an edge to the labelled
 *               target (matched by declaration site) is tp and any other scored
 *               edge is fp; at a false site every scored edge is fp. An edge to a
 *               differently named callee on the same line is not scored, and an
 *               excluded site is ignored (Addendum 4 Q4).
 *
 * Matching edges by file:line, not column, is a stated limit (a106 item 3); the
 * score reports how many drawn sites share their line with another drawn site of
 * the same name, so the limit's reach is measured, not assumed.
 *
 * Target matching is score-dev.ts's declaration-site rule (DEC-303 (a93) item 4):
 * exact file:line:column, never qualname. A true label whose target has no symbol
 * at its declaration site is a MISSING SYMBOL: named and refused (exit 6), never
 * scored as a miss, as gate_score.py does.
 *
 * The edge match is by file:line, as score-dev.ts matches, because a GlyphIndex
 * site carries the call's line and the dev scorer's contract is line-keyed.
 *
 *   bun test/python-blind-measurement/score-blind.ts \
 *     --checkout <dir> --pin <sha> --labels <labels.json> \
 *     --dist <dist/glyph.js> --dist-sha256 <sha> \
 *     --symbol <name> [--file <pattern>] [--cache <empty dir>] \
 *     [--glyph-commit <sha>] [--json]
 *
 * Exit 0 means the scorer ran and printed a result (its PASS/FAIL is in the
 * output, not the exit code). Exit 6 is an input or label defect (bad argument,
 * HEAD != pin, dist hash mismatch, non-empty cache, missing symbol). Exit 7 is an
 * indeterminate run: glyph did not start, exited non-zero, or wrote no single
 * parsable index -- a run that stopped before emitting resolutions, which under
 * (a105) item 5 is not the scored run.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, type Dirent, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { GlyphIndex } from "../../src/types.ts";
import {
	buildDeclarationIndex,
	type DeclaredSymbol,
	symbolIdForTarget,
	type Target,
} from "../python-dev-measurement/score-dev.ts";

const Z = 1.96;
/** ADR 0008: recall >= 0.9, site-level Wilson lower >= 0.8, precision >= 0.95. */
export const RECALL_FLOOR = 0.9;
export const WILSON_FLOOR = 0.8;
export const PRECISION_FLOOR = 0.95;

export interface BlindTarget {
	file: string;
	line: number;
	column: number;
	qual: string;
}

export interface BlindLabel {
	drawIndex: number;
	file: string;
	line: number;
	column: number;
	label: "true" | "false" | "excluded";
	category?: string;
	/** The census line, stripped; a fallback for the site name when no checkout line is available. */
	src?: string;
	target?: BlindTarget;
}

export interface BlindLabels {
	repository: string;
	package: string;
	seed: string;
	stopDrawIndex: number;
	drawnSites: number;
	trueSites: number;
	falseSites: number;
	excludedSites: number;
	labels: BlindLabel[];
}

export interface BlindScore {
	repository: string;
	drawn: number;
	trueSites: number;
	falseSites: number;
	excludedSites: number;
	recallFound: number;
	recallDenominator: number;
	recall: number | null;
	wilsonLower: number | null;
	wilsonUpper: number | null;
	precisionFound: number;
	precisionDenominator: number;
	precision: number | null;
	perCategory: Record<string, { found: number; total: number }>;
	missingSymbols: string[];
	seededTargets: number;
	/** Drawn (non-excluded) sites sharing their file:line with another call of the same name. */
	sameLineSameNameSites: number;
	/** Drawn (non-excluded) sites whose name cannot be read at their column; >0 refuses the run. */
	unreadableSites: number;
	filesRead: number;
	sitesRead: number;
	recallOk: boolean;
	wilsonOk: boolean;
	precisionOk: boolean;
	pass: boolean;
}

/** The 95% Wilson score interval, copied from score.py / gate_score.py (z = 1.96). */
export function wilson(k: number, n: number, z = Z): [number | null, number | null] {
	if (n <= 0) return [null, null];
	const p = k / n;
	const d = 1 + (z * z) / n;
	const c = p + (z * z) / (2 * n);
	const a = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
	return [Math.max(0, (c - a) / d), Math.min(1, (c + a) / d)];
}

function edgeKey(file: string, line: number): string {
	return `${file}:${line}`;
}

function isIdentStart(ch: string | undefined): boolean {
	return ch !== undefined && /[A-Za-z_]/.test(ch);
}

function isIdentPart(ch: string | undefined): boolean {
	return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

/**
 * The identifier starting at a 1-based column in a source line, or null. The
 * census records the call name's first character at that column (a106 item 2).
 */
export function nameAt(line: string, column: number): string | null {
	const start = column - 1;
	if (!isIdentStart(line[start])) return null;
	let end = start;
	while (isIdentPart(line[end])) end += 1;
	return line.slice(start, end);
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Score one GlyphIndex against one repository's blind labels. Pure: no I/O, no
 * glyph. `opts.lineOf` supplies the checkout's source line for a site so the
 * site's name can be read at its column; without it the stripped census `src`
 * is used as a fallback. This is the function the fixture control exercises.
 */
export function scoreBlind(
	index: GlyphIndex,
	labels: BlindLabels,
	opts: { lineOf?: (file: string, line: number) => string | undefined } = {},
): BlindScore {
	const declaration = buildDeclarationIndex(index.symbols as readonly DeclaredSymbol[]);
	const edges = new Map<string, Set<string>>();
	for (const site of index.sites) {
		if (site.calleeId === null) continue;
		const key = edgeKey(site.file, site.line);
		const set = edges.get(key) ?? new Set<string>();
		set.add(site.calleeId);
		edges.set(key, set);
	}

	const nameById = new Map(index.symbols.map((symbol) => [symbol.id, symbol.name]));
	const nameOf = (label: BlindLabel): string | null => {
		const line = opts.lineOf?.(label.file, label.line);
		if (line === undefined) return null;
		return nameAt(line, label.column);
	};

	// Resolve each true label's target to a symbol by declaration site.
	const resolved = new Map<number, string>(); // drawIndex -> symbol id
	const missing: string[] = [];
	let trueSites = 0;
	let falseSites = 0;
	let excludedSites = 0;
	for (const label of labels.labels) {
		if (label.label === "true") {
			trueSites += 1;
			if (label.target === undefined) {
				missing.push(`${label.file}:${label.line}:${label.column} (no target)`);
				continue;
			}
			const id = symbolIdForTarget(declaration, label.target as Pick<Target, "file" | "line" | "column">);
			if (id === undefined) {
				missing.push(`${label.target.qual} at ${label.target.file}:${label.target.line}:${label.target.column}`);
				continue;
			}
			resolved.set(label.drawIndex, id);
		} else if (label.label === "false") {
			falseSites += 1;
		} else {
			excludedSites += 1;
		}
	}

	const seeded = new Set(resolved.values());

	// Recall: a true label is found when the emitted edge at its site names its target.
	let recallFound = 0;
	const perCategory: Record<string, { found: number; total: number }> = {};
	for (const label of labels.labels) {
		if (label.label !== "true") continue;
		const id = resolved.get(label.drawIndex);
		if (id === undefined) continue;
		const category = label.category ?? "?";
		let bucket = perCategory[category];
		if (bucket === undefined) {
			bucket = { found: 0, total: 0 };
			perCategory[category] = bucket;
		}
		bucket.total += 1;
		const at = edges.get(edgeKey(label.file, label.line));
		if (at?.has(id) === true) {
			recallFound += 1;
			bucket.found += 1;
		}
	}
	const recallDenominator = trueSites;

	// Precision over the SCORED edges at the drawn, non-excluded sites
	// (DEC-303 (a106) item 2): scored edges are those whose callee has the name
	// of the identifier at the site.
	let tp = 0;
	let fp = 0;
	let unreadableSites = 0;
	for (const label of labels.labels) {
		if (label.label === "excluded") continue; // Q4: excluded sites are not scored.
		const name = nameOf(label);
		if (name === null) {
			unreadableSites += 1;
			continue;
		}
		const emitted = edges.get(edgeKey(label.file, label.line));
		if (emitted === undefined) continue;
		const scored = [...emitted].filter((id) => nameById.get(id) === name);
		if (label.label === "true") {
			const own = resolved.get(label.drawIndex);
			for (const id of scored) {
				if (id === own) tp += 1;
				else fp += 1;
			}
		} else {
			fp += scored.length;
		}
	}

	// Item 3 (a106/a107): a drawn site counts when its source line holds more than
	// one call of its name -- the other call need not be drawn.
	let sameLineSameNameSites = 0;
	for (const label of labels.labels) {
		if (label.label === "excluded") continue;
		const name = nameOf(label);
		if (name === null) continue;
		const text = opts.lineOf?.(label.file, label.line) ?? label.src ?? "";
		const calls = text.match(new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(name)}\\s*\\(`, "g"));
		if (calls !== null && calls.length > 1) sameLineSameNameSites += 1;
	}

	const recall = recallDenominator === 0 ? null : recallFound / recallDenominator;
	const [wilsonLower, wilsonUpper] = wilson(recallFound, recallDenominator);
	const precisionDenominator = tp + fp;
	const precision = precisionDenominator === 0 ? null : tp / precisionDenominator;

	return {
		repository: labels.repository,
		drawn: labels.labels.length,
		trueSites,
		falseSites,
		excludedSites,
		recallFound,
		recallDenominator,
		recall,
		wilsonLower,
		wilsonUpper,
		precisionFound: tp,
		precisionDenominator,
		precision,
		perCategory,
		missingSymbols: missing,
		seededTargets: seeded.size,
		sameLineSameNameSites,
		unreadableSites,
		filesRead: index.files.length,
		sitesRead: index.sites.length,
		recallOk: recall !== null && recall >= RECALL_FLOOR,
		wilsonOk: wilsonLower !== null && wilsonLower >= WILSON_FLOOR,
		precisionOk: precision !== null && precision >= PRECISION_FLOOR,
		pass:
			recall !== null &&
			recall >= RECALL_FLOOR &&
			wilsonLower !== null &&
			wilsonLower >= WILSON_FLOOR &&
			precision !== null &&
			precision >= PRECISION_FLOOR,
	};
}

function listFilesRecursive(dir: string): string[] {
	const out: string[] = [];
	let entries: Dirent[];
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return out;
	}
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...listFilesRecursive(path));
		else if (statSync(path).isFile()) out.push(path);
	}
	return out;
}

function sha256File(path: string): string {
	return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function isIndexShape(value: unknown): value is GlyphIndex {
	if (typeof value !== "object" || value === null) return false;
	const v = value as Record<string, unknown>;
	return Array.isArray(v.files) && Array.isArray(v.symbols) && Array.isArray(v.sites);
}

interface RunRecord {
	repository: string;
	checkout: string;
	pin: string;
	/** "fresh" scored the index this invocation's glyph run wrote; "file" scored --index. */
	indexMode: "fresh" | "file";
	indexPath: string;
	indexSha256: string;
	/** Null in --index mode, where no bundle is run. */
	dist: string | null;
	distSha256: string | null;
	glyphCommit: string | null;
	indexFiles: number;
	indexSymbols: number;
	indexSites: number;
	score: BlindScore;
}

function lineReader(checkout: string): (file: string, line: number) => string | undefined {
	const cache = new Map<string, string[]>();
	return (file, line) => {
		let lines = cache.get(file);
		if (lines === undefined) {
			try {
				lines = readFileSync(join(checkout, file), "utf8").split("\n");
			} catch {
				lines = [];
			}
			cache.set(file, lines);
		}
		return lines[line - 1];
	};
}

/** Score, then refuse (exit 6) on an unreadable site name or a missing target symbol. */
function scoreOrRefuse(index: GlyphIndex, labels: BlindLabels, checkout: string): BlindScore | number {
	const score = scoreBlind(index, labels, { lineOf: lineReader(checkout) });
	if (score.unreadableSites > 0) {
		process.stderr.write(
			`score-blind: ${score.unreadableSites} drawn site(s) have no readable name at their column; refusing to score\n`,
		);
		return 6;
	}
	if (score.missingSymbols.length > 0) {
		process.stderr.write(`score-blind: MISSING SYMBOL(S) at declaration site: ${score.missingSymbols.join("; ")}\n`);
		return 6;
	}
	return score;
}

function emit(record: RunRecord, json: boolean): void {
	const score = record.score;
	if (json) {
		process.stdout.write(`${JSON.stringify(record, null, 1)}\n`);
		return;
	}
	const fmt = (x: number | null): string => (x === null ? "n/a" : x.toFixed(4));
	const source = record.indexMode === "file" ? "from --index file" : "from the fresh run";
	const lines = [
		`${score.repository}: drawn ${score.drawn} (true ${score.trueSites}, false ${score.falseSites}, excluded ${score.excludedSites})`,
		`  index (${source}): ${record.indexFiles} files, ${record.indexSymbols} symbols, ${record.indexSites} sites; sha256 ${record.indexSha256}; seeded targets ${score.seededTargets}`,
		`  recall ${score.recallFound}/${score.recallDenominator} = ${fmt(score.recall)} (95% Wilson ${fmt(score.wilsonLower)}-${fmt(score.wilsonUpper)})`,
		`  precision ${score.precisionFound}/${score.precisionDenominator} = ${fmt(score.precision)}`,
		`  same-line same-name drawn sites (file:line limit): ${score.sameLineSameNameSites}; unreadable site names: ${score.unreadableSites}`,
		`  categories ${Object.entries(score.perCategory)
			.map(([k, b]) => `${k} ${b.found}/${b.total}`)
			.join(", ")}`,
		`  recall_ok ${score.recallOk}, wilson_ok ${score.wilsonOk}, precision_ok ${score.precisionOk}, PASS ${score.pass}`,
	];
	process.stdout.write(`${lines.join("\n")}\n`);
}

function main(): number {
	const parsed = parseArgs({
		options: {
			checkout: { type: "string" },
			pin: { type: "string" },
			labels: { type: "string" },
			dist: { type: "string" },
			"dist-sha256": { type: "string" },
			symbol: { type: "string" },
			file: { type: "string" },
			cache: { type: "string" },
			index: { type: "string" },
			"index-sha256": { type: "string" },
			"glyph-commit": { type: "string" },
			json: { type: "boolean" },
		},
		allowPositionals: false,
	});
	const v = parsed.values;

	for (const required of ["checkout", "pin", "labels"] as const) {
		if (v[required] === undefined || v[required] === "") {
			process.stderr.write(`score-blind: missing --${required}\n`);
			return 6;
		}
	}
	const checkout = v.checkout as string;
	const pin = v.pin as string;
	const labelsPath = v.labels as string;
	const indexMode = v.index !== undefined && v.index !== "";

	let distAbs: string | null = null;
	let distSha256: string | null = null;
	let indexPath: string | null = null;
	if (indexMode) {
		if (v["index-sha256"] === undefined || v["index-sha256"] === "") {
			process.stderr.write("score-blind: --index needs --index-sha256\n");
			return 6;
		}
		indexPath = v.index as string;
		if (!existsSync(indexPath)) {
			process.stderr.write(`score-blind: index not found: ${indexPath}\n`);
			return 6;
		}
		const actual = sha256File(indexPath);
		const expected = v["index-sha256"] as string;
		if (actual !== expected) {
			process.stderr.write(`score-blind: index sha256 ${actual} != ${expected}\n`);
			return 6;
		}
	} else {
		for (const required of ["dist", "dist-sha256", "symbol"] as const) {
			if (v[required] === undefined || v[required] === "") {
				process.stderr.write(`score-blind: missing --${required} (or pass --index)\n`);
				return 6;
			}
		}
		// Resolve the bundle to an absolute path BEFORE hashing and spawning: the
		// spawn's cwd is the checkout, so a relative --dist would be read there
		// (DEC-303 (a108) item 3).
		distAbs = resolve(v.dist as string);
		if (!existsSync(distAbs)) {
			process.stderr.write(`score-blind: dist not found: ${distAbs}\n`);
			return 6;
		}
		distSha256 = v["dist-sha256"] as string;
		const actualDist = sha256File(distAbs);
		if (actualDist !== distSha256) {
			process.stderr.write(`score-blind: dist sha256 ${actualDist} != ${distSha256}\n`);
			return 6;
		}
	}

	const head = spawnSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" });
	if (head.status !== 0) {
		process.stderr.write(`score-blind: git rev-parse HEAD failed in ${checkout}\n`);
		return 6;
	}
	const actualHead = head.stdout.trim();
	if (actualHead !== pin) {
		process.stderr.write(`score-blind: checkout HEAD ${actualHead} != pin ${pin}\n`);
		return 6;
	}

	let labels: BlindLabels;
	try {
		labels = JSON.parse(readFileSync(labelsPath, "utf8")) as BlindLabels;
	} catch (error) {
		process.stderr.write(`score-blind: unreadable labels ${labelsPath}: ${String(error)}\n`);
		return 6;
	}
	if (!Array.isArray(labels.labels)) {
		process.stderr.write("score-blind: labels file has no labels array\n");
		return 6;
	}

	if (indexMode && indexPath !== null) {
		let index: unknown;
		try {
			index = JSON.parse(readFileSync(indexPath, "utf8"));
		} catch (error) {
			process.stderr.write(`score-blind: index unparsable: ${String(error)}\n`);
			return 6;
		}
		if (!isIndexShape(index)) {
			process.stderr.write("score-blind: index is missing files/symbols/sites arrays\n");
			return 6;
		}
		if (index.sites.length === 0) {
			process.stderr.write("score-blind: index read zero sites\n");
			return 7;
		}
		const score = scoreOrRefuse(index, labels, checkout);
		if (typeof score === "number") return score;
		const record: RunRecord = {
			repository: labels.repository,
			checkout,
			pin,
			indexMode: "file",
			indexPath,
			indexSha256: sha256File(indexPath),
			dist: null,
			distSha256: null,
			glyphCommit: v["glyph-commit"] ?? null,
			indexFiles: index.files.length,
			indexSymbols: index.symbols.length,
			indexSites: index.sites.length,
			score,
		};
		emit(record, v.json === true);
		return 0;
	}

	// Fresh mode: run the shipped bundle over the checkout from an empty cache.
	const symbol = v.symbol as string;
	const cacheDir = v.cache !== undefined && v.cache !== "" ? v.cache : mkdtempSync(join(tmpdir(), "glyph-blind-"));
	if (v.cache !== undefined) {
		let before: string[] = [];
		try {
			before = readdirSync(cacheDir);
		} catch {
			before = [];
		}
		if (before.length !== 0) {
			process.stderr.write(`score-blind: cache dir ${cacheDir} is not empty\n`);
			return 6;
		}
	}

	const args = [distAbs as string, "--json", "--language", "python", "callers", symbol];
	if (v.file !== undefined && v.file !== "") args.push("--file", v.file);
	const run = spawnSync("node", args, {
		cwd: checkout,
		env: { ...process.env, GLYPH_CACHE_DIR: cacheDir },
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (run.error !== undefined) {
		process.stderr.write(`score-blind: glyph could not start: ${String(run.error)}\n`);
		return 7;
	}
	if (run.status !== 0) {
		const first = (run.stderr ?? "").split("\n")[0] ?? "";
		process.stderr.write(`score-blind: glyph exited ${run.status}: ${first}\n`);
		return 7; // no resolutions were emitted: not the scored run ((a105) item 5).
	}

	const files = listFilesRecursive(cacheDir);
	const jsonFiles = files.filter((path) => path.endsWith(".json"));
	if (files.length !== 1 || jsonFiles.length !== 1) {
		process.stderr.write(
			`score-blind: cache holds ${files.length} file(s), ${jsonFiles.length} JSON; expected exactly one index\n`,
		);
		return 7;
	}
	const indexFile = jsonFiles[0] as string;
	let index: unknown;
	try {
		index = JSON.parse(readFileSync(indexFile, "utf8"));
	} catch (error) {
		process.stderr.write(`score-blind: index unparsable: ${String(error)}\n`);
		return 7;
	}
	if (!isIndexShape(index)) {
		process.stderr.write("score-blind: index is missing files/symbols/sites arrays\n");
		return 7;
	}
	if (index.sites.length === 0) {
		process.stderr.write("score-blind: index read zero sites\n");
		return 7;
	}

	const score = scoreOrRefuse(index, labels, checkout);
	if (typeof score === "number") return score;
	const record: RunRecord = {
		repository: labels.repository,
		checkout,
		pin,
		indexMode: "fresh",
		indexPath: indexFile,
		indexSha256: sha256File(indexFile),
		dist: distAbs,
		distSha256,
		glyphCommit: v["glyph-commit"] ?? null,
		indexFiles: index.files.length,
		indexSymbols: index.symbols.length,
		indexSites: index.sites.length,
		score,
	};
	emit(record, v.json === true);
	return 0;
}

if (import.meta.main) process.exitCode = main();
