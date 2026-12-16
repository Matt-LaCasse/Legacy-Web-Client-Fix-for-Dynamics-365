<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:f="urn:test-fields" exclude-result-prefixes="f">
  <xsl:import href="base.xsl"/>
  <xsl:include href="common.xsl"/>
  <xsl:output method="html"/>
  <xsl:param name="title" select="'(no title)'"/>
  <xsl:template name="heading"><h2 id="heading"><xsl:value-of select="$title"/></h2></xsl:template>
  <xsl:template match="/entity">
    <div id="dialog">
      <xsl:call-template name="heading"/>
      <table id="fields"><xsl:apply-templates select="attribute" mode="f:row"/></table>
      <xsl:call-template name="footer"/>
    </div>
  </xsl:template>
</xsl:stylesheet>
