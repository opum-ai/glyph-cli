/**
 * Fixture control for the blind scorer (GCLI-174; DEC-303 (a105) item 4,
 * corrected by (a106) items 2-4).
 *
 * In-memory fixtures only: no analyzer, no glyph, no checkout. It proves the
 * scorer REDDENS on the defects the rulings name and is GREEN on a clean case,
 * and it shows where the OLD (seeded-only) precision rule failed to redden:
 *
 *   1. a wrong-target resolution by name (a true site whose edge names a second,
 *      non-seeded definition of the same name);
 *   2. a missed true site (a true site with no edge);
 *   3. a false-labelled site with an edge to a same-name, non-seeded definition.
 * Plus: a same-line edge to a differently named callee is ignored; an excluded
 * site's edge is ignored (Q4); a clean case is green; a clean n=62 case is a full
 * PASS; and the Wilson formula is pinned to ADR 0008.
 *
 *   bun test/python-blind-measurement/score-blind-selftest.ts
 *
 * Not a *.test.ts file: no workflow runs it and no gate depends on it.
 */
import type { GlyphIndex, SiteEntry, SymbolEntry } from "../../src/types.ts";
import { type BlindLabel, type BlindLabels, scoreBlind, wilson } from "./score-blind.ts";

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
	console.log(`${ok ? "ok" : "FAIL"} ${label}${detail === "" ? "" : ` — ${detail}`}`);
	if (!ok) failures++;
}

function symbol(id: string, name: string, line: number, column: number): SymbolEntry {
	return {
		id,
		name,
		container: null,
		qualname: name,
		kind: "class",
		file: "m.py",
		startLine: line,
		line,
		column,
		endLine: line + 2,
		exported: true,
	};
}

function site(calleeId: string, line: number): SiteEntry {
	return { calleeId, callerId: null, file: "m.py", line, column: 1, kind: "call" };
}

function indexOf(symbols: SymbolEntry[], sites: SiteEntry[]): GlyphIndex {
	return {
		schemaVersion: 3,
		repo: "fixture",
		createdAt: "1970-01-01T00:00:00.000Z",
		files: ["m.py"],
		symbols,
		sites,
		unresolvedSites: 0,
		unresolvedByKind: { call: 0, import: 0, extends: 0, implements: 0, dynamic: 0 },
	};
}

function trueLabel(drawIndex: number, line: number, target: SymbolEntry): BlindLabel {
	return {
		drawIndex,
		file: "m.py",
		line,
		column: 5,
		label: "true",
		category: "D",
		target: { file: target.file, line: target.line, column: target.column, qual: target.qualname ?? target.name },
	};
}

function falseLabel(drawIndex: number, line: number): BlindLabel {
	return { drawIndex, file: "m.py", line, column: 5, label: "false" };
}

function excludedLabel(drawIndex: number, line: number): BlindLabel {
	return { drawIndex, file: "m.py", line, column: 5, label: "excluded", category: "X" };
}

function labelsOf(repository: string, labels: BlindLabel[]): BlindLabels {
	return {
		repository,
		package: "m",
		seed: "fixture",
		stopDrawIndex: labels.length,
		drawnSites: labels.length,
		trueSites: labels.filter((l) => l.label === "true").length,
		falseSites: labels.filter((l) => l.label === "false").length,
		excludedSites: labels.filter((l) => l.label === "excluded").length,
		labels,
	};
}

/** A source-line lookup from a { line: text } map. */
function lines(entries: Record<number, string>): (file: string, line: number) => string | undefined {
	return (_file, line) => entries[line];
}

/**
 * The OLD precision rule (pre-(a106)): count only emitted edges whose callee is a
 * SEEDED target. Reproduced here only to show where it failed to redden.
 */
function legacyPrecision(index: GlyphIndex, labels: BlindLabels): number | null {
	const edges = new Map<string, Set<string>>();
	for (const s of index.sites) {
		if (s.calleeId === null) continue;
		const key = `${s.file}:${s.line}`;
		const set = edges.get(key) ?? new Set<string>();
		set.add(s.calleeId);
		edges.set(key, set);
	}
	const bySite = new Map(index.symbols.map((s) => [`${s.file}:${s.line}:${s.column}`, s.id]));
	const seeded = new Set<string>();
	for (const l of labels.labels) {
		if (l.label !== "true" || l.target === undefined) continue;
		const id = bySite.get(`${l.target.file}:${l.target.line}:${l.target.column}`);
		if (id !== undefined) seeded.add(id);
	}
	let tp = 0;
	let fp = 0;
	for (const l of labels.labels) {
		if (l.label === "excluded") continue;
		const emitted = edges.get(`${l.file}:${l.line}`);
		if (emitted === undefined) continue;
		const seededEmitted = [...emitted].filter((id) => seeded.has(id));
		if (l.label === "true") {
			if (l.target === undefined) continue;
			const own = bySite.get(`${l.target.file}:${l.target.line}:${l.target.column}`);
			for (const id of seededEmitted) {
				if (id === own) tp += 1;
				else fp += 1;
			}
		} else {
			fp += seededEmitted.length;
		}
	}
	return tp + fp === 0 ? null : tp / (tp + fp);
}

const A = symbol("m.py:1:5", "A", 1, 5);
const B = symbol("m.py:5:5", "B", 5, 5);
/** A second declaration of the name A at a different site; no true label targets it. */
const A2 = symbol("m.py:9:5", "A", 9, 5);
const C = symbol("m.py:11:5", "C", 11, 5);
const symbols = [A, B, A2, C];

// --- existing fixture 1: clean --------------------------------------------
{
	const score = scoreBlind(
		indexOf(symbols, [site(A.id, 2), site(B.id, 6)]),
		labelsOf("clean", [trueLabel(1, 2, A), trueLabel(2, 6, B)]),
		{ lineOf: lines({ 2: "    A()", 6: "    B()" }) },
	);
	check("clean: recall 2/2", score.recallFound === 2 && score.recallDenominator === 2);
	check(
		"clean: precision 2/2",
		score.precisionFound === 2 && score.precisionDenominator === 2,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("clean: GREEN (no defect flagged)", score.recallOk && score.precisionOk && score.missingSymbols.length === 0);
}

// --- existing fixture 2: wrong target of a DIFFERENT name -----------------
{
	const score = scoreBlind(
		indexOf(symbols, [site(B.id, 2), site(B.id, 6)]),
		labelsOf("wrong-target-different-name", [trueLabel(1, 2, A), trueLabel(2, 6, B)]),
		{ lineOf: lines({ 2: "    A()", 6: "    B()" }) },
	);
	check(
		"wrong-different-name: recall reddens (1/2)",
		score.recallFound === 1 && score.recallDenominator === 2,
		`${score.recallFound}/${score.recallDenominator}`,
	);
	check(
		"wrong-different-name: B edge at an A site is not scored, precision 1/1",
		score.precisionFound === 1 && score.precisionDenominator === 1,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("wrong-different-name: RED", !score.pass);
}

// --- existing fixture 3: a missed true site -------------------------------
{
	const score = scoreBlind(
		indexOf(symbols, [site(B.id, 6)]),
		labelsOf("missed-true", [trueLabel(1, 2, A), trueLabel(2, 6, B)]),
		{ lineOf: lines({ 2: "    A()", 6: "    B()" }) },
	);
	check(
		"missed-true: recall reddens (1/2)",
		score.recallFound === 1 && score.recallDenominator === 2,
		`${score.recallFound}/${score.recallDenominator}`,
	);
	check(
		"missed-true: precision stays green (1/1)",
		score.precisionFound === 1 && score.precisionDenominator === 1,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("missed-true: RED", !score.pass);
}

// --- existing fixture 4: a false site with an edge to the true target -----
{
	const score = scoreBlind(
		indexOf(symbols, [site(A.id, 2), site(A.id, 6)]),
		labelsOf("false-labelled", [trueLabel(1, 2, A), falseLabel(2, 6)]),
		{ lineOf: lines({ 2: "    A()", 6: "    A()" }) },
	);
	check(
		"false-labelled: recall stays green (1/1)",
		score.recallFound === 1 && score.recallDenominator === 1,
		`${score.recallFound}/${score.recallDenominator}`,
	);
	check(
		"false-labelled: precision reddens (1/2)",
		score.precisionFound === 1 && score.precisionDenominator === 2,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("false-labelled: RED", !score.pass);
}

// --- existing fixture 5: an excluded site's edge is ignored (Q4) ----------
{
	const score = scoreBlind(
		indexOf(symbols, [site(A.id, 2), site(A.id, 6)]),
		labelsOf("excluded-ignored", [trueLabel(1, 2, A), excludedLabel(2, 6)]),
		{ lineOf: lines({ 2: "    A()", 6: "    A()" }) },
	);
	check("excluded: recall 1/1", score.recallFound === 1 && score.recallDenominator === 1);
	check(
		"excluded: edge ignored, precision 1/1",
		score.precisionFound === 1 && score.precisionDenominator === 1,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check(
		"excluded: GREEN (no defect flagged)",
		score.recallOk && score.precisionOk && score.missingSymbols.length === 0,
	);
}

// --- existing fixture 6: clean at n = 62 is a full PASS -------------------
{
	const many: SymbolEntry[] = [];
	const manySites: SiteEntry[] = [];
	const manyLabels: BlindLabel[] = [];
	const lineText: Record<number, string> = {};
	for (let i = 0; i < 62; i += 1) {
		const line = i * 3 + 1;
		const sym = symbol(`m.py:${line}:5`, `S${i}`, line, 5);
		many.push(sym);
		manySites.push(site(sym.id, line + 1));
		manyLabels.push({
			drawIndex: i + 1,
			file: "m.py",
			line: line + 1,
			column: 5,
			label: "true",
			category: "D",
			target: { file: "m.py", line, column: 5, qual: `S${i}` },
		});
		lineText[line + 1] = `    S${i}()`;
	}
	const score = scoreBlind(indexOf(many, manySites), labelsOf("clean-62", manyLabels), { lineOf: lines(lineText) });
	check("clean-62: recall 62/62", score.recallFound === 62 && score.recallDenominator === 62);
	check(
		"clean-62: precision 62/62",
		score.precisionFound === 62 && score.precisionDenominator === 62,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check(
		"clean-62: Wilson lower >= 0.8",
		score.wilsonLower !== null && score.wilsonLower >= 0.8,
		String(score.wilsonLower),
	);
	check("clean-62: full PASS", score.pass);
}

// --- (a106) fixture A: false site, same-name NON-SEEDED edge -> RED --------
{
	const index = indexOf(symbols, [site(A.id, 2), site(A2.id, 6)]);
	const labels = labelsOf("false-same-name-nonseeded", [trueLabel(1, 2, A), falseLabel(2, 6)]);
	const score = scoreBlind(index, labels, { lineOf: lines({ 2: "    A()", 6: "    A()" }) });
	const legacy = legacyPrecision(index, labels);
	check(
		"A: new rule reddens (precision 1/2)",
		score.precisionFound === 1 && score.precisionDenominator === 2,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("A: RED under the new rule", !score.precisionOk);
	check("A: OLD rule missed it (seeded-only precision 1/1)", legacy === 1, String(legacy));
}

// --- (a106) fixture B: true site, NON-SEEDED wrong same-name target -> RED -
{
	const index = indexOf(symbols, [site(A2.id, 2)]);
	const labels = labelsOf("true-wrong-same-name-nonseeded", [trueLabel(1, 2, A)]);
	const score = scoreBlind(index, labels, { lineOf: lines({ 2: "    A()" }) });
	const legacy = legacyPrecision(index, labels);
	check(
		"B: recall reddens (0/1)",
		score.recallFound === 0 && score.recallDenominator === 1,
		`${score.recallFound}/${score.recallDenominator}`,
	);
	check(
		"B: new rule reddens precision (0/1)",
		score.precisionFound === 0 && score.precisionDenominator === 1,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("B: RED under the new rule", !score.precisionOk);
	check("B: OLD rule scored no edge (n/a)", legacy === null, String(legacy));
}

// --- (a106) fixture C: same-line differently named callee is IGNORED ------
{
	const index = indexOf(symbols, [site(A.id, 2), site(C.id, 2)]);
	const labels = labelsOf("same-line-different-name", [trueLabel(1, 2, A)]);
	const score = scoreBlind(index, labels, { lineOf: lines({ 2: "    A()" }) });
	check("C: recall 1/1", score.recallFound === 1 && score.recallDenominator === 1);
	check(
		"C: differently named C edge ignored (precision 1/1)",
		score.precisionFound === 1 && score.precisionDenominator === 1,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("C: GREEN", score.recallOk && score.precisionOk);
}

// --- (a107) refusal: a drawn site with no readable name at its column ------
{
	const index = indexOf(symbols, [site(A.id, 2)]);
	const labels = labelsOf("unreadable", [trueLabel(1, 2, A)]);
	const label = labels.labels[0];
	if (label !== undefined) label.column = 1; // column 1 is whitespace in "    A()"
	const score = scoreBlind(index, labels, { lineOf: lines({ 2: "    A()" }) });
	check(
		"refusal: the unreadable site is counted, not skipped",
		score.unreadableSites === 1,
		String(score.unreadableSites),
	);
	check("refusal: the count > 0 is what the CLI refuses on (exit 6)", score.unreadableSites > 0);
}

// --- (a107) item 3: a second call of the name on the line, not drawn ------
{
	const index = indexOf(symbols, [site(A.id, 2)]);
	const labels = labelsOf("same-line-two-calls", [trueLabel(1, 2, A)]);
	const score = scoreBlind(index, labels, { lineOf: lines({ 2: "    A(); A()" }) });
	check(
		"item3: a drawn site on a line with two calls of its name counts",
		score.sameLineSameNameSites === 1,
		String(score.sameLineSameNameSites),
	);
}

// --- Wilson pinned to ADR 0008 --------------------------------------------
{
	const [lo54] = wilson(54, 60);
	const [lo55] = wilson(55, 60);
	check("wilson(54/60) = 0.7985", lo54 !== null && Math.abs(lo54 - 0.7985) < 0.0002, String(lo54));
	check("wilson(55/60) = 0.8193", lo55 !== null && Math.abs(lo55 - 0.8193) < 0.0002, String(lo55));
	check("wilson(0,0) = null", wilson(0, 0)[0] === null);
}

if (failures > 0) {
	console.log(`\nFAILURES: ${failures}`);
	process.exitCode = 1;
} else {
	console.log("\nall fixture controls green");
}
