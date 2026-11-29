// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";

import { MemoryRouter, Route, Routes } from "react-router-dom";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import {
  getDocument,
  processDocument,
  getProcessingHistory,
} from "../../../src/lib/api/documentsApi";

import {
  getOriginalAttemptExtraction,
  getInvoiceFieldReviewHistory,
  getReviewAwareExtraction,
  submitInvoiceFieldReview,
} from "../../../src/lib/api/reviewApi";

const mockedGetOriginalAttemptExtraction = vi.mocked(
  getOriginalAttemptExtraction,
);
const mockedGetProcessingHistory = vi.mocked(getProcessingHistory);
const mockedGetReviewAwareExtraction = vi.mocked(getReviewAwareExtraction);
const mockedGetInvoiceFieldReviewHistory = vi.mocked(
  getInvoiceFieldReviewHistory,
);
const mockedSubmitInvoiceFieldReview = vi.mocked(submitInvoiceFieldReview);

import { DocumentDetailsPage } from "../../../src/features/documents/pages/DocumentDetailsPage";

import type {
  DocumentRecord,
  ProcessDocumentResponse,
} from "../../../src/types/document";

// Mock API calls so the tests do not require a running backend.
vi.mock("../../../src/lib/api/documentsApi", () => ({
  getDocument: vi.fn(),
  downloadDocument: vi.fn(() => new Promise(() => {})),
  processDocument: vi.fn(),
  getProcessingResult: vi.fn(),
  getProcessingHistory: vi.fn(),
}));

vi.mock("../../../src/lib/api/reviewApi", () => ({
  getOriginalAttemptExtraction: vi.fn(),
  getInvoiceFieldReviewHistory: vi.fn(),
  getReviewAwareExtraction: vi.fn(),
  submitInvoiceFieldReview: vi.fn(),
}));

const mockedGetDocument = vi.mocked(getDocument);
const mockedProcessDocument = vi.mocked(processDocument);

const documentFixture: DocumentRecord = {
  id: "document-123",
  original_filename: "invoice.pdf",
  stored_filename: "stored-invoice.pdf",
  content_type: "application/pdf",
  file_size: 1024,
  status: "uploaded",
  uploaded_at: "2026-11-27T10:00:00Z",
};

const reviewFieldNames = [
  "invoice_number",
  "invoice_date",
  "due_date",
  "vendor_name",
  "customer_name",
  "subtotal",
  "tax_amount",
  "total_amount",
  "currency",
] as const;

const reviewAwareFixture = {
  document_id: "document-123",
  attempt_id: "attempt-001",
  created_at: "2026-11-27T10:00:04Z",
  document_type: "invoice" as const,
  fields: Object.fromEntries(
    reviewFieldNames.map((fieldName) => [
      fieldName,
      {
        value: fieldName === "invoice_number" ? "INV-OLD" : null,
        original_value: fieldName === "invoice_number" ? "INV-OLD" : null,
        effective_value: fieldName === "invoice_number" ? "INV-OLD" : null,
        normalization_status:
          fieldName === "invoice_number" ? "normalized" : "missing",
        source: fieldName === "invoice_number" ? "rule_based" : null,
        evidence:
          fieldName === "invoice_number"
            ? [{ text: "Invoice No. INV-OLD", reference: { page_number: 1 } }]
            : [],
        references:
          fieldName === "invoice_number"
            ? [{ type: "page", page_number: 1 }]
            : [],
        review_status: "pending",
        latest_review: null,
      },
    ]),
  ),
};

const reviewHistoryFixture = {
  document_id: "document-123",
  attempt_id: "attempt-001",
  total_reviews: 0,
  reviews: [],
};

// A realistic successful processing response.
// Keep the attempt metadata consistent with the assertions below.
const processingFixture: ProcessDocumentResponse = {
  document_id: "document-123",
  attempt_id: "attempt-123",
  attempt_number: 1,
  original_filename: "invoice.pdf",
  status: "completed",
  extraction: {
    source_filename: "stored-invoice.pdf",
    file_type: "pdf",
    invoice_extraction: {
      document_type: "invoice",
      fields: {
        invoice_number: {
          value: "INV-1001",
          normalization_status: "normalized",
          source: "rule_based",
          references: [{ type: "page", page_number: 1 }],
        },
        invoice_date: {
          value: null,
          normalization_status: "missing",
          source: "rule_based",
          references: [],
        },
        due_date: {
          value: null,
          normalization_status: "missing",
          source: "rule_based",
          references: [],
        },
        vendor_name: {
          value: "Example Vendor",
          normalization_status: "normalized",
          source: "rule_based",
          references: [{ type: "page", page_number: 1 }],
        },
        customer_name: {
          value: "Example Customer",
          normalization_status: "normalized",
          source: "rule_based",
          references: [{ type: "page", page_number: 1 }],
        },
        subtotal: {
          value: "$1000",
          normalization_status: "normalized",
          source: "rule_based",
          references: [{ type: "page", page_number: 1 }],
        },
        tax_amount: {
          value: null,
          normalization_status: "missing",
          source: "rule_based",
          references: [],
        },
        total_amount: {
          value: "$1150",
          normalization_status: "normalized",
          source: "rule_based",
          references: [{ type: "page", page_number: 1 }],
        },
        currency: {
          value: "$",
          normalization_status: "needs_review",
          source: "rule_based",
          references: [{ type: "page", page_number: 1 }],
        },
      },
    },
  },
};

// Represents the immutable extraction snapshot saved for one attempt.
function makeOriginalAttemptExtraction(
  attemptId: string,
  extractedData: Record<string, unknown> = processingFixture.extraction,
) {
  return {
    attempt_id: attemptId,
    extracted_data: extractedData,
    created_at: "2026-11-27T10:00:04Z",
  };
}

// A minimal original extraction snapshot for the existing review fixture.
const reviewAttemptExtractionFixture = {
  invoice_extraction: {
    document_type: "invoice",
    fields: {
      invoice_number: {
        value: "INV-OLD",
        normalization_status: "normalized",
        source: "rule_based",
        references: [{ type: "page", page_number: 1 }],
      },
    },
  },
};

// Match the complete paragraph text rather than depending on how
// React splits adjacent text and numeric children into DOM nodes.
function findAttemptNumber(attemptNumber: number) {
  const expectedText = `Attempt #${attemptNumber}`;

  return screen.findByText((_, element) => {
    return (
      element?.tagName === "P" &&
      element.textContent?.replace(/\s+/g, " ").trim() === expectedText
    );
  });
}

function renderDetailsPage() {
  // A fresh query client prevents cached data leaking between tests.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/documents/document-123"]}>
        <Routes>
          <Route
            path="/documents/:documentId"
            element={<DocumentDetailsPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();

  // A newly uploaded document has no saved extraction yet.
  // No extraction snapshot exists unless a test explicitly provides one.
  mockedGetOriginalAttemptExtraction.mockRejectedValue(
    new Error("No extraction snapshot found"),
  );

  // Its processing history is initially empty.
  mockedGetProcessingHistory.mockResolvedValue({
    document_id: "document-123",
    original_filename: "invoice.pdf",
    total_attempts: 0,
    attempts: [],
  });
  mockedGetReviewAwareExtraction.mockResolvedValue(reviewAwareFixture);
  mockedGetInvoiceFieldReviewHistory.mockResolvedValue(reviewHistoryFixture);
  mockedSubmitInvoiceFieldReview.mockResolvedValue({
    review_id: "review-001",
    attempt_id: "attempt-001",
    review_sequence: 1,
    field_name: "invoice_number",
    decision: "approved",
    corrected_value: null,
    reviewer_id: null,
    reviewed_at: "2026-11-27T10:05:00Z",
  });
});

afterEach(() => {
  cleanup();
});

describe("Document details page", () => {
  it("displays document metadata returned by the API", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);

    renderDetailsPage();

    expect(
      await screen.findByRole("heading", { name: "invoice.pdf" }),
    ).toBeInTheDocument();

    expect(screen.getByText("application/pdf")).toBeInTheDocument();
    expect(screen.getByText("1.0 KB")).toBeInTheDocument();
    expect(screen.getByText("stored-invoice.pdf")).toBeInTheDocument();
    expect(screen.getByText("uploaded")).toBeInTheDocument();

    expect(mockedGetDocument).toHaveBeenCalledWith(
      "document-123",
      expect.any(AbortSignal),
    );
  });

  it("displays an API error when the document cannot be loaded", async () => {
    mockedGetDocument.mockRejectedValue(new Error("Document not found"));

    renderDetailsPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Document not found",
    );

    expect(
      screen.getByRole("link", { name: "Back to documents" }),
    ).toHaveAttribute("href", "/");
  });

  it("processes a document and displays the extraction result", async () => {
    mockedGetProcessingHistory
      .mockResolvedValueOnce({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 0,
        attempts: [],
      })
      .mockResolvedValue({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 1,
        attempts: [
          {
            attempt_id: "attempt-123",
            document_id: "document-123",
            attempt_number: 1,
            status: "completed",
            error_code: null,
            error_message: null,
            started_at: "2026-11-27T10:00:00Z",
            completed_at: "2026-11-27T10:00:04Z",
          },
        ],
      });

    mockedGetOriginalAttemptExtraction.mockResolvedValue(
      makeOriginalAttemptExtraction("attempt-123"),
    );
    mockedGetDocument.mockResolvedValue(documentFixture);
    mockedProcessDocument.mockResolvedValue(processingFixture);

    renderDetailsPage();

    // Wait until the document has loaded before starting processing.
    await screen.findByRole("heading", { name: "invoice.pdf" });

    fireEvent.click(screen.getByRole("button", { name: "Process document" }));

    // Verify the backend was called with the correct document ID.
    await waitFor(() => {
      expect(mockedProcessDocument).toHaveBeenCalledWith("document-123");
    });

    // Verify that the processing attempt is displayed.
    expect(await findAttemptNumber(1)).toBeInTheDocument();

    // Verify the structured invoice fields are displayed.
    expect(screen.getByText("Invoice number")).toBeInTheDocument();
    expect(screen.getByText("Vendor")).toBeInTheDocument();
    expect(screen.getByText("Currency")).toBeInTheDocument();
    expect(screen.getAllByText("Not detected")).toHaveLength(3);

    // Internal processing diagnostics must not appear as invoice fields.
    expect(screen.queryByText("source filename")).not.toBeInTheDocument();
    expect(screen.queryByText("business fields")).not.toBeInTheDocument();

    expect(screen.getByText(/Attempt ID:\s*attempt-123/)).toBeInTheDocument();

    expect(screen.getByText("INV-1001")).toBeInTheDocument();
    expect(screen.getByText("$1150")).toBeInTheDocument();
    expect(screen.getAllByText("completed").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Attempt #1/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(
      screen.queryByText(
        "This attempt did not produce a successful extraction.",
      ),
    ).not.toBeInTheDocument();
  });

  it("displays processing history, including unsuccessful attempts", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);
    mockedGetProcessingHistory.mockResolvedValue({
      document_id: "document-123",
      original_filename: "invoice.pdf",
      total_attempts: 2,
      attempts: [
        {
          attempt_id: "attempt-002",
          document_id: "document-123",
          attempt_number: 2,
          status: "failed",
          error_code: "EXTRACTION_FAILED",
          error_message: "The document could not be extracted.",
          started_at: "2026-11-27T10:05:00Z",
          completed_at: "2026-11-27T10:05:03Z",
        },
        {
          attempt_id: "attempt-001",
          document_id: "document-123",
          attempt_number: 1,
          status: "completed",
          error_code: null,
          error_message: null,
          started_at: "2026-11-27T10:00:00Z",
          completed_at: "2026-11-27T10:00:04Z",
        },
      ],
    });

    renderDetailsPage();

    expect(
      await screen.findByRole("heading", { name: "invoice.pdf" }),
    ).toBeInTheDocument();

    expect(
      await screen.findByRole("heading", { name: "Processing history" }),
    ).toBeInTheDocument();

    expect(screen.getByText("Total attempts: 2")).toBeInTheDocument();
    expect(await findAttemptNumber(2)).toBeInTheDocument();
    expect(await findAttemptNumber(1)).toBeInTheDocument();
    expect(screen.getAllByText("failed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("completed").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("The document could not be extracted.").length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("attempt-002")).toBeInTheDocument();
    expect(screen.getByText("attempt-001")).toBeInTheDocument();

    expect(mockedGetProcessingHistory).toHaveBeenCalledWith(
      "document-123",
      expect.any(AbortSignal),
    );
  });

  it("shows an empty state when there are no processing attempts", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);

    renderDetailsPage();

    expect(
      await screen.findByRole("heading", { name: "Processing history" }),
    ).toBeInTheDocument();

    expect(
      screen.getByText("No processing attempts have been recorded."),
    ).toBeInTheDocument();
    expect(screen.getByText("Total attempts: 0")).toBeInTheDocument();
  });

  it("disables the process button while processing is underway", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);

    // Keep the API request pending so we can inspect the loading state.
    let resolveProcessing!: (value: ProcessDocumentResponse) => void;

    mockedProcessDocument.mockReturnValue(
      new Promise((resolve) => {
        resolveProcessing = resolve;
      }),
    );

    mockedGetProcessingHistory
      .mockResolvedValueOnce({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 0,
        attempts: [],
      })
      .mockResolvedValue({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 1,
        attempts: [
          {
            attempt_id: "attempt-123",
            document_id: "document-123",
            attempt_number: 1,
            status: "completed",
            error_code: null,
            error_message: null,
            started_at: "2026-11-27T10:00:00Z",
            completed_at: "2026-11-27T10:00:04Z",
          },
        ],
      });

    mockedGetOriginalAttemptExtraction.mockResolvedValue(
      makeOriginalAttemptExtraction("attempt-123"),
    );

    renderDetailsPage();

    await screen.findByRole("heading", { name: "invoice.pdf" });

    fireEvent.click(screen.getByRole("button", { name: "Process document" }));

    // The button should be disabled while the request is pending.

    // Wait for React to render the pending mutation state.
    const processingButton = await screen.findByRole("button", {
      name: "Processing...",
    });

    expect(processingButton).toBeDisabled();

    expect(
      screen.getByText("Document processing is underway."),
    ).toBeInTheDocument();

    // Resolve the request so the test does not leave a pending mutation.
    resolveProcessing(processingFixture);

    expect(await findAttemptNumber(1)).toBeInTheDocument();
  });

  it("allows reviewing an older successful attempt when the newest attempt failed", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);

    mockedProcessDocument
      .mockRejectedValueOnce(new Error("Processing service unavailable"))
      .mockResolvedValueOnce({
        ...processingFixture,
        attempt_id: "attempt-124",
        attempt_number: 2,
      });
    mockedGetProcessingHistory
      .mockResolvedValueOnce({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 0,
        attempts: [],
      })
      .mockResolvedValueOnce({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 0,
        attempts: [],
      })
      .mockResolvedValue({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 1,
        attempts: [
          {
            attempt_id: "attempt-124",
            document_id: "document-123",
            attempt_number: 2,
            status: "completed",
            error_code: null,
            error_message: null,
            started_at: "2026-11-27T10:05:00Z",
            completed_at: "2026-11-27T10:05:04Z",
          },
        ],
      });

    mockedGetOriginalAttemptExtraction.mockResolvedValue(
      makeOriginalAttemptExtraction("attempt-124"),
    );

    renderDetailsPage();

    await screen.findByRole("heading", { name: "invoice.pdf" });

    // First attempt fails.
    fireEvent.click(screen.getByRole("button", { name: "Process document" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Processing service unavailable",
    );

    // The user can start another attempt after the failure.
    fireEvent.click(screen.getByRole("button", { name: "Process document" }));

    expect(await findAttemptNumber(2)).toBeInTheDocument();

    expect(mockedProcessDocument).toHaveBeenCalledTimes(2);
  });

  it("refreshes processing history after a failed attempt", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);
    mockedProcessDocument.mockRejectedValue(new Error("Extraction failed"));

    // The first history request is empty. After the failed attempt, the
    // invalidated query returns the newly recorded failed attempt.
    mockedGetProcessingHistory
      .mockResolvedValueOnce({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 0,
        attempts: [],
      })
      .mockResolvedValueOnce({
        document_id: "document-123",
        original_filename: "invoice.pdf",
        total_attempts: 1,
        attempts: [
          {
            attempt_id: "attempt-failed-001",
            document_id: "document-123",
            attempt_number: 1,
            status: "failed",
            error_code: "EXTRACTION_FAILED",
            error_message: "Extraction failed",
            started_at: "2026-11-28T10:00:00Z",
            completed_at: "2026-11-28T10:00:03Z",
          },
        ],
      });

    renderDetailsPage();

    await screen.findByRole("heading", { name: "invoice.pdf" });

    expect(
      await screen.findByText("No processing attempts have been recorded."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Process document" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Extraction failed",
    );

    // onSettled should invalidate and refetch processing history.
    await waitFor(() => {
      expect(mockedGetProcessingHistory).toHaveBeenCalledTimes(2);
    });

    expect(await findAttemptNumber(1)).toBeInTheDocument();
    expect(screen.getAllByText("failed")).toHaveLength(2);
    expect(screen.getByText("attempt-failed-001")).toBeInTheDocument();
    expect(screen.getByText("Total attempts: 1")).toBeInTheDocument();
  });

  it("allows reviewing an older successful attempt when the newest attempt failed", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);
    mockedGetProcessingHistory.mockResolvedValue({
      document_id: "document-123",
      original_filename: "invoice.pdf",
      total_attempts: 2,
      attempts: [
        {
          attempt_id: "attempt-failed-002",
          document_id: "document-123",
          attempt_number: 2,
          status: "failed",
          error_code: "EXTRACTION_FAILED",
          error_message: "Could not process",
          started_at: "2026-11-27T10:05:00Z",
          completed_at: "2026-11-27T10:05:03Z",
        },
        {
          attempt_id: "attempt-001",
          document_id: "document-123",
          attempt_number: 1,
          status: "completed",
          error_code: null,
          error_message: null,
          started_at: "2026-11-27T10:00:00Z",
          completed_at: "2026-11-27T10:00:04Z",
        },
      ],
    });

    mockedGetOriginalAttemptExtraction.mockResolvedValue(
      makeOriginalAttemptExtraction(
        "attempt-001",
        reviewAttemptExtractionFixture,
      ),
    );

    renderDetailsPage();

    // The newest attempt failed, so it is selected by default.
    expect(
      await screen.findByRole("button", { name: /Attempt #2/ }),
    ).toHaveAttribute("aria-pressed", "true");

    expect(
      screen.queryByRole("heading", { name: "Invoice field review" }),
    ).not.toBeInTheDocument();

    // The reviewer explicitly selects the older successful attempt.
    fireEvent.click(screen.getByRole("button", { name: /Attempt #1/ }));

    expect(
      await screen.findByRole("heading", { name: "Invoice field review" }),
    ).toBeInTheDocument();

    expect(mockedGetReviewAwareExtraction).toHaveBeenCalledWith(
      "document-123",
      "attempt-001",
      expect.any(AbortSignal),
    );
    expect(
      await screen.findByText("“Invoice No. INV-OLD”"),
    ).toBeInTheDocument();
    expect(screen.getByText("Page 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Approve Vendor" }));
    await waitFor(() => {
      expect(mockedSubmitInvoiceFieldReview).toHaveBeenNthCalledWith(
        1,
        "document-123",
        "attempt-001",
        { field_name: "vendor_name", decision: "approved" },
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Correct Invoice number" }),
    );
    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Corrected value for Invoice number",
      }),
      { target: { value: "INV-2026-001" } },
    );
    const invoiceNumberField = reviewAwareFixture.fields
      .invoice_number as Record<string, unknown>;
    mockedGetReviewAwareExtraction.mockResolvedValue({
      ...reviewAwareFixture,
      fields: {
        ...reviewAwareFixture.fields,
        invoice_number: {
          ...invoiceNumberField,
          effective_value: "INV-2026-001",
          review_status: "corrected",
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
    await waitFor(() => {
      expect(mockedSubmitInvoiceFieldReview).toHaveBeenNthCalledWith(
        2,
        "document-123",
        "attempt-001",
        {
          field_name: "invoice_number",
          decision: "corrected",
          corrected_value: "INV-2026-001",
        },
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Reject Invoice date" }),
    );
    await waitFor(() => {
      expect(mockedSubmitInvoiceFieldReview).toHaveBeenNthCalledWith(
        3,
        "document-123",
        "attempt-001",
        { field_name: "invoice_date", decision: "rejected" },
      );
    });

    const invoiceNumberCard = screen
      .getByRole("heading", { name: "Invoice number" })
      .closest("article");
    expect(invoiceNumberCard).not.toBeNull();
    await waitFor(() => {
      expect(invoiceNumberCard).toHaveTextContent("INV-OLD");
      expect(invoiceNumberCard).toHaveTextContent("INV-2026-001");
    });
    expect(
      within(invoiceNumberCard as HTMLElement).getByText("Effective value")
        .parentElement,
    ).toHaveTextContent("INV-2026-001");
  });

  it("keeps a failed correction editable, retries it, and reloads the saved decision", async () => {
    mockedGetDocument.mockResolvedValue(documentFixture);

    mockedGetProcessingHistory.mockResolvedValue({
      document_id: "document-123",
      original_filename: "invoice.pdf",
      total_attempts: 1,
      attempts: [
        {
          attempt_id: "attempt-001",
          document_id: "document-123",
          attempt_number: 1,
          status: "completed",
          error_code: null,
          error_message: null,
          started_at: "2026-11-27T10:00:00Z",
          completed_at: "2026-11-27T10:00:04Z",
        },
      ],
    });

    mockedGetOriginalAttemptExtraction.mockResolvedValue(
      makeOriginalAttemptExtraction(
        "attempt-001",
        reviewAttemptExtractionFixture,
      ),
    );

    const correctedEvent = {
      review_id: "review-correction-001",
      attempt_id: "attempt-001",
      review_sequence: 1,
      field_name: "invoice_number" as const,
      decision: "corrected" as const,
      corrected_value: "INV-2026-001",
      reviewer_id: null,
      reviewed_at: "2026-11-28T10:05:00Z",
    };

    const originalInvoiceNumber = reviewAwareFixture.fields
      .invoice_number as Record<string, unknown>;

    const correctedReviewAwareFixture = {
      ...reviewAwareFixture,
      fields: {
        ...reviewAwareFixture.fields,
        invoice_number: {
          ...originalInvoiceNumber,
          effective_value: "INV-2026-001",
          review_status: "corrected" as const,
          latest_review: correctedEvent,
        },
      },
    };

    const correctedHistoryFixture = {
      ...reviewHistoryFixture,
      total_reviews: 1,
      reviews: [correctedEvent],
    };

    // The first fetch returns the unreviewed extraction.
    // Every subsequent fetch returns the saved correction.
    mockedGetReviewAwareExtraction
      .mockResolvedValueOnce(reviewAwareFixture)
      .mockResolvedValue(correctedReviewAwareFixture);

    mockedGetInvoiceFieldReviewHistory
      .mockResolvedValueOnce(reviewHistoryFixture)
      .mockResolvedValue(correctedHistoryFixture);

    // Keep the first submission pending so we can inspect the UI
    // before deliberately rejecting it.
    let rejectFirstSubmission: (reason: Error) => void = () => {};

    const firstSubmission = new Promise<
      Awaited<ReturnType<typeof submitInvoiceFieldReview>>
    >((_, reject) => {
      rejectFirstSubmission = reject;
    });

    mockedSubmitInvoiceFieldReview
      .mockReturnValueOnce(firstSubmission)
      .mockResolvedValueOnce(correctedEvent);

    const { unmount } = renderDetailsPage();

    // Wait until the selected successful attempt is ready for review.
    // Wait for the review data to load and the field controls to become available.
    const correctInvoiceNumberButton = await screen.findByRole("button", {
      name: "Correct Invoice number",
    });

    fireEvent.click(correctInvoiceNumberButton);

    const inputName = "Corrected value for Invoice number";

    fireEvent.change(screen.getByRole("textbox", { name: inputName }), {
      target: { value: "INV-2026-001" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

    // The pending mutation must disable review submission controls.
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Save correction" }),
      ).toBeDisabled();
    });

    expect(
      screen.getByRole("button", { name: "Approve Vendor" }),
    ).toBeDisabled();

    expect(mockedSubmitInvoiceFieldReview).toHaveBeenCalledTimes(1);

    // Simulate a server error.
    rejectFirstSubmission(new Error("Review service unavailable"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to save review: Review service unavailable",
    );

    // A failed submission must not discard the reviewer's draft.
    expect(screen.getByRole("textbox", { name: inputName })).toHaveValue(
      "INV-2026-001",
    );

    expect(
      screen.getByRole("button", { name: "Save correction" }),
    ).toBeEnabled();

    // Retry the same correction.
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));

    await waitFor(() => {
      expect(mockedSubmitInvoiceFieldReview).toHaveBeenCalledTimes(2);
    });

    expect(mockedSubmitInvoiceFieldReview).toHaveBeenNthCalledWith(
      1,
      "document-123",
      "attempt-001",
      {
        field_name: "invoice_number",
        decision: "corrected",
        corrected_value: "INV-2026-001",
      },
    );

    expect(mockedSubmitInvoiceFieldReview).toHaveBeenNthCalledWith(
      2,
      "document-123",
      "attempt-001",
      {
        field_name: "invoice_number",
        decision: "corrected",
        corrected_value: "INV-2026-001",
      },
    );

    // Successful submission invalidates both review queries.
    await waitFor(() => {
      expect(mockedGetReviewAwareExtraction).toHaveBeenCalledTimes(2);
      expect(mockedGetInvoiceFieldReviewHistory).toHaveBeenCalledTimes(2);
    });

    const invoiceNumberHeading = screen.getByRole("heading", {
      name: "Invoice number",
    });

    const invoiceNumberCard = invoiceNumberHeading.closest("article");

    expect(invoiceNumberCard).not.toBeNull();

    const card = invoiceNumberCard as HTMLElement;

    await waitFor(() => {
      expect(within(card).getByText("corrected")).toBeInTheDocument();

      expect(
        within(card).getByText("Effective value").parentElement,
      ).toHaveTextContent("INV-2026-001");
    });

    // The machine-generated extraction must remain unchanged.
    expect(
      within(card).getByText("Original extracted value").parentElement,
    ).toHaveTextContent("INV-OLD");

    // Match the complete history entry because the decision is wrapped
    // in <strong> while the field name and corrected value are sibling text.
    const savedReviewEntry = await screen.findByText((_, element) => {
      return (
        element?.tagName === "LI" &&
        element.textContent
          ?.replace(/\\s+/g, " ")
          .includes("corrected · invoice_number → INV-2026-001") === true
      );
    });

    expect(savedReviewEntry).toBeInTheDocument();

    expect(screen.queryByText(/Unable to save review/)).not.toBeInTheDocument();

    // Simulate leaving the page and opening it again.
    // A fresh QueryClient ensures the displayed result is retrieved
    // from the API mocks rather than an old in-memory query cache.
    unmount();

    renderDetailsPage();

    await screen.findByRole("heading", {
      name: "Invoice field review",
    });

    // Verify the saved review history is still present after remounting
    // the page with a fresh QueryClient.
    expect(
      await screen.findByText((_, element) => {
        return (
          element?.tagName === "LI" &&
          element.textContent
            ?.replace(/\\s+/g, " ")
            .includes("corrected · invoice_number → INV-2026-001") === true
        );
      }),
    ).toBeInTheDocument();

    const reloadedCard = screen
      .getByRole("heading", { name: "Invoice number" })
      .closest("article");

    expect(reloadedCard).not.toBeNull();

    const reloadedInvoiceCard = reloadedCard as HTMLElement;

    expect(
      within(reloadedInvoiceCard).getByText("Original extracted value")
        .parentElement,
    ).toHaveTextContent("INV-OLD");

    expect(
      within(reloadedInvoiceCard).getByText("Effective value").parentElement,
    ).toHaveTextContent("INV-2026-001");

    expect(
      within(reloadedInvoiceCard).getByText("corrected"),
    ).toBeInTheDocument();
  });
});
