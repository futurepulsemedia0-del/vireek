#!/usr/bin/env node
// Validates a generated e-invoice against the OFFICIAL artefacts. Vireek does not ship or invent those files.
// TODO(owner): download them yourself and place them under vendor/einvoice/ (see docs/compliance/einvoicing.md):
//   vendor/einvoice/xsd/cii/...     UN/CEFACT CII D16B XSD (XRechnung / Factur-X)
//   vendor/einvoice/xsd/ubl/...     OASIS UBL 2.1 Invoice XSD (Peppol BIS / XRechnung UBL)
//   vendor/einvoice/kosit/          KoSIT validator + XRechnung configuration (Schematron, run with Java)
// Usage: node scripts/einvoice/validate-official.mjs <file.xml> <xrechnung-cii|xrechnung-ubl|facturx-en16931|peppol-bis-3>
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [file, profile] = process.argv.slice(2);
const XSD = {
  'xrechnung-cii': 'vendor/einvoice/xsd/cii/CrossIndustryInvoice_100pD16B.xsd',
  'facturx-en16931': 'vendor/einvoice/xsd/cii/CrossIndustryInvoice_100pD16B.xsd',
  'xrechnung-ubl': 'vendor/einvoice/xsd/ubl/maindoc/UBL-Invoice-2.1.xsd',
  'peppol-bis-3': 'vendor/einvoice/xsd/ubl/maindoc/UBL-Invoice-2.1.xsd',
};
if (!file || !XSD[profile]) {
  console.error('Usage: validate-official.mjs <file.xml> <xrechnung-cii|xrechnung-ubl|facturx-en16931|peppol-bis-3>');
  process.exit(2);
}
if (!existsSync(file)) { console.error(`BLOCKED: ${file} not found.`); process.exit(2); }
if (!existsSync(XSD[profile])) {
  console.error(`BLOCKED: official XSD not found at ${XSD[profile]}. Download it (see header comment); nothing was validated.`);
  process.exit(3);
}
const r = spawnSync('xmllint', ['--noout', '--schema', XSD[profile], file], { encoding: 'utf8' });
if (r.error) { console.error(`BLOCKED: xmllint is not available (${r.error.message}).`); process.exit(3); }
process.stderr.write(r.stderr);
if (r.status !== 0) { console.error('FAILED: XSD validation.'); process.exit(1); }
console.log('PASSED: XSD validation only. Schematron (EN 16931 / XRechnung / Peppol rules) was NOT run; use the KoSIT validator for that.');
