<?xml version="1.0"?>
<!-- Written for this test. Mirrors the patterns the Web Client's field list
     stylesheet uses: version="2.0" (forwards-compatible mode), html output,
     an EXSLT node-set() guarded by function-available(), and xsl:sort with a
     literal lang="$languageName". -->
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:msxsl="urn:schemas-microsoft-com:xslt" xmlns:exslt="http://exslt.org/common" exclude-result-prefixes="exslt msxsl" version="2.0">
  <xsl:output method="html"/>
  <xsl:param name="sortColumnName"/>
  <xsl:param name="languageName"/>
  <xsl:param name="sortOrder"/>
  <xsl:variable name="TypeNames"><types><type xmlName="nvarchar">Single Line of Text</type><type xmlName="money">Currency</type></types></xsl:variable>
  <xsl:template match="/fields">
    <table id="Fields">
      <xsl:choose>
        <xsl:when test="function-available('exslt:node-set')">
          <xsl:for-each select="field">
            <xsl:sort order="ascending" select="@displayname[$sortColumnName='displayname'] | @name[$sortColumnName='name']" lang="$languageName"/>
            <tr name="{@name}"><td><input type="checkbox"/></td><td class="dn"><xsl:value-of select="@displayname"/></td><td class="type"><xsl:value-of select="exslt:node-set($TypeNames)/types/type[@xmlName=current()/@datatype]"/></td></tr>
          </xsl:for-each>
        </xsl:when>
        <xsl:otherwise><tr><td>node-set() not available</td></tr></xsl:otherwise>
      </xsl:choose>
    </table>
  </xsl:template>
</xsl:stylesheet>
