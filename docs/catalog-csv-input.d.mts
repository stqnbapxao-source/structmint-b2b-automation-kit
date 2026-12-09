/** A catalog parsed with the browser preview's CSV rules. */
interface CatalogCsv {
	columns: string[];
	rows: string[][];
	rowCount: number;
}

/**
 * Parse CSV and preserve cell values as text.
 * @param csv The source CSV.
 * @param delimiter A field separator or 'auto'.
 * @returns Column names and rows in their original order.
 * @throws {Error} If the CSV is malformed or exceeds the supported limits.
 */
export function inspectCatalogCsv(csv: string, delimiter?: string): CatalogCsv;

/**
 * Check that the serving Actor preserves distinct keys.
 * @param rows Non-empty CSV data records without the header.
 * @param indexes Indexes of matching columns, in key order.
 * @param caseSensitive Whether case is retained when comparing values.
 * @throws {Error} If the Actor would merge distinct keys.
 */
export function assertDistinctActorKeys(rows: string[][], indexes: number[], caseSensitive: boolean): void;

/**
 * Count matching rows and report up to five repeated-key groups.
 * @param catalog The checked CSV.
 * @param selection Matching column names in key order.
 * @param caseSensitive Whether keys are compared with case preserved.
 * @param includeGroupExamples Must be true to include group examples.
 * @returns Counts and repeated-key examples.
 * @throws {Error} If the selected columns do not match the catalog.
 */
export function previewCatalogMatches(
	catalog: CatalogCsv,
	selection: string[],
	caseSensitive: boolean,
	includeGroupExamples: true,
): {
	outputRows: number;
	partialKeyRows: number;
	blankKeyRows: number;
	scientificKeyRows: number;
	duplicateGroupCount: number;
	duplicateGroups: { values: string[]; rowCount: number }[];
};
