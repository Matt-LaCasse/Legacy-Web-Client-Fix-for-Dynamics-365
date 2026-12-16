<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:f="urn:test-fields" exclude-result-prefixes="f">
  <xsl:template match="attribute[@selected='true']" mode="f:row">
    <tr><td><input type="checkbox" checked="checked" value="{@name}"/></td><td><xsl:value-of select="@displayname"/></td></tr>
  </xsl:template>
  <xsl:template match="attribute" mode="f:row">
    <tr><td><input type="checkbox" value="{@name}"/></td><td><xsl:value-of select="@displayname"/></td></tr>
  </xsl:template>
</xsl:stylesheet>
