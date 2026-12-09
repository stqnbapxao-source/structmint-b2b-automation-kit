// Bulk Media Actor event prices in microdollars (USD × 1,000,000), verified 2026-12-09.
export const bulkMediaPrices = {
  free:   { start: 50, download: 1800, optimize: 1500, store: 2500, upload: 5000 },
  bronze: { start: 50, download: 1800, optimize: 1400, store: 2400, upload: 4600 },
  silver: { start: 50, download: 1600, optimize: 1300, store: 2300, upload: 4300 },
  gold:   { start: 50, download: 1400, optimize: 1200, store: 2200, upload: 4000 },
};

/**
 * Scales a whole sample count and rounds up without floating-point rounding errors.
 * @param {number} count Measured sample count or byte size.
 * @param {number} downloads Planned number of successful downloads.
 * @param {number} sampleDownloads Successful downloads in the sample.
 * @returns {number} Scaled count rounded up to a whole unit.
 */
function scaleBulkMediaSampleCount(count, downloads, sampleDownloads) {
  const denominator = BigInt(sampleDownloads);
  return Number((BigInt(count) * BigInt(downloads) + denominator - 1n) / denominator);
}

/**
 * Scales measured conversion and byte counts to the expected downloads in one run.
 * @param {object} sample Bulk Media OUTPUT JSON from a completed representative run.
 * @param {number} downloads Expected successful downloads in the planned run.
 * @returns {{optimized: number, storedMiB: number, uploadedMiB: number}} Estimate form values.
 * @throws {Error} If the sample or expected download count cannot support an estimate.
 */
export function projectBulkMediaSample(sample, downloads) {
  if (!Number.isInteger(downloads) || downloads < 0 || downloads > 50_000) {
    throw new Error('Enter an expected download count from 0 to 50,000.');
  }
  const sampleDownloads = sample?.downloadedCount;
  const sampleOptimized = sample?.optimizedImagesCount;
  const storedBytes = sample?.billing?.totalStoredBytes;
  const uploadedBytes = sample?.billing?.totalCloudBytes;
  if (sample?.status !== 'SUCCEEDED' || sample.budgetLimitReached !== false ||
      ![sampleDownloads, sampleOptimized, storedBytes, uploadedBytes].every(value => Number.isSafeInteger(value) && value >= 0) ||
      sampleDownloads === 0 || sampleOptimized > sampleDownloads) {
    throw new Error('Choose OUTPUT JSON from a successful Bulk Media sample with downloads and no budget stop.');
  }
  const projectedStoredBytes = scaleBulkMediaSampleCount(storedBytes, downloads, sampleDownloads);
  const projectedUploadedBytes = scaleBulkMediaSampleCount(uploadedBytes, downloads, sampleDownloads);
  if (![projectedStoredBytes, projectedUploadedBytes].every(Number.isSafeInteger)) {
    throw new Error('The projected storage size is too large. Try a smaller batch.');
  }
  return {
    optimized: scaleBulkMediaSampleCount(sampleOptimized, downloads, sampleDownloads),
    storedMiB: projectedStoredBytes / 1_048_576,
    uploadedMiB: projectedUploadedBytes / 1_048_576,
  };
}
