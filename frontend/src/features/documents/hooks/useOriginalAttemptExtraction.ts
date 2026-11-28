import { useQuery } from "@tanstack/react-query";

import { getOriginalAttemptExtraction } from "../../../lib/api/reviewApi";

/**
 * A separate cache entry is maintained for every document attempt.
 *
 * This prevents extraction data from one processing attempt
 * from being displayed when another attempt is selected.
 */
export const ORIGINAL_ATTEMPT_EXTRACTION_QUERY_KEY = (
  documentId: string,
  attemptId: string,
) =>
  [
    "documents",
    documentId,
    "attempts",
    attemptId,
    "extraction",
  ] as const;

/**
 * Retrieve the immutable machine-generated extraction
 * belonging to one specific processing attempt.
 *
 * This endpoint does not return the latest document-level
 * result. It returns the saved snapshot for the supplied attempt.
 */
export function useOriginalAttemptExtraction(
  documentId: string,
  attemptId: string,
) {
  return useQuery({
    queryKey: ORIGINAL_ATTEMPT_EXTRACTION_QUERY_KEY(
      documentId,
      attemptId,
    ),

    queryFn: ({ signal }) =>
      getOriginalAttemptExtraction(
        documentId,
        attemptId,
        signal,
      ),

    // Do not make requests until both identifiers are available.
    enabled: documentId.length > 0 && attemptId.length > 0,

    // A missing attempt snapshot should be shown as an error,
    // not silently replaced with another attempt's extraction.
    retry: false,
  });
}