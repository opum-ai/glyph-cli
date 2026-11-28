/**
 * Fixture control for the blind scorer (GCLI-174; DEC-303 (a105) item 4).
 *
 * In-memory fixtures only: no analyzer, no glyph, no checkout. It proves the
 * scorer REDDENS on each of the three defects the ruling names and is GREEN on a
 * clean case:
 *   1. a wrong-target resolution (a true site whose edge names another seeded target);
 *   2. a missed true site (a true site with no edge);
 *   3. a false-labelled site (a false site with an edge to a seeded target).
 * It also checks that an excluded site's edge is ignored (Q4) and pins the Wilson
 * formula against the values ADR 0008 prints (54/60 -> 0.7985, 55/60 -> 0.8193).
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
		column: 1,
		label: "true",
		category: "D",
		target: { file: target.file, line: target.line, column: target.column, qual: target.qualname ?? target.name },
	};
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

const A = symbol("m.py:1:5", "A", 1, 5);
const B = symbol("m.py:5:5", "B", 5, 5);
const symbols = [A, B];

// --- clean: both true sites resolve to their own target ---------------------
{
	const score = scoreBlind(
		indexOf(symbols, [site(A.id, 2), site(B.id, 6)]),
		labelsOf("clean", [trueLabel(1, 2, A), trueLabel(2, 6, B)]),
	);
	check("clean: recall 2/2", score.recallFound === 2 && score.recallDenominator === 2);
	check(
		"clean: precision 2/2",
		score.precisionFound === 2 && score.precisionDenominator === 2,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	// At n = 2 the Wilson lower bound cannot reach 0.8 (ADR 0008: 62 sites are the
	// floor), so GREEN here means no defect is flagged, not a gate PASS.
	check("clean: GREEN (no defect flagged)", score.recallOk && score.precisionOk && score.missingSymbols.length === 0);
}

// --- defect 1: wrong-target resolution (A resolves to B, a seeded target) ---
{
	const score = scoreBlind(
		indexOf(symbols, [site(B.id, 2), site(B.id, 6)]),
		labelsOf("wrong-target", [trueLabel(1, 2, A), trueLabel(2, 6, B)]),
	);
	check(
		"wrong-target: recall reddens (1/2)",
		score.recallFound === 1 && score.recallDenominator === 2,
		`${score.recallFound}/${score.recallDenominator}`,
	);
	check(
		"wrong-target: precision reddens (1/2)",
		score.precisionFound === 1 && score.precisionDenominator === 2,
		`${score.precisionFound}/${score.precisionDenominator}`,
	);
	check("wrong-target: RED", !score.pass);
}

// --- defect 2: a missed true site (no edge) --------------------------------
{
	const score = scoreBlind(
		indexOf(symbols, [site(B.id, 6)]),
		labelsOf("missed-true", [trueLabel(1, 2, A), trueLabel(2, 6, B)]),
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

// --- defect 3: a false-labelled site with an edge to a seeded target -------
{
	const score = scoreBlind(
		indexOf(symbols, [site(A.id, 2), site(A.id, 6)]),
		labelsOf("false-labelled", [
			trueLabel(1, 2, A),
			{ drawIndex: 2, file: "m.py", line: 6, column: 1, label: "false" },
		]),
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

// --- Q4: an excluded site's edge is ignored --------------------------------
{
	const score = scoreBlind(
		indexOf(symbols, [site(A.id, 2), site(A.id, 6)]),
		labelsOf("excluded-ignored", [
			trueLabel(1, 2, A),
			{ drawIndex: 2, file: "m.py", line: 6, column: 1, label: "excluded", category: "X" },
		]),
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

// --- clean at n = 62 is a full gate PASS -----------------------------------
{
	const many: SymbolEntry[] = [];
	const manySites: SiteEntry[] = [];
	const manyLabels: BlindLabel[] = [];
	for (let i = 0; i < 62; i += 1) {
		const line = i * 3 + 1;
		const sym = symbol(`m.py:${line}:5`, `S${i}`, line, 5);
		many.push(sym);
		manySites.push(site(sym.id, line + 1));
		manyLabels.push(trueLabel(i + 1, line + 1, sym));
	}
	const score = scoreBlind(indexOf(many, manySites), labelsOf("clean-62", manyLabels));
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

// --- Wilson pinned to ADR 0008 ---------------------------------------------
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
