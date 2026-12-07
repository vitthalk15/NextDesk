import { createInflateRaw } from "node:zlib"
import { Parser } from "htmlparser2"
import mammoth from "mammoth"
import {
  extractLinks,
  extractTextItems,
  getDocumentProxy,
  type StructuredTextItem,
} from "unpdf"

export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB
const MAX_DOCX_ENTRIES = 500
const MAX_DOCX_EXPANDED_BYTES = 20 * 1024 * 1024 // 20 MB total inflated budget
const MAX_DOCX_SINGLE_ENTRY_BYTES = 10 * 1024 * 1024 // 10 MB per entry
const MAX_DOCX_COMPRESSION_RATIO = 100
const MIN_BODY_TEXT_CHARS = 20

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
        error: "The file content does not appear to be a valid PDF document.",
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
      error: "The file content does not appear to be a valid DOCX document.",
    }
  }

  return {
    ok: true,
    data: { mimeType: DOCX_MIME, extension: "docx", buffer },
  }
}

function inflateSliceWithBudget(
  compressedSlice: Buffer,
  remainingTotalBudget: number
): Promise<number> {
  return new Promise((resolve, reject) => {
    const inflater = createInflateRaw()
    let inflatedBytes = 0
    let settled = false

    const fail = (err: Error) => {
      if (settled) return
      settled = true
      inflater.destroy()
      reject(err)
    }

    inflater.on("data", (chunk: Buffer) => {
      inflatedBytes += chunk.length
      if (
        inflatedBytes > MAX_DOCX_SINGLE_ENTRY_BYTES ||
        inflatedBytes > remainingTotalBudget
      ) {
        fail(
          new Error(
            "DOCX archive exceeded safe decompression limits and was rejected."
          )
        )
      }
    })

    inflater.on("error", (err) => {
      fail(
        err instanceof Error
          ? new Error(`Invalid DOCX ZIP stream: ${err.message}`)
          : new Error("Invalid DOCX ZIP stream.")
      )
    })

    inflater.on("end", () => {
      if (settled) return
      settled = true
      resolve(inflatedBytes)
    })

    inflater.end(compressedSlice)
  })
}

/**
 * Inspects the ZIP central directory and streams every deflated entry through a
 * strict byte budget before Mammoth materializes the archive in memory.
 */
async function assertSafeDocxZipArchive(buffer: Buffer): Promise<void> {
  const minEocdSearch = Math.max(0, buffer.length - 65557)
  let eocdOffset = -1
  for (let i = buffer.length - 22; i >= minEocdSearch; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }

  if (eocdOffset === -1) {
    throw new Error("Invalid DOCX archive: missing ZIP directory.")
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10)
  const cdSize = buffer.readUInt32LE(eocdOffset + 12)
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16)

  if (totalEntries === 0 || totalEntries > MAX_DOCX_ENTRIES) {
    throw new Error(
      "DOCX archive entry count is outside safe limits and was rejected."
    )
  }

  if (cdOffset + cdSize > eocdOffset) {
    throw new Error("Invalid DOCX archive directory bounds.")
  }

  let cursor = cdOffset
  let cumulativeDeclaredBytes = 0
  let cumulativeInflatedBytes = 0

  for (let entryIdx = 0; entryIdx < totalEntries; entryIdx++) {
    if (cursor + 46 > cdOffset + cdSize) {
      throw new Error("Malformed DOCX central directory entry.")
    }
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("Invalid DOCX central directory signature.")
    }

    const flags = buffer.readUInt16LE(cursor + 8)
    const compressionMethod = buffer.readUInt16LE(cursor + 10)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const uncompressedSize = buffer.readUInt32LE(cursor + 24)
    const fileNameLen = buffer.readUInt16LE(cursor + 28)
    const extraLen = buffer.readUInt16LE(cursor + 30)
    const commentLen = buffer.readUInt16LE(cursor + 32)
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42)

    cursor += 46 + fileNameLen + extraLen + commentLen

    if ((flags & 0x0001) !== 0) {
      throw new Error("Encrypted DOCX files are not supported.")
    }

    if (
      uncompressedSize > MAX_DOCX_SINGLE_ENTRY_BYTES ||
      cumulativeDeclaredBytes + uncompressedSize > MAX_DOCX_EXPANDED_BYTES
    ) {
      throw new Error(
        "DOCX expanded content exceeds the 20 MB safety limit and was rejected."
      )
    }
    cumulativeDeclaredBytes += uncompressedSize

    if (localHeaderOffset + 30 > cdOffset) {
      throw new Error("Malformed DOCX local file header.")
    }
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error("Invalid DOCX local file signature.")
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize

    if (dataEnd > cdOffset) {
      throw new Error("DOCX compressed entry exceeds archive bounds.")
    }

    const remainingBudget = MAX_DOCX_EXPANDED_BYTES - cumulativeInflatedBytes

    if (compressionMethod === 0) {
      if (compressedSize > remainingBudget) {
        throw new Error("DOCX stored entry exceeds safe size budget.")
      }
      cumulativeInflatedBytes += compressedSize
    } else if (compressionMethod === 8) {
      const payload = buffer.subarray(dataStart, dataEnd)
      const actualInflated = await inflateSliceWithBudget(
        payload,
        remainingBudget
      )
      if (
        compressedSize > 0 &&
        actualInflated / compressedSize > MAX_DOCX_COMPRESSION_RATIO &&
        actualInflated > 1024 * 1024
      ) {
        throw new Error(
          "DOCX archive has an unsafe compression ratio and was rejected."
        )
      }
      cumulativeInflatedBytes += actualInflated
    } else {
      throw new Error("Unsupported compression method inside DOCX archive.")
    }
  }
}

export function extractHrefLinksFromHtml(html: string): string[] {
  const links: string[] = []
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (name === "a" && typeof attributes.href === "string") {
          const href = attributes.href.trim()
          if (href) {
            links.push(href)
          }
        }
      },
    },
    { decodeEntities: true }
  )
  parser.write(html)
  parser.end()
  return links
}

export function reconstructPdfLines(pages: StructuredTextItem[][]): string {
  const allLines: string[] = []

  for (const pageItems of pages) {
    const items = pageItems.filter((item) => item.str.trim().length > 0)
    if (items.length === 0) continue

    const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)

    const rows: StructuredTextItem[][] = []
    let currentRowYTotal = 0

    for (const item of sorted) {
      const currentRow = rows[rows.length - 1]
      if (!currentRow) {
        rows.push([item])
        currentRowYTotal = item.y
        continue
      }
      const avgY = currentRowYTotal / currentRow.length
      if (Math.abs(item.y - avgY) <= 3.5) {
        currentRow.push(item)
        currentRowYTotal += item.y
      } else {
        rows.push([item])
        currentRowYTotal = item.y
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

export function validateAndAppendLinks(rawBody: string, links: string[]): string {
  const cleanBody = rawBody.replace(/\u0000/g, "").trim()
  if (cleanBody.replace(/\s+/g, "").length < MIN_BODY_TEXT_CHARS) {
    throw new Error(
      "Could not extract enough readable text from this document. Please upload a text-based PDF or DOCX file (scanned image PDFs are not supported)."
    )
  }

  const safeHttpLinks = Array.from(
    new Set(
      links
        .map((link) => link.trim())
        .filter((link) => {
          if (!link) return false
          if (!/^https?:\/\//i.test(link)) return false
          return true
        })
    )
  )

  if (safeHttpLinks.length === 0) {
    return cleanBody
  }

  return `${cleanBody}\n\n[Embedded Hyperlinks]\n${safeHttpLinks.join("\n")}`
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
      const bodyText = reconstructPdfLines(items)
      return validateAndAppendLinks(bodyText, links.flat())
    } finally {
      await pdf.loadingTask.destroy()
    }
  }

  if (mimeType === DOCX_MIME) {
    await assertSafeDocxZipArchive(buffer)
    const [textResult, htmlResult] = await Promise.all([
      mammoth.extractRawText({ buffer }),
      mammoth.convertToHtml({ buffer }),
    ])
    const extractedLinks = extractHrefLinksFromHtml(htmlResult.value)
    return validateAndAppendLinks(textResult.value, extractedLinks)
  }

  throw new Error("Unsupported resume MIME type.")
}
