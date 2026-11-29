import { useEffect, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";

import { downloadDocument } from "../../../lib/api/documentsApi";

import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// Use the worker bundled with the installed PDF.js version.
// This keeps the worker version aligned with react-pdf.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

interface DocumentPdfViewerProps {
  documentId: string;
  contentType: string;

  // When supplied, page selection is controlled by the parent workspace.
  // This allows evidence references to navigate the same PDF viewer.
  pageNumber?: number;
  onPageChange?: (pageNumber: number) => void;
  onPageCountChange?: (pageCount: number | null) => void;
}

// Remount the viewer when the document changes. Its local page,
// page-count, download, and rendering state then starts cleanly.
export function DocumentPdfViewer(props: DocumentPdfViewerProps) {
  return <DocumentPdfViewerInstance key={props.documentId} {...props} />;
}

function DocumentPdfViewerInstance({
  documentId,
  contentType,
  pageNumber,
  onPageChange,
  onPageCountChange,
}: DocumentPdfViewerProps) {
  const isPdf =
    contentType.split(";")[0].trim().toLowerCase() === "application/pdf";

  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(isPdf);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Keep internal navigation for standalone uses of this component.
  // DocumentDetailsPage supplies pageNumber and onPageChange for shared
  // navigation with the review workspace.
  const [internalPageNumber, setInternalPageNumber] = useState(1);

  const currentPageNumber = pageNumber ?? internalPageNumber;

  const [numPages, setNumPages] = useState<number | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  function retryPreview() {
    setPdfUrl(null);
    setIsDownloading(true);
    setDownloadError(null);
    setRenderError(null);
    setNumPages(null);
    onPageCountChange?.(null);
    setRetryKey((value) => value + 1);
  }

  function navigateToPage(requestedPage: number) {
    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
      return;
    }

    const boundedPage =
      numPages === null
        ? requestedPage
        : Math.min(requestedPage, numPages);

    if (onPageChange) {
      onPageChange(boundedPage);
    } else {
      setInternalPageNumber(boundedPage);
    }
  }

  useEffect(() => {
    // Non-PDF documents are handled by the render branch below.
    // The component is keyed by document ID, so document changes start
    // with fresh local state without synchronously resetting state here.
    if (!documentId || !isPdf) {
      return;
    }

    const controller = new AbortController();
    let createdUrl: string | null = null;

    async function loadPdf() {
      try {
        const blob = await downloadDocument(
          documentId,
          controller.signal,
        );

        if (controller.signal.aborted) {
          return;
        }

        if (!(blob instanceof Blob) || blob.size === 0) {
          throw new Error("The downloaded document is empty or invalid.");
        }

        createdUrl = URL.createObjectURL(blob);
        setPdfUrl(createdUrl);
      } catch (error) {
        if (!controller.signal.aborted) {
          setDownloadError(
            error instanceof Error
              ? error.message
              : "Unable to download the original document.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsDownloading(false);
        }
      }
    }

    void loadPdf();

    return () => {
      controller.abort();

      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [documentId, isPdf, retryKey]);

  if (!documentId) {
    return null;
  }

  if (!isPdf) {
    return (
      <section
        aria-label="Original document preview"
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h3 className="font-semibold text-slate-900">
          Original document
        </h3>
        <p className="mt-2 text-sm text-slate-500">
          Preview is currently available for PDF documents only.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Original document preview"
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">
            Original document
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Preview of the originally uploaded PDF.
          </p>
        </div>

        {numPages !== null && (
          <span className="text-sm text-slate-500">
            {numPages} pages
          </span>
        )}
      </div>

      {isDownloading && (
        <p role="status" className="mt-5 text-sm text-slate-500">
          Downloading original PDF...
        </p>
      )}

      {downloadError && (
        <div
          role="alert"
          className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4"
        >
          <p className="text-sm text-red-700">
            Unable to download the original document: {downloadError}
          </p>

          <button
            type="button"
            onClick={retryPreview}
            className="mt-3 rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
          >
            Retry preview
          </button>
        </div>
      )}

      {renderError && (
        <div
          role="alert"
          className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4"
        >
          <p className="text-sm text-red-700">
            Unable to render this PDF: {renderError}
          </p>

          <button
            type="button"
            onClick={retryPreview}
            className="mt-3 rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
          >
            Reload PDF
          </button>
        </div>
      )}

      {pdfUrl && !downloadError && !renderError && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-center gap-4 rounded-t-lg border border-slate-200 bg-slate-50 p-3">
            <button
              type="button"
              disabled={currentPageNumber <= 1}
              onClick={() => navigateToPage(currentPageNumber - 1)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous page
            </button>

            {numPages !== null && (
              <span
                aria-live="polite"
                className="text-sm font-medium text-slate-700"
              >
                Page {currentPageNumber} of {numPages}
              </span>
            )}

            <button
              type="button"
              disabled={
                numPages === null || currentPageNumber >= numPages
              }
              onClick={() => navigateToPage(currentPageNumber + 1)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next page
            </button>
          </div>

          <div className="overflow-x-auto rounded-b-lg border border-t-0 border-slate-200 bg-slate-100 p-4">
            <Document
              file={pdfUrl}
              onLoadSuccess={({ numPages: totalPages }) => {
                setNumPages(totalPages);
                onPageCountChange?.(totalPages);

                // Evidence can be selected before PDF loading finishes.
                // Clamp an invalid target once the actual page count is known.
                if (currentPageNumber > totalPages) {
                  navigateToPage(totalPages);
                } else if (currentPageNumber < 1) {
                  navigateToPage(1);
                }

                setRenderError(null);
              }}
              onLoadError={(error) => {
                setRenderError(error.message);
              }}
              loading={
                <p role="status" className="p-6 text-center text-sm text-slate-500">
                  Rendering PDF pages...
                </p>
              }
              noData={
                <p className="p-6 text-center text-sm text-slate-500">
                  No PDF data is available.
                </p>
              }
            >
              <div className="mx-auto w-fit bg-white shadow-sm">
                <Page
                  pageNumber={currentPageNumber}
                  width={720}
                  renderTextLayer
                  renderAnnotationLayer
                />
              </div>
            </Document>
          </div>
        </div>
      )}
    </section>
  );
}
