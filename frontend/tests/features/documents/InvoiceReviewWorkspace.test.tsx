// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useReviewAwareExtraction } from "../../../src/features/documents/hooks/useReviewAwareExtraction";
import { useInvoiceFieldReviewHistory } from "../../../src/features/documents/hooks/useInvoiceFieldReviewHistory";
import { useSubmitInvoiceFieldReview } from "../../../src/features/documents/hooks/useSubmitInvoiceFieldReview";

import { InvoiceReviewWorkspace } from "../../../src/features/documents/components/InvoiceReviewWorkspace";

vi.mock(
  "../../../src/features/documents/hooks/useReviewAwareExtraction",
  () => ({
    useReviewAwareExtraction: vi.fn(),
  }),
);

vi.mock(
  "../../../src/features/documents/hooks/useInvoiceFieldReviewHistory",
  () => ({
    useInvoiceFieldReviewHistory: vi.fn(),
  }),
);

vi.mock(
  "../../../src/features/documents/hooks/useSubmitInvoiceFieldReview",
  () => ({
    useSubmitInvoiceFieldReview: vi.fn(),
  }),
);

afterEach(() => {
  cleanup();
});

const mockedUseReviewAwareExtraction = vi.mocked(useReviewAwareExtraction);
const mockedUseInvoiceFieldReviewHistory = vi.mocked(
  useInvoiceFieldReviewHistory,
);
const mockedUseSubmitInvoiceFieldReview = vi.mocked(
  useSubmitInvoiceFieldReview,
);

function makeField(overrides: Record<string, unknown> = {}) {
  return {
    original_value: "INV-100",
    effective_value: "INV-100",
    review_status: "pending",
    latest_review: null,
    evidence: [],
    references: [],
    ...overrides,
  };
}

function makeExtraction(fields: Record<string, unknown>) {
  return {
    document_id: "document-123",
    attempt_id: "attempt-001",
    created_at: "2026-11-28T10:00:00Z",
    document_type: "invoice" as const,
    fields: {
      invoice_number: makeField(),
      invoice_date: makeField(),
      due_date: makeField(),
      vendor_name: makeField(),
      customer_name: makeField(),
      subtotal: makeField(),
      tax_amount: makeField(),
      total_amount: makeField(),
      currency: makeField(),
      ...fields,
    },
  };
}

function renderWorkspace(
  fields: Record<string, unknown>,
  onNavigateToPage: (page: number) => void,
) {
  mockedUseReviewAwareExtraction.mockReturnValue({
    isPending: false,
    isError: false,
    data: makeExtraction(fields),
  } as ReturnType<typeof useReviewAwareExtraction>);

  mockedUseInvoiceFieldReviewHistory.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      document_id: "document-123",
      attempt_id: "attempt-001",
      total_reviews: 0,
      reviews: [],
    },
  } as ReturnType<typeof useInvoiceFieldReviewHistory>);

  mockedUseSubmitInvoiceFieldReview.mockReturnValue({
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
  } as unknown as ReturnType<typeof useSubmitInvoiceFieldReview>);

  return render(
    <InvoiceReviewWorkspace
      documentId="document-123"
      attemptId="attempt-001"
      attemptNumber={1}
      onNavigateToPage={onNavigateToPage}
    />,
  );
}

describe("InvoiceReviewWorkspace evidence navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("navigates to the page attached to an evidence item", () => {
    const onNavigateToPage = vi.fn();

    renderWorkspace(
      {
        invoice_number: makeField({
          evidence: [
            {
              text: "Invoice No. INV-100",
              reference: { page_number: 2 },
            },
          ],
        }),
      },
      onNavigateToPage,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Go to PDF page 2" }),
    );

    expect(onNavigateToPage).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("navigates using field references when evidence text is unavailable", () => {
    const onNavigateToPage = vi.fn();

    renderWorkspace(
      {
        invoice_number: makeField({
          evidence: [],
          references: [
            { type: "page", page_number: 3 },
          ],
        }),
      },
      onNavigateToPage,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Go to PDF page 3" }),
    );

    expect(onNavigateToPage).toHaveBeenCalledExactlyOnceWith(3);
  });

  it("does not create navigation controls for invalid page numbers", () => {
    const onNavigateToPage = vi.fn();

    renderWorkspace(
      {
        invoice_number: makeField({
          evidence: [],
          references: [
            { type: "page", page_number: 0 },
            { type: "page", page_number: -1 },
            { type: "page", page_number: 1.5 },
            { type: "page", page_number: "2" },
          ],
        }),
      },
      onNavigateToPage,
    );

    expect(
      screen.queryByRole("button", { name: /Go to PDF page/ }),
    ).not.toBeInTheDocument();

    expect(onNavigateToPage).not.toHaveBeenCalled();
  });

  it("preserves spreadsheet cell references as readable metadata", () => {
    const onNavigateToPage = vi.fn();

    renderWorkspace(
      {
        invoice_number: makeField({
          evidence: [
            {
              text: "Invoice number",
              reference: {
                sheet_name: "Invoices",
                cell_reference: "B12",
              },
            },
          ],
        }),
      },
      onNavigateToPage,
    );

    expect(screen.getByText("Invoices")).toBeInTheDocument();
    expect(screen.getByText("B12")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Go to PDF page/ }),
    ).not.toBeInTheDocument();
  });
});
