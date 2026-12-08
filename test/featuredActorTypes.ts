import type { StructMintActorSlug } from "@structmint/b2b-automation-kit";

const featuredActors = [
  "bulk-file-media-downloader",
  "dataset-lead-dedupe-normalizer",
  "audio-podcast-transcriber",
  "pdf-structured-tables-watch",
  "pdf-image-ocr-text-extractor",
  "google-sheets-dataset-sync",
  "ai-image-upscaler-2x-4x-batch",
  "pagespeed-lighthouse-cwv-auditor",
] as const satisfies readonly StructMintActorSlug[];

// @ts-expect-error Misspelled Actor slugs must still fail to compile.
const misspelled: StructMintActorSlug = "bulk-file-media-download";
void featuredActors;
void misspelled;
