import mammoth from "mammoth"
import {
  extractLinks,
  extractTextItems,
  getDocumentProxy,
  type StructuredTextItem,
} from "unpdf"

export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB

export const PDF_MIME = "application/pdf"
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

export type SupportedResumeMime = typeof PDF_MIME | typeof DOCX_MIME

export interface ValidatedResumeFile {
  mimeType: SupportedResumeMime
  extension: "pdf" | "docx"
  buffer: Buffer
}

function isPdfSignature(buffer: Buffer): boolean {
  if (buffer.length < 5) return false
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-"
}

function isZipSignature(buffer: Buffer): boolean {
  if (buffer.length < 4) return false
  const b0 = buffer[0]
  const b1 = buffer[1]
  const b2 = buffer[2]
  const b3 = buffer[3]
  return (
    b0 === 0x50 &&
    b1 === 0x4b &&
    ((b2 === 0x03 && b3 === 0x04) ||
      (b2 === 0x05 && b3 === 0x06) ||
      (b2 === 0x07 && b3 === 0x08))
  )
}

export async function validateUploadedResumeFile(
  file: File
): Promise<
  { ok: true; data: ValidatedResumeFile } | { ok: false; error: string }
> {
  if (!(file instanceof File)) {
    return { ok: false, error: "Please attach a resume file." }
  }

  const lowerName = file.name.toLowerCase().trim()
  const ext = lowerName.split(".").pop()

  if (ext !== "pdf" && ext !== "docx") {
    return {
      ok: false,
      error: "Only PDF (.pdf) and Word (.docx) resumes are supported.",
    }
  }

  if (file.size <= 0) {
    return { ok: false, error: "The uploaded file is empty." }
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    return {
      ok: false,
      error: "Resume file exceeds the 5 MB limit. Please upload a smaller file.",
    }
  }

  const buffer = Buffer.from(await file.arrayBuffer())

  if (ext === "pdf") {
    if (!isPdfSignature(buffer)) {
      return {
        ok: false,
        error:
          "The file content does not appear to be a valid PDF document.",
      }
    }
    return {
      ok: true,
      data: { mimeType: PDF_MIME, extension: "pdf", buffer },
    }
  }

  if (!isZipSignature(buffer)) {
    return {
      ok: false,
      error:
        "The file content does not appear to be a valid DOCX document.",
    }
  }

  return {
    ok: true,
    data: { mimeType: DOCX_MIME, extension: "docx", buffer },
  }
}

function reconstructPdfLines(pages: StructuredTextItem[][]): string {
  const allLines: string[] = []

  for (const pageItems of pages) {
    const items = pageItems.filter((item) => item.str.trim().length > 0)
    if (items.length === 0) continue

    const sorted = [...items].sort((a, b) => {
      const yDiff = b.y - a.y
      if (Math.abs(yDiff) > 3.5) return yDiff
      return a.x - b.x
    })

    const rows: StructuredTextItem[][] = []
    for (const item of sorted) {
      const currentRow = rows[rows.length - 1]
      if (!currentRow) {
        rows.push([item])
        continue
      }
      const avgY =
        currentRow.reduce((sum, entry) => sum + entry.y, 0) / currentRow.length
      if (Math.abs(item.y - avgY) <= 3.5) {
        currentRow.push(item)
      } else {
        rows.push([item])
      }
    }

    for (const row of rows) {
      row.sort((a, b) => a.x - b.x)
      let line = ""
      let prevEndX = -1

      for (const item of row) {
        const piece = item.str
        if (prevEndX >= 0) {
          const gap = item.x - prevEndX
          const spaceThreshold = Math.max(1.5, (item.fontSize || 10) * 0.18)
          if (
            gap > spaceThreshold &&
            !line.endsWith(" ") &&
            !piece.startsWith(" ")
          ) {
            line += " "
          }
        }
        line += piece
        prevEndX = item.x + Math.max(item.width, 0)
      }

      const cleaned = line.replace(/\s+/g, " ").trim()
      if (cleaned) {
        allLines.push(cleaned)
      }
    }
  }

  return allLines.join("\n")
}

function formatExtractedTextWithLinks(
  rawText: string,
  links: string[]
): string {
  const cleanText = rawText.replace(/\u0000/g, "").trim()
  const uniqueLinks = Array.from(
    new Set(
      links
        .map((l) => l.trim())
        .filter((l) => l && !/^(mailto:|tel:)/i.test(l))
    )
  )

  if (uniqueLinks.length === 0) {
    return cleanText
  }

  return `${cleanText}\n\n[Embedded Hyperlinks]\n${uniqueLinks.join("\n")}`
}

export async function extractTextFromResume(
  buffer: Buffer,
  mimeType: SupportedResumeMime
): Promise<string> {
  if (mimeType === PDF_MIME) {
    const pdf = await getDocumentProxy(new Uint8Array(buffer))
    try {
      const [{ items }, { links }] = await Promise.all([
        extractTextItems(pdf),
        extractLinks(pdf),
      ])
      const text = reconstructPdfLines(items)
      const combined = formatExtractedTextWithLinks(text, links.flat())
      if (combined.replace(/\s+/g, "").length < 20) {
        throw new Error(
          "Could not extract readable text from this PDF. Please upload a text-based PDF or DOCX file (scanned image PDFs are not supported)."
        )
      }
      return combined
    } finally {
      await pdf.cleanup?.()
    }
  }

  if (mimeType === DOCX_MIME) {
    const [textResult, htmlResult] = await Promise.all([
      mammoth.extractRawText({ buffer }),
      mammoth.convertToHtml({ buffer }),
    ])
    const hrefMatches = Array.from(
      htmlResult.value.matchAll(/href=["']([^"']+)["']/gi)
    ).map((match) => match[1])
    const combined = formatExtractedTextWithLinks(textResult.value, hrefMatches)
    if (combined.replace(/\s+/g, "").length < 20) {
      throw new Error(
        "Could not extract readable text from this DOCX file. Please check that the document contains text."
      )
    }
    return combined
  }

  throw new Error("Unsupported resume MIME type.")
}
