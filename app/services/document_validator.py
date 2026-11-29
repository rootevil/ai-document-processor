
from pathlib import PurePosixPath

from fastapi import HTTPException, UploadFile


ALLOWED_EXTENSIONS = {
    ".pdf",
}

ALLOWED_CONTENT_TYPES = {
    ".pdf": {"application/pdf"},
}


async def validate_document(
    file: UploadFile,
    max_size: int,
) -> None:
    filename = file.filename

    if not filename or not filename.strip():
        raise HTTPException(
            status_code=400,
            detail="Filename is required.",
        )

    if (
        "/" in filename
        or "\\" in filename
        or PurePosixPath(filename).name != filename
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid filename.",
        )

    extension = PurePosixPath(filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail="Unsupported file format. Only PDF invoices are supported.",
        )

    if file.content_type not in ALLOWED_CONTENT_TYPES[extension]:
        raise HTTPException(
            status_code=415,
            detail="File content type does not match an allowed format.",
        )

    content = await file.read(max_size + 1)

    await file.seek(0)

    if not content:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty.",
        )

    if len(content) > max_size:
        raise HTTPException(
            status_code=413,
            detail="File exceeds the maximum allowed size.",
        )

    if extension == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=400,
                detail="Invalid PDF file signature.",
            )

