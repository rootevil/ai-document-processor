// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import type { ReactNode } from "react";

import { downloadDocument } from "../../../src/lib/api/documentsApi";
import { DocumentPdfViewer } from "../../../src/features/documents/components/DocumentPdfViewer";

vi.mock("../../../src/lib/api/documentsApi", () => ({
  downloadDocument: vi.fn(),
}));

vi.mock("react-pdf", async () => {
  const React = await import("react");

  return {
    pdfjs: {
      GlobalWorkerOptions: {
        workerSrc: "",
      },
    },

    Document: ({
      file,
      onLoadSuccess,
      children,
    }: {
      file: string;
      onLoadSuccess?: (result: { numPages: number }) => void;
      children: ReactNode;
    }) => {
      const loadedFile = React.useRef<string | null>(null);

      React.useEffect(() => {
        // The parent callback can change identity on rerenders. Only simulate
        // one PDF load per file so the mock does not trigger repeated updates.
        if (loadedFile.current !== file) {
          loadedFile.current = file;
          onLoadSuccess?.({ numPages: 2 });
        }
      }, [file, onLoadSuccess]);

      return React.createElement(
        "div",
        { "data-testid": "pdf-document" },
        children,
      );
    },

    Page: ({ pageNumber }: { pageNumber: number }) =>
      React.createElement(
        "div",
        { "data-testid": `pdf-page-${pageNumber}` },
        `Page ${pageNumber}`,
      ),
  };
});

const mockedDownloadDocument = vi.mocked(downloadDocument);

const pdfBlob = () =>
  new Blob(["original PDF contents"], { type: "application/pdf" });

beforeEach(() => {
  mockedDownloadDocument.mockReset();
  mockedDownloadDocument.mockResolvedValue(pdfBlob());

  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:document-preview"),
  });

  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DocumentPdfViewer", () => {
  it("downloads and displays the original PDF", async () => {
    render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="application/pdf"
      />,
    );

    expect(await screen.findByTestId("pdf-page-1")).toBeInTheDocument();

    expect(mockedDownloadDocument).toHaveBeenCalledWith(
      "document-123",
      expect.any(AbortSignal),
    );

    // PDF rendering and page-count discovery are asynchronous.
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
  });

  it("navigates between PDF pages", async () => {
    render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="application/pdf"
      />,
    );

    await screen.findByTestId("pdf-page-1");

    const nextButton = screen.getByRole("button", {
      name: "Next page",
    });

    await waitFor(() => {
      expect(nextButton).toBeEnabled();
    });

    fireEvent.click(nextButton);

    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByTestId("pdf-page-2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));

    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });

  it("uses a page selected by its parent workspace", async () => {
    const onPageChange = vi.fn();

    render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="application/pdf"
        pageNumber={2}
        onPageChange={onPageChange}
      />,
    );

    expect(await screen.findByTestId("pdf-page-2")).toBeInTheDocument();
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Previous page" }),
    );

    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it("disables navigation at page boundaries", async () => {
    render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="application/pdf"
      />,
    );

    await screen.findByTestId("pdf-page-1");

    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));

    expect(
      screen.getByRole("button", { name: "Next page" }),
    ).toBeDisabled();
  });

  it("shows a download error and allows retrying", async () => {
    mockedDownloadDocument
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce(pdfBlob());

    render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="application/pdf"
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Network unavailable",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry preview" }));

    expect(await screen.findByTestId("pdf-page-1")).toBeInTheDocument();
    expect(mockedDownloadDocument).toHaveBeenCalledTimes(2);
  });

  it("does not download non-PDF documents", () => {
    render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="image/png"
      />,
    );

    expect(
      screen.getByText("Preview is currently available for PDF documents only."),
    ).toBeInTheDocument();

    expect(mockedDownloadDocument).not.toHaveBeenCalled();
  });

  it("revokes the generated object URL when unmounted", async () => {
    const { unmount } = render(
      <DocumentPdfViewer
        documentId="document-123"
        contentType="application/pdf"
      />,
    );

    await screen.findByTestId("pdf-page-1");

    unmount();

    await waitFor(() => {
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(
        "blob:document-preview",
      );
    });
  });
});
