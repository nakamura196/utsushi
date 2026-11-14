<?xml version="1.0" encoding="UTF-8"?>
<!--
  Prototype: check lb/@type and lb/@subtype against the file's own taxonomy.

  The rules are not written in this schema. They are read from
  teiHeader//taxonomy[@xml:id='lb-types'] in the document being checked:

    <category>                      one per type
      <catDesc>type="cover": ...</catDesc>
      <category>                    one per allowed subtype of that type
        <catDesc>subtype="daisen": ...</catDesc>

  The literal values are taken from the catDesc text (type="..." / subtype="..."),
  which is the existing convention of toyo_urenja_tei.

  "No subtype" is handled as the empty subtype:
    - a type with no child categories allows only "no subtype";
    - a type with child categories allows "no subtype" only if one child is
      catDesc subtype="" (opt-in, strict mode).
  If no category in the taxonomy uses subtype="", the taxonomy has not opted in,
  and "no subtype" is allowed for every type (lenient mode). This keeps the
  schema usable on the current taxonomy, which does not mark this.

  Rule IDs:
    LB-TYPE      @type is missing or not listed
    LB-PAIR      @type x @subtype is not listed (subtype given)
    LB-NOSUB     @subtype is missing but the type requires one (strict mode only)
    LB-CORRESP   @corresp is missing, empty, or does not point to a zone
-->
<sch:schema xmlns:sch="http://purl.oclc.org/dsdl/schematron"
            xmlns:xs="http://www.w3.org/2001/XMLSchema"
            queryBinding="xslt3">
  <sch:ns prefix="tei" uri="http://www.tei-c.org/ns/1.0"/>
  <sch:ns prefix="xs" uri="http://www.w3.org/2001/XMLSchema"/>

  <sch:let name="tax" value="/tei:TEI/tei:teiHeader//tei:taxonomy[@xml:id = 'lb-types']"/>
  <!-- value of type="..." / subtype="..." at the start of a catDesc -->
  <sch:let name="typeCats" value="$tax/tei:category"/>
  <sch:let name="strict"
           value="exists($typeCats/tei:category/tei:catDesc[matches(., '^\s*subtype=&quot;&quot;')])"/>
  <sch:let name="allowed" value="
    for $c in $typeCats return
      let $t := replace($c/tei:catDesc, '^\s*type=&quot;([^&quot;]*)&quot;.*$', '$1', 's'),
          $subs := for $s in $c/tei:category/tei:catDesc
                   return replace($s, '^\s*subtype=&quot;([^&quot;]*)&quot;.*$', '$1', 's')
      return (
        for $s in $subs return concat($t, '|', $s),
        if (empty($subs) or not($strict)) then concat($t, '|') else ()
      )"/>
  <sch:let name="types" value="distinct-values(for $k in $allowed return substring-before($k, '|'))"/>

  <sch:pattern id="taxonomy-present">
    <sch:rule context="/tei:TEI">
      <sch:assert id="LB-TAX" test="exists($tax)" role="error">
        No taxonomy[@xml:id='lb-types'] in the header; lb values cannot be checked.
      </sch:assert>
    </sch:rule>
  </sch:pattern>

  <sch:pattern id="lb-values">
    <sch:rule context="tei:text//tei:lb">
      <sch:let name="key" value="concat(@type, '|', string(@subtype))"/>
      <sch:assert id="LB-TYPE" role="error"
                  test="empty($tax) or (@type = $types)">
        lb n="<sch:value-of select="@n"/>": type="<sch:value-of select="@type"/>" is not in the taxonomy.
      </sch:assert>
      <sch:assert id="LB-PAIR" role="error"
                  test="empty($tax) or not(@type = $types) or not(@subtype) or (@subtype != '' and $key = $allowed)">
        lb n="<sch:value-of select="@n"/>": subtype="<sch:value-of select="@subtype"/>" is not allowed for type="<sch:value-of select="@type"/>".
      </sch:assert>
      <sch:assert id="LB-NOSUB" role="error"
                  test="empty($tax) or not(@type = $types) or exists(@subtype) or ($key = $allowed)">
        lb n="<sch:value-of select="@n"/>": type="<sch:value-of select="@type"/>" needs a subtype.
      </sch:assert>
    </sch:rule>
  </sch:pattern>

  <sch:pattern id="lb-corresp">
    <sch:rule context="tei:text//tei:lb">
      <sch:assert id="LB-CORRESP" role="error"
                  test="starts-with(@corresp, '#') and exists(id(substring(@corresp, 2))[self::tei:zone])">
        lb n="<sch:value-of select="@n"/>": corresp="<sch:value-of select="@corresp"/>" does not point to a zone.
      </sch:assert>
    </sch:rule>
  </sch:pattern>
</sch:schema>
