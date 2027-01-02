import { parseString, Builder } from 'xml2js'
import { TEIDocument, TEIPage, TEIZone, TEILine } from '@/types/tei'

// Line text and <lb> attributes are cut out of the raw XML string (see
// parseTextContent), so entity references are still encoded there. Decode them
// on read and escape again on write, so that "<surface>" in a line round-trips
// as "&lt;surface&gt;" instead of being shown as "&lt;" or written as a tag.
export function decodeXmlEntities(s: string): string {
  return s.replace(/&(?:#x([0-9a-fA-F]+)|#([0-9]+)|(lt|gt|amp|quot|apos));/g, (m, hex, dec, named) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16))
    if (dec) return String.fromCodePoint(parseInt(dec, 10))
    return ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[named] ?? m
  })
}
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escAttr = (s: string | number) => escText(String(s)).replace(/"/g, '&quot;')

export async function parseTEIXML(xmlContent: string): Promise<TEIDocument> {
  return new Promise((resolve, reject) => {
    // Extract processing instructions before parsing
    const processingInstructions: string[] = []
    const xmlModelRegex = /<\?xml-model[^?]*\?>/g
    const matches = xmlContent.match(xmlModelRegex)
    if (matches) {
      processingInstructions.push(...matches)
    }
    
    parseString(xmlContent, { explicitArray: false }, (err, result) => {
      if (err) {
        reject(err)
        return
      }

      try {
        const teiDoc: TEIDocument = {
          pages: [],
          metadata: {},
          processingInstructions
        }

        // Extract metadata and store original header
        const teiHeader = result.TEI?.teiHeader
        if (teiHeader) {
          // Store the original header for preservation
          teiDoc.originalHeader = teiHeader
          
          // Also extract simplified metadata for display
          teiDoc.metadata = {
            title: teiHeader.fileDesc?.titleStmt?.title,
            author: teiHeader.fileDesc?.titleStmt?.author,
            date: teiHeader.fileDesc?.publicationStmt?.date
          }
        }

        // Extract pages and zones
        const facsimile = result.TEI?.facsimile
        if (facsimile) {
          // Store facsimile sameAs attribute
          if (facsimile.$?.sameAs) {
            teiDoc.facsimileSameAs = facsimile.$.sameAs
          }
          const surfaces = Array.isArray(facsimile.surface) 
            ? facsimile.surface 
            : [facsimile.surface].filter(Boolean)

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          surfaces.forEach((surface: any, index: number) => {
            const page: TEIPage = {
              id: surface.$?.['xml:id'] || surface.$?.id || `page-${index}`,
              n: surface.$?.n || (index + 1).toString(),
              zones: [],
              lines: [],
              // Store surface attributes
              sameAs: surface.$?.sameAs,
              ulx: surface.$?.ulx ? parseInt(surface.$.ulx) : 0,
              uly: surface.$?.uly ? parseInt(surface.$.uly) : 0,
              lrx: surface.$?.lrx ? parseInt(surface.$.lrx) : 0,
              lry: surface.$?.lry ? parseInt(surface.$.lry) : 0
            }

            // Extract graphic URL
            if (surface.graphic) {
              const graphic = Array.isArray(surface.graphic) 
                ? surface.graphic[0] 
                : surface.graphic
              page.graphic = {
                url: graphic.$?.url || '',
                width: graphic.$?.width,
                height: graphic.$?.height
              }
            }

            // Extract zones
            if (surface.zone) {
              const zones = Array.isArray(surface.zone) 
                ? surface.zone 
                : [surface.zone]

              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              zones.forEach((zone: any) => {
                const teiZone: TEIZone = {
                  id: zone.$?.['xml:id'] || zone.$?.id || '',
                  ulx: parseInt(zone.$?.ulx || '0'),
                  uly: parseInt(zone.$?.uly || '0'),
                  lrx: parseInt(zone.$?.lrx || '0'),
                  lry: parseInt(zone.$?.lry || '0'),
                  text: zone._ || zone.text || ''
                }
                page.zones.push(teiZone)
              })
            }

            teiDoc.pages.push(page)
          })
        }

        // Parse text content with page breaks and line breaks
        const text = result.TEI?.text?.body?.p
        if (text) {
          let currentPageIndex = -1
          let currentText = ''
          
          // Process mixed content (text nodes and elements)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const processContent = (content: any) => {
            if (typeof content === 'string') {
              currentText += content
            } else if (Array.isArray(content)) {
              content.forEach(processContent)
            } else if (typeof content === 'object') {
              if (content['#name'] === 'pb') {
                // New page
                currentPageIndex++
                currentText = ''
              } else if (content['#name'] === 'lb') {
                // Line break
                if (currentPageIndex >= 0 && currentPageIndex < teiDoc.pages.length) {
                  const line: TEILine = {
                    id: crypto.randomUUID(),
                    corresp: content.$?.corresp || '',
                    n: content.$?.n || '',
                    type: content.$?.type || 'line',
                    subtype: content.$?.subtype,
                    text: currentText.trim()
                  }
                  teiDoc.pages[currentPageIndex].lines.push(line)
                  currentText = ''
                }
              }
            }
          }
          
          // Parse the mixed content
          if (text._) {
            // Text with embedded elements
            const parts = text._
            if (Array.isArray(parts)) {
              parts.forEach(processContent)
            } else {
              processContent(parts)
            }
          }
          
          // Also process pb and lb elements
          const elements = []
          if (text.pb) elements.push(...(Array.isArray(text.pb) ? text.pb : [text.pb]))
          if (text.lb) elements.push(...(Array.isArray(text.lb) ? text.lb : [text.lb]))
          
          // Sort elements by their position in the document
          elements.sort((a, b) => {
            const aNum = parseInt(a.$?.n?.split('.')[0] || '0')
            const bNum = parseInt(b.$?.n?.split('.')[0] || '0')
            return aNum - bNum
          })
          
          // Alternative parsing approach using raw XML
          // This is more reliable for mixed content
          const parseTextContent = () => {
            // Simple regex to find page breaks (handle various attribute orders)
            const pageRegex = /<pb\s+[^>]*n="(\d+)"[^>]*\/>/g
            
            // Find all lb tags and extract their attributes manually
            const lbRegex = /<lb\s+([^>]+)\/>/g
            const lbMatches = Array.from(xmlContent.matchAll(lbRegex))
            // Found once and not for every line: a book may have 20,000 of them.
            const pageMatches = Array.from(xmlContent.matchAll(pageRegex))
            let paragraphEnd = -1
            
            lbMatches.forEach((match) => {
              const lbTag = match[0]
              const lbPos = match.index!
              const attrs = match[1]
              
              // Extract attributes from the lb tag
              const correspMatch = attrs.match(/corresp="([^"]*)"/)
              const nMatch = attrs.match(/(?:^|\s)n="([^"]+)"/)
              const typeMatch = attrs.match(/(?:^|\s)type="([^"]+)"/) // not the end of `subtype`
              const subtypeMatch = attrs.match(/subtype="([^"]+)"/)
              
              if (!nMatch) return // Skip if no 'n' attribute
              
              const corresp = correspMatch ? decodeXmlEntities(correspMatch[1]) : ''
              const n = nMatch[1]
              const type = typeMatch ? decodeXmlEntities(typeMatch[1]) : 'line'
              const subtype = subtypeMatch ? decodeXmlEntities(subtypeMatch[1]) : undefined
              
              // Find which page this line belongs to
              let pageIdx = -1
              for (let i = pageMatches.length - 1; i >= 0; i--) {
                if (pageMatches[i].index! < lbPos) {
                  const pageNum = pageMatches[i][1]
                  pageIdx = teiDoc.pages.findIndex(p => p.n === pageNum)
                  if (pageIdx === -1) {
                    // If not found by exact match, try to find by numeric value
                    const pageNumInt = parseInt(pageNum)
                    pageIdx = teiDoc.pages.findIndex(p => parseInt(p.n) === pageNumInt)
                  }
                  break
                }
              }
              
              // If no page found before this line, default to first page
              if (pageIdx === -1 && teiDoc.pages.length > 0) {
                pageIdx = 0
              }
              
              if (pageIdx >= 0) {
                // Get text after this line break
                const lineStartIdx = lbPos + lbTag.length
                
                // Find the end position (next lb tag or next pb tag, whichever comes first)
                if (paragraphEnd < lineStartIdx) {
                  paragraphEnd = xmlContent.indexOf('</p>', lineStartIdx)
                  if (paragraphEnd === -1) paragraphEnd = xmlContent.length
                }
                let lineEndIdx = paragraphEnd
                
                // Check for next line break
                const nextLbMatch = xmlContent.substring(lineStartIdx).match(/<lb\s+[^>]*\/>/)
                if (nextLbMatch && nextLbMatch.index !== undefined) {
                  lineEndIdx = Math.min(lineEndIdx, lineStartIdx + nextLbMatch.index)
                }
                
                // Check for next page break
                const nextPbMatch = xmlContent.substring(lineStartIdx).match(/<pb\s+[^>]*\/>/)
                if (nextPbMatch && nextPbMatch.index !== undefined) {
                  lineEndIdx = Math.min(lineEndIdx, lineStartIdx + nextPbMatch.index)
                }
                
                const rawLineText = xmlContent.substring(lineStartIdx, lineEndIdx)
                  .replace(/<[^>]+>/g, '') // Remove any remaining tags
                  .trim()
                const lineText = decodeXmlEntities(rawLineText)
                
                const line: TEILine = {
                  id: crypto.randomUUID(),
                  corresp,
                  n,
                  type,
                  subtype,
                  text: lineText
                }
                teiDoc.pages[pageIdx].lines.push(line)
              }
            })
          }
          
          parseTextContent()
        }
        
        resolve(teiDoc)
      } catch (error) {
        reject(error)
      }
    })
  })
}

export function generateTEIXML(teiDoc: TEIDocument): string {
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`
  
  // Add processing instructions if available
  if (teiDoc.processingInstructions && teiDoc.processingInstructions.length > 0) {
    teiDoc.processingInstructions.forEach(pi => {
      xml += pi + '\n'
    })
  }
  
  xml += `<TEI xmlns="http://www.tei-c.org/ns/1.0">\n`
  
  // Use original header if available
  if (teiDoc.originalHeader) {
    const builder = new Builder({
      renderOpts: {
        pretty: true,
        indent: '  '
      },
      headless: true
    })
    xml += '  ' + builder.buildObject({ teiHeader: teiDoc.originalHeader }).trim() + '\n'
  } else {
    // Fall back to generated header
    xml += `  <teiHeader>
    <fileDesc>
      <titleStmt>
        <title>${escText(String(teiDoc.metadata?.title || 'Untitled'))}</title>
        ${teiDoc.metadata?.author ? `<author>${escText(String(teiDoc.metadata.author))}</author>` : ''}
      </titleStmt>
      <publicationStmt>
        ${teiDoc.metadata?.date ? `<date>${escText(String(teiDoc.metadata.date))}</date>` : ''}
        <p>Generated by Utsushi</p>
      </publicationStmt>
    </fileDesc>
  </teiHeader>
`
  }
  
  // Generate text content first
  xml += `  <text>
    <body>
      <p>\n`

  // Generate text content with page breaks and line breaks
  teiDoc.pages.forEach((page) => {
    // Add page break
    xml += `        <pb n="${escAttr(page.n)}"/>\n`
    
    // Add all lines for this page with automatic numbering
    page.lines.forEach((line, index) => {
      const lineNumber = (index + 1).toString()
      xml += `        <lb corresp="${escAttr(line.corresp)}" n="${lineNumber}" type="${escAttr(line.type)}"`
      if (line.subtype) {
        xml += ` subtype="${escAttr(line.subtype)}"`
      }
      xml += `/>`
      
      // Add the text content after the line break
      if (line.text) {
        xml += escText(line.text)
      }
      xml += `\n`
    })
  })

  xml += `      </p>
    </body>
  </text>
  <facsimile`
  
  // Add facsimile sameAs attribute if present
  if (teiDoc.facsimileSameAs) {
    xml += ` sameAs="${escAttr(teiDoc.facsimileSameAs)}"`
  }
  xml += `>\n`

  teiDoc.pages.forEach(page => {
    xml += `    <surface`
    
    // Add surface attributes in the correct order
    if (page.lrx !== undefined) xml += ` lrx="${page.lrx}"`
    if (page.lry !== undefined) xml += ` lry="${page.lry}"`
    if (page.sameAs) xml += ` sameAs="${escAttr(page.sameAs)}"`
    if (page.ulx !== undefined) xml += ` ulx="${page.ulx}"`
    if (page.uly !== undefined) xml += ` uly="${page.uly}"`
    xml += ` xml:id="${escAttr(page.id)}" n="${escAttr(page.n)}">\n`
    
    if (page.graphic) {
      xml += `      <graphic url="${escAttr(page.graphic.url)}"`
      if (page.graphic.width) xml += ` width="${escAttr(page.graphic.width)}"`
      if (page.graphic.height) xml += ` height="${escAttr(page.graphic.height)}"`
      xml += `/>\n`
    }

    page.zones.forEach(zone => {
      xml += `      <zone xml:id="${escAttr(zone.id)}" ulx="${zone.ulx}" uly="${zone.uly}" lrx="${zone.lrx}" lry="${zone.lry}"`
      if (zone.text) {
        xml += `>${escText(zone.text)}</zone>\n`
      } else {
        xml += `/>\n`
      }
    })

    xml += `    </surface>\n`
  })

  xml += `  </facsimile>
</TEI>`

  return xml
}