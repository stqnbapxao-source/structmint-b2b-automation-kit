import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(scriptDir, "b2b-signal-benchmarks-2026-w49.json");
const benchmark = JSON.parse(fs.readFileSync(dataPath, "utf-8"));

const totalDeptRoles = Object.values(benchmark.departmentHiringBreakdown).reduce((a, b) => a + Number(b || 0), 0);
const rankedDepts = Object.entries(benchmark.departmentHiringBreakdown)
	.sort((a, b) => Number(b[1]) - Number(a[1]))
	.slice(0, 5)
	.map(([dept, count]) => ({
		department: dept,
		roles: count,
		sharePct: totalDeptRoles > 0 ? Number(((Number(count) / totalDeptRoles) * 100).toFixed(1)) : 0,
	}));

console.log(
	JSON.stringify(
		{
			releaseId: benchmark.releaseId,
			verifiedCorporateDomains: benchmark.summary.verifiedCorporateDomains,
			domainVerificationRatePct: benchmark.summary.domainVerificationRatePct,
			dnsHygieneSummary: benchmark.summary.dnsHygieneSummary,
			...(benchmark.summary.commercialPostureSummary
				? { commercialPostureSummary: benchmark.summary.commercialPostureSummary }
				: {}),
			topHiringDepartments: rankedDepts,
			corporateGraphQuarters: benchmark.summary.corporateGraphQuarters,
			storeActorsUrl: "https://apify.com/structmint",
		},
		null,
		2,
	),
);
