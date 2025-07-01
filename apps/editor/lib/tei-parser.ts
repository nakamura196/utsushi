import { parseString, Builder } from 'xml2js'
import { TEIDocument, TEIPage, TEIZone, TEILine } from '@/types/tei'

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
                width: graphic.$?.width ? parseInt(graphic.$.width.replace('px', '')) : 0,
                height: graphic.$?.height ? parseInt(graphic.$.height.replace('px', '')) : 0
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
            const pageRegex = /<pb n="(\d+)"\s*\/>/g
            const lineRegex = /<lb corresp="([^"]+)" n="([^"]+)"(?:\s+subtype="([^"]+)")?\s+type="line"\s*\/>/g
            
            const pageMatches = Array.from(xmlContent.matchAll(pageRegex))
            let currentPageIdx = -1
            
            // Split content by pages
            pageMatches.forEach((match, idx) => {
              const pageNum = match[1]
              currentPageIdx = teiDoc.pages.findIndex(p => p.n === pageNum)
              
              if (currentPageIdx >= 0) {
                // Get text between this page and the next
                const startIdx = match.index! + match[0].length
                const endIdx = idx < pageMatches.length - 1 ? pageMatches[idx + 1].index : xmlContent.indexOf('</p>')
                const pageContent = xmlContent.substring(startIdx, endIdx)
                
                // Find all lines in this page
                const lineMatches = Array.from(pageContent.matchAll(lineRegex))
                lineMatches.forEach((lineMatch, lineIdx) => {
                  const corresp = lineMatch[1]
                  const n = lineMatch[2]
                  const subtype = lineMatch[3]
                  
                  // Get text after this line break until next line break or end
                  const lineStartIdx = lineMatch.index! + lineMatch[0].length
                  const lineEndIdx = lineIdx < lineMatches.length - 1 
                    ? lineMatches[lineIdx + 1].index 
                    : pageContent.length
                  
                  const lineText = pageContent.substring(lineStartIdx, lineEndIdx)
                    .replace(/<[^>]+>/g, '') // Remove any remaining tags
                    .trim()
                  
                  if (lineText) {
                    const line: TEILine = {
                      corresp,
                      n,
                      type: 'line',
                      subtype,
                      text: lineText
                    }
                    teiDoc.pages[currentPageIdx].lines.push(line)
                  }
                })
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
        <title>${teiDoc.metadata?.title || 'Untitled'}</title>
        ${teiDoc.metadata?.author ? `<author>${teiDoc.metadata.author}</author>` : ''}
      </titleStmt>
      <publicationStmt>
        ${teiDoc.metadata?.date ? `<date>${teiDoc.metadata.date}</date>` : ''}
        <p>Generated by TEI/IIIF Editor</p>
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
    xml += `        <pb n="${page.n}"/>\n`
    
    // Add all lines for this page
    page.lines.forEach(line => {
      xml += `        <lb corresp="${line.corresp}" n="${line.n}" type="${line.type}"`
      if (line.subtype) {
        xml += ` subtype="${line.subtype}"`
      }
      xml += `/>`
      
      // Add the text content after the line break
      if (line.text) {
        xml += line.text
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
    xml += ` sameAs="${teiDoc.facsimileSameAs}"`
  }
  xml += `>\n`

  teiDoc.pages.forEach(page => {
    xml += `    <surface`
    
    // Add surface attributes in the correct order
    if (page.lrx !== undefined) xml += ` lrx="${page.lrx}"`
    if (page.lry !== undefined) xml += ` lry="${page.lry}"`
    if (page.sameAs) xml += ` sameAs="${page.sameAs}"`
    if (page.ulx !== undefined) xml += ` ulx="${page.ulx}"`
    if (page.uly !== undefined) xml += ` uly="${page.uly}"`
    xml += ` xml:id="${page.id}" n="${page.n}">\n`
    
    if (page.graphic) {
      xml += `      <graphic url="${page.graphic.url}"`
      if (page.graphic.width) xml += ` width="${page.graphic.width}"`
      if (page.graphic.height) xml += ` height="${page.graphic.height}"`
      xml += `/>\n`
    }

    page.zones.forEach(zone => {
      xml += `      <zone xml:id="${zone.id}" ulx="${zone.ulx}" uly="${zone.uly}" lrx="${zone.lrx}" lry="${zone.lry}"`
      if (zone.text) {
        xml += `>${zone.text}</zone>\n`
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