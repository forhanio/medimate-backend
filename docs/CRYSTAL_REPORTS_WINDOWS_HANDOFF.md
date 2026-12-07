# SAP Crystal Reports Windows handoff

MediMate provides a typed XML/XSD data source and an authenticated monthly
export. The synthetic input is valid against its XSD and the offline review
page reproduced the expected totals. Windows SAP Crystal Reports design,
refresh and export remain to be run.

## Files and expected result

| Item | Purpose |
|---|---|
| [MediMateAdherence.xsd](../reporting/crystal/MediMateAdherence.xsd) | Typed dataset. Table `DailyAdherence`, one row per date, typed date and integer counts. |
| [synthetic-2026-11.xml](../reporting/crystal/synthetic-2026-11.xml) | Safe sample, 30 rows. Monthly totals are 6 taken, 3 missed and 2 skipped. |
| [Offline report review](../reporting/crystal/preview/index.html) | Open in a browser and choose the synthetic XML file. It displays 66.7% recorded taken share with no upload or network dependency. |

A zero row means no outcomes were recorded that day. The recorded taken
share uses `Taken / (Taken + Missed)`. Skipped and unrecorded outcomes are
outside this denominator. This metric does not measure all scheduled doses.

## Build and verify the .rpt on Windows

1. Install/open an approved licensed SAP Crystal Reports Designer supported
   by the institution's Windows setup. Copy the synthetic XML and XSD to the
   same folder.
2. Open **File → New → Standard Report** or **Database → Database Expert**.
   Under **Create New Connection**, choose **XML**, choose **Local Data
   Source**, then select the XML file and its XSD. If the installation
   exposes **ADO.NET (XML)** for this connector, supply the local XML and
   schema as prompted. Select the `DailyAdherence` table.
3. Add a group on `ReportMonth`. Place `OutcomeDate`, `Taken`,
   `Missed` and `Skipped` in Details. Sort by `OutcomeDate` ascending.
   Add sums for the count fields in the month group footer. For the
   recorded share, use a group footer formula with zero-denominator handling:

   ```text
   Local NumberVar Taken := Sum({DailyAdherence.Taken}, {DailyAdherence.ReportMonth});
   Local NumberVar Missed := Sum({DailyAdherence.Missed}, {DailyAdherence.ReportMonth});
   If Taken + Missed = 0 Then "No recorded taken or missed doses"
   Else ToText(100 * Taken / (Taken + Missed), 1) + "%"
   ```

4. Preview and check the November month label, 30 rows in date order,
   totals 6/3/2 and the 66.7% calculation. Save as
   `MediMate-Monthly-Adherence.rpt`. Store it without saved report data
   before distributing a production-derived template.
5. Close and reopen the report. Refresh against the synthetic XML. If the
   folder changed, update the local paths with **Database → Set Datasource
   Location**, run **Verify Database**, and then refresh. The same table
   and field names should remain mapped.
6. Export PDF from Crystal Reports. Check the totals, date order, pagination
   and report title in the exported file. Record the SAP version and OS and
   retain the synthetic report or screenshots as acceptance evidence.

SAP's connection and XSD instructions are available in its
[Crystal Reports XML/XSD knowledge base](https://userapps.support.sap.com/sap/support/knowledge/en/1544186)
and [XML connection guide](https://help.sap.com/docs/SAP_CRYSTAL_REPORTS/dfc124becfa845ffa91b1e717b20e3ec/475a98396e041014910aba7db0e91070.html).

## Flutter monthly export

In MediMate r5, open **Medication Reports**, select an owned patient, then tap **Export monthly Crystal XML**. Choose any date in the target month and use the Android save dialog. The app requests the full calendar month using the existing authenticated recorded-outcomes API and saves the same XML schema as the backend Crystal endpoint. This path works with the older reports API contract and does not require deploying the new Crystal endpoint. The XML contains dates and recorded totals without patient names, patient IDs or medicine identifiers. The separate CSV export remains available.

## Authenticated data source

After a separately approved backend deployment, the route is
`GET /api/reports/crystal-adherence?patient_id=<synthetic-id>&month=2026-11`.
Send the approved verified Firebase bearer token through a protected shell
or API client. Save the response XML locally. It uses the same owner-scoped
SQL as the existing report, returns 404 for another account's patient and
omits patient names, user UUIDs and medicine identifiers. The response uses
a month-scoped file name and `Cache-Control: no-store`. Treat real exports
as sensitive. Use the synthetic file for instructor review.

Reproduce the bridge locally:

```bash
node scripts/crystal-synthetic-fixture.js > /tmp/synthetic-2026-11.xml
xmllint --nonet --schema reporting/crystal/MediMateAdherence.xsd --noout /tmp/synthetic-2026-11.xml
npm run build:report-preview
```
