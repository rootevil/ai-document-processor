// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { renderHook, waitFor } from "@testing-library/react";

import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

import { describe, expect, it, vi } from "vitest";

import { getOriginalAttemptExtraction } from "../../../src/lib/api/reviewApi";

import { useOriginalAttemptExtraction } from "../../../src/features/documents/hooks/useOriginalAttemptExtraction";

import type { OriginalAttemptExtractionResponse } from "../../../src/types/review";

// Mock the API request while keeping the actual query hook.
vi.mock("../../../src/lib/api/reviewApi", () => ({
  getOriginalAttemptExtraction: vi.fn(),
}));

const mockedGetOriginalAttemptExtraction = vi.mocked(
  getOriginalAttemptExtraction,
);

const attemptOneFixture: OriginalAttemptExtractionResponse = {
  attempt_id: "attempt-001",
  created_at: "2026-11-28T10:00:00Z",
  extracted_data: {
    invoice_extraction: {
      fields: {
        invoice_number: {
          value: "INV-OLD",
        },
      },
    },
  },
};

const attemptTwoFixture: OriginalAttemptExtractionResponse = {
  attempt_id: "attempt-002",
  created_at: "2026-11-28T10:05:00Z",
  extracted_data: {
    invoice_extraction: {
      fields: {
        invoice_number: {
          value: "INV-NEW",
        },
      },
    },
  },
};

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return function Wrapper({
    children,
  }: {
    children: React.ReactNode;
  }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

describe("useOriginalAttemptExtraction", () => {
  it("loads the original extraction for a specific attempt", async () => {
    mockedGetOriginalAttemptExtraction.mockResolvedValue(
      attemptOneFixture,
    );

    const { result } = renderHook(
      () =>
        useOriginalAttemptExtraction(
          "document-123",
          "attempt-001",
        ),
      {
        wrapper: createWrapper(),
      },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(attemptOneFixture);

    expect(mockedGetOriginalAttemptExtraction).toHaveBeenCalledWith(
      "document-123",
      "attempt-001",
      expect.any(AbortSignal),
    );
  });

  it("uses a separate extraction when the selected attempt changes", async () => {
    mockedGetOriginalAttemptExtraction
      .mockResolvedValueOnce(attemptOneFixture)
      .mockResolvedValueOnce(attemptTwoFixture);

    const { result, rerender } = renderHook(
      ({ attemptId }) =>
        useOriginalAttemptExtraction(
          "document-123",
          attemptId,
        ),
      {
        initialProps: {
          attemptId: "attempt-001",
        },
        wrapper: createWrapper(),
      },
    );

    await waitFor(() => {
      expect(result.current.data?.attempt_id).toBe("attempt-001");
    });

    rerender({
      attemptId: "attempt-002",
    });

    await waitFor(() => {
      expect(result.current.data?.attempt_id).toBe("attempt-002");
    });

    expect(
      mockedGetOriginalAttemptExtraction,
    ).toHaveBeenNthCalledWith(
      1,
      "document-123",
      "attempt-001",
      expect.any(AbortSignal),
    );

    expect(
      mockedGetOriginalAttemptExtraction,
    ).toHaveBeenNthCalledWith(
      2,
      "document-123",
      "attempt-002",
      expect.any(AbortSignal),
    );

    expect(result.current.data?.extracted_data).toEqual(
      attemptTwoFixture.extracted_data,
    );
  });

  it("does not request an extraction without an attempt ID", () => {
    const { result } = renderHook(
      () =>
        useOriginalAttemptExtraction(
          "document-123",
          "",
        ),
      {
        wrapper: createWrapper(),
      },
    );

    expect(result.current.fetchStatus).toBe("idle");

    expect(
      mockedGetOriginalAttemptExtraction,
    ).not.toHaveBeenCalled();
  });

  it("preserves errors when an attempt extraction is unavailable", async () => {
    mockedGetOriginalAttemptExtraction.mockRejectedValue(
      new Error("No extraction snapshot found"),
    );

    const { result } = renderHook(
      () =>
        useOriginalAttemptExtraction(
          "document-123",
          "attempt-missing",
        ),
      {
        wrapper: createWrapper(),
      },
    );

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error?.message).toBe(
      "No extraction snapshot found",
    );

    expect(result.current.data).toBeUndefined();
  });
});