/**
 * Local zero-auth CSV match-key preview tool (`structmint_catalog_preview`).
 */

export const PREVIEW_CSV_LIMIT = 20_000;
export const PREVIEW_KEY_LIMIT = 20;
export const PREVIEW_DELIMITERS = ["auto", ",", ";", "\t"] as const;

const GROUP_PREVIEW_LIMIT = 5;
const SCIENTIFIC_NOTATION = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)[eE][+-]\d+$/;

/** Parsed CSV columns and trimmed non-empty data rows. */
export interface CatalogCsvData {
	columns: string[];
	rows: string[][];
	rowCount: number;
}

/** Exact repeated-key summary produced for a set of matching columns. */
export interface CatalogPreviewResult {
	inputRows: number;
	outputRows: number;
	partialKeyRows: number;
	blankKeyRows: number;
	scientificKeyRows: number;
	duplicateGroupCount: number;
	duplicateGroups: Array<{ values: string[]; rowCount: number }>;
}

/** Standard MCP tool descriptor advertised in `tools/list`. */
export const CSV_PREVIEW_TOOL = {
	name: "structmint_catalog_preview",
	description:
		"Preview exact matching keys in a pasted CSV locally without an Apify token or Actor run.",
	inputSchema: {
		type: "object" as const,
		additionalProperties: false,
		properties: {
			csvText: { type: "string", minLength: 1, maxLength: PREVIEW_CSV_LIMIT },
			dedupeKeys: {
				type: "array",
				minItems: 1,
				maxItems: PREVIEW_KEY_LIMIT,
				uniqueItems: true,
				items: { type: "string", minLength: 1 },
			},
			delimiter: { type: "string", enum: [...PREVIEW_DELIMITERS], default: "auto" },
		},
		required: ["csvText", "dedupeKeys"],
	},
	outputSchema: {
		type: "object" as const,
		properties: {
			inputRows: { type: "integer" },
			outputRows: { type: "integer" },
			partialKeyRows: { type: "integer" },
			blankKeyRows: { type: "integer" },
			scientificKeyRows: { type: "integer" },
			duplicateGroupCount: { type: "integer" },
			duplicateGroups: {
				type: "array",
				items: {
					type: "object",
					properties: {
						values: { type: "array", items: { type: "string" } },
						rowCount: { type: "integer" },
					},
					required: ["values", "rowCount"],
				},
			},
		},
		required: [
			"inputRows",
			"outputRows",
			"partialKeyRows",
			"blankKeyRows",
			"scientificKeyRows",
			"duplicateGroupCount",
			"duplicateGroups",
		],
	},
	annotations: {
		title: "Preview catalog CSV keys without Apify",
		readOnlyHint: true,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
	},
};

function readSpreadsheetCsvSource(csv: string, delimiter: string): { source: string; separator: string } {
	const declaration = /^(?:\uFEFF)?sep=([,;\t])(?:\r\n|\n|\r)/i.exec(csv);
	return {
		source: declaration ? csv.slice(declaration[0].length) : csv,
		separator: declaration?.[1] ?? delimiter,
	};
}

function readCsvRows(source: string, delimiter: string): string[][] {
	const text = source.replace(/^\uFEFF/, "");
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let quoted = false;
	let closedQuote = false;

	for (let index = 0; index < text.length; index++) {
		const character = text[index];
		if (quoted) {
			if (character !== '"') {
				field += character;
			} else if (text[index + 1] === '"') {
				field += '"';
				index++;
			} else {
				quoted = false;
				closedQuote = true;
			}
			continue;
		}
		if (character === delimiter || character === "\r" || character === "\n") {
			row.push(field);
			field = "";
			closedQuote = false;
			if (character !== delimiter) {
				rows.push(row);
				row = [];
				if (character === "\r" && text[index + 1] === "\n") index++;
			}
			continue;
		}
		if (closedQuote && (character === " " || character === "\t")) continue;
		if (closedQuote || (character === '"' && field.length > 0)) {
			throw new Error("The CSV contains an unexpected quote. Check the quoted fields or use the original CSV export.");
		}
		if (character === '"') quoted = true;
		else field += character;
	}
	if (quoted) {
		throw new Error("The CSV ends inside a quoted field. Check that you copied or exported the whole file.");
	}
	if (field || row.length) rows.push([...row, field]);
	return rows;
}

function parseCatalogCsv(source: string, separator: string): CatalogCsvData {
	const [header = [], ...rows] = readCsvRows(source, separator).filter((row) => row.some((value) => value.trim()));
	if (!rows.length) throw new Error("Include a header row and at least one data row.");
	const columns = header.map((value, index) => value.trim() || `column_${index + 1}`);
	if (new Set(columns).size !== columns.length || columns.includes("__proto__")) {
		throw new Error("Give every CSV column a unique, usable header before preparing the run.");
	}
	if (rows.some((row) => row.slice(columns.length).some((value) => value.trim()))) {
		throw new Error("Some rows have values beyond the header. Check the column count and quoted fields.");
	}
	return { columns, rows, rowCount: rows.length };
}

function detectCatalogCsv(source: string): CatalogCsvData {
	let detected: CatalogCsvData | undefined;
	let singleColumn: CatalogCsvData | undefined;
	let commaError: unknown;

	for (const separator of [",", ";", "\t"] as const) {
		let parsed: CatalogCsvData;
		try {
			parsed = parseCatalogCsv(source, separator);
		} catch (cause) {
			if (separator === ",") commaError = cause;
			continue;
		}
		if (parsed.columns.length === 1) {
			if (separator === ",") singleColumn = parsed;
			continue;
		}
		if (detected) {
			throw new Error("More than one separator fits. Choose the column separator or add an Excel sep= line to this file.");
		}
		detected = parsed;
	}

	if (detected || singleColumn) return (detected ?? singleColumn)!;
	throw new Error("Could not detect the column separator. Choose it explicitly and check the CSV.", { cause: commaError });
}

/**
 * Inspects and parses inline CSV text with delimiter resolution.
 * @param csv Raw CSV text.
 * @param delimiter Delimiter choice (`"auto"`, `","`, `";"`, or `"\t"`).
 * @returns Validated column names and data rows.
 */
export function inspectCatalogCsv(csv: string, delimiter = "auto"): CatalogCsvData {
	if (csv.startsWith("PK\u0003\u0004") || csv.includes("\u0000")) {
		throw new Error("Save the worksheet as CSV UTF-8, or paste the cells with their headers and select Tab (copied cells).");
	}
	const { source, separator } = readSpreadsheetCsvSource(csv, delimiter);
	return separator === "auto" ? detectCatalogCsv(source) : parseCatalogCsv(source, separator);
}

/**
 * Computes case-sensitive match group counts and up to five duplicate key examples in CSV order.
 * @param catalog Validated CSV columns and data rows.
 * @param selection Matching column headers selected by the caller.
 * @returns Expected output counts and duplicate group examples.
 */
export function previewCatalogMatches(catalog: CatalogCsvData, selection: readonly string[]): CatalogPreviewResult {
	if (!selection.length || selection.some((key) => !catalog.columns.includes(key))) {
		throw new Error("Choose matching columns from the CSV.");
	}
	if (selection.length > PREVIEW_KEY_LIMIT) {
		throw new Error(`Choose up to ${PREVIEW_KEY_LIMIT} matching columns.`);
	}
	const indexes = selection.map((key) => catalog.columns.indexOf(key));
	const groups = new Map<string, number>();
	let partialKeyRows = 0;
	let blankKeyRows = 0;
	let scientificKeyRows = 0;

	for (const row of catalog.rows) {
		const parts = indexes.map((index) => row[index]?.trim() ?? "");
		if (parts.every((part) => part === "")) {
			blankKeyRows++;
			continue;
		}
		if (parts.includes("")) partialKeyRows++;
		if (parts.some((part) => SCIENTIFIC_NOTATION.test(part))) scientificKeyRows++;
		const serializedKey = JSON.stringify(parts);
		groups.set(serializedKey, (groups.get(serializedKey) ?? 0) + 1);
	}

	const duplicateGroups: Array<{ values: string[]; rowCount: number }> = [];
	let duplicateGroupCount = 0;
	for (const [serializedKey, rowCount] of groups) {
		if (rowCount < 2) continue;
		duplicateGroupCount++;
		if (duplicateGroups.length < GROUP_PREVIEW_LIMIT) {
			duplicateGroups.push({ values: JSON.parse(serializedKey) as string[], rowCount });
		}
	}

	return {
		inputRows: catalog.rowCount,
		outputRows: groups.size + blankKeyRows,
		partialKeyRows,
		blankKeyRows,
		scientificKeyRows,
		duplicateGroupCount,
		duplicateGroups,
	};
}

/**
 * Executes `structmint_catalog_preview` completely locally with zero network calls or Apify spend.
 * @param rawArgs Untrusted MCP `tools/call` arguments object.
 * @returns MCP response payload with `content` and `structuredContent`.
 */
export function runCatalogPreviewTool(
	rawArgs: Record<string, unknown>,
): { isError?: boolean; content: Array<{ type: "text"; text: string }>; structuredContent?: CatalogPreviewResult } {
	const { csvText, dedupeKeys, delimiter = "auto" } = rawArgs;
	try {
		if (Object.keys(rawArgs).some((key) => !Object.hasOwn(CSV_PREVIEW_TOOL.inputSchema.properties, key))) {
			throw new Error("Use only csvText, dedupeKeys, and the optional delimiter.");
		}
		if (typeof csvText !== "string" || !csvText.trim() || csvText.length > PREVIEW_CSV_LIMIT) {
			throw new Error(`Paste nonempty CSV text up to ${PREVIEW_CSV_LIMIT.toLocaleString("en-US")} characters.`);
		}
		if (
			!Array.isArray(dedupeKeys) ||
			dedupeKeys.length === 0 ||
			dedupeKeys.length > PREVIEW_KEY_LIMIT ||
			dedupeKeys.some((key) => typeof key !== "string" || !key.trim()) ||
			new Set(dedupeKeys).size !== dedupeKeys.length
		) {
			throw new Error(`Choose one to ${PREVIEW_KEY_LIMIT} distinct matching column names from the CSV.`);
		}
		if (typeof delimiter !== "string" || !(PREVIEW_DELIMITERS as readonly string[]).includes(delimiter)) {
			throw new Error("Choose auto, comma, semicolon, or a tab character as the delimiter.");
		}
		const catalog = inspectCatalogCsv(csvText, delimiter);
		const result = previewCatalogMatches(catalog, dedupeKeys);
		return {
			content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
			structuredContent: result,
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : "Could not preview this CSV.";
		return { isError: true, content: [{ type: "text", text: message }] };
	}
}
