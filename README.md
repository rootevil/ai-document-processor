# Document AI — PDF invoice MVP

A local demo app for uploading text-based PDF invoices, extracting invoice fields, and reviewing proposed values. The app stores PDFs and results on the machine where it runs. It has no sign-in or access control, so use only non-confidential demo invoices on a trusted local machine.

## What the MVP does

- Accepts PDF files up to 10 MB and rejects other formats.
- Extracts text with page references and proposes invoice number, invoice date, due date, vendor, customer, subtotal, tax, total, and currency.
- Defaults to rule-based extraction, which runs locally without an AI service. Optional AI extraction uses a configured local Ollama server.
- Lets a reviewer approve, correct, or reject proposed fields and records the review time. Reviewer identity is not authenticated or required.
- Does not include OCR. Scanned PDFs may have no extractable text; use a text-based PDF for the demo.

## Run locally

Requirements: Python 3.12+, Node.js/npm.

### Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload
```

The API is at `http://localhost:8000`; interactive API docs are at `http://localhost:8000/docs`.

### Frontend

In a second terminal from the project root:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

## Demo flow

1. Generate the included synthetic sample invoice from the project root:

   ```bash
   .venv/bin/python -c 'from tests.create_sample_pdf import create_sample_pdf; create_sample_pdf("/tmp/sample_invoice.pdf")'
   ```

   Expected values are recorded in [`docs/sample_invoice_expected.json`](docs/sample_invoice_expected.json). This is a smoke-test fixture, not a real-world accuracy evaluation.
2. Open the frontend and upload `/tmp/sample_invoice.pdf` (maximum 10 MB).
3. Open the uploaded document and choose **Process**.
4. Review the nine proposed fields alongside the PDF and their source page/evidence when available.
5. Approve, correct, or reject fields. Open processing/review history to show the saved attempt and decisions.

For the first demo, use `AI_EXTRACTION_ENABLED=false` (the default). For optional AI extraction, install/run Ollama, pull the configured model, then set `AI_EXTRACTION_ENABLED=true` in `.env` and restart the backend. The default model is `qwen3.5:9b`; change `OLLAMA_MODEL` if you use another one. AI extraction can fail independently; a failed attempt is shown as failed and is not silently treated as reviewed data.

## Data and reset

Uploads are stored in `data/uploads/`; SQLite data is stored at `data/database/document_ai.db`. These are local demo defaults, not a production data policy. To reset demo state, stop the backend and remove those generated files/directories yourself.

## Checks

```bash
# Backend, from project root with .venv active
pytest

# Frontend, from frontend/
npm test
npm run build
```

## Current limitations

The MVP is local-only. It has no authentication, authorization, OCR, Azure deployment, Docker packaging, or automated model-accuracy report. Extraction results should be checked by a human; no accuracy claim is made without a labeled evaluation set.

## Upcoming features

These are planned follow-up capabilities and are not included in the current MVP:

1. **OCR extraction** for scanned PDF invoices.
2. **Model training and evaluation** using the FATURA and DOCILE datasets.
3. **Cloud deployment** for a hosted version of the app.
4. **Modernized UI** with a more polished invoice review experience.

