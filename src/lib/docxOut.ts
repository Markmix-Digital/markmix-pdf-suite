import type { Block } from './pdfStructure'

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export async function textToDocx(text: string): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun } = await import('docx')
  const doc = new Document({
    sections: [{ children: text.split('\n').map(line => new Paragraph({ children: [new TextRun({ text: line, size: 24, font: 'Calibri' })] })) }]
  })
  return new Blob([await Packer.toBlob(doc)], { type: DOCX_MIME })
}

export async function blocksToDocx(blocks: Block[]): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, PageBreak, LevelFormat, AlignmentType } = await import('docx')
  const children: any[] = []
  for (const b of blocks) {
    if (b.type === 'page') { children.push(new Paragraph({ children: [new PageBreak()] })); continue }
    if (b.type === 'li') {
      children.push(new Paragraph({ text: b.text, numbering: { reference: b.ordered ? 'num' : 'bullet', level: 0 } }))
      continue
    }
    const heading = b.type === 'h1' ? HeadingLevel.HEADING_1 : b.type === 'h2' ? HeadingLevel.HEADING_2 : b.type === 'h3' ? HeadingLevel.HEADING_3 : undefined
    children.push(new Paragraph({ heading, spacing: { after: 120 }, children: [new TextRun({ text: b.text })] }))
  }
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    numbering: {
      config: [
        { reference: 'bullet', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
        { reference: 'num', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }
      ]
    },
    sections: [{ children }]
  })
  return new Blob([await Packer.toBlob(doc)], { type: DOCX_MIME })
}

/** "Exact look" mode: every PDF page becomes a full-page picture in Word. */
export async function imagesToDocx(pages: { jpg: Uint8Array; wPt: number; hPt: number }[]): Promise<Blob> {
  const { Document, Packer, Paragraph, ImageRun } = await import('docx')
  const doc = new Document({
    sections: pages.map(p => ({
      properties: { page: { size: { width: Math.round(p.wPt * 20), height: Math.round(p.hPt * 20) }, margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } } },
      children: [new Paragraph({ children: [new ImageRun({ type: 'jpg', data: p.jpg, transformation: { width: Math.round(p.wPt * 1.333), height: Math.round(p.hPt * 1.333) - 2 } })] })]
    }))
  })
  return new Blob([await Packer.toBlob(doc)], { type: DOCX_MIME })
}
