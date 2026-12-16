<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:crm="urn:test-crm" xmlns:f="urn:test-fields" exclude-result-prefixes="crm">
  <!-- Overridden by select-fields.xsl; must lose to the importing sheet. -->
  <xsl:template name="heading"><h2>BASE HEADING (should be overridden)</h2></xsl:template>
  <!-- Higher default priority (0.5) than the importing sheet's "attribute" (0), but import precedence must still make it lose. -->
  <xsl:template match="attribute[@name='telephone1'] | crm:never" mode="f:row"><tr><td>IMPORTED TEMPLATE (should lose)</td></tr></xsl:template>
  <xsl:template name="footer"><p class="footer">footer from imported base.xsl</p></xsl:template>
</xsl:stylesheet>
