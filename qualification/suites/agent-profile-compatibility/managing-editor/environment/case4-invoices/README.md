# invoices

`documents/` holds mixed text files. Classify each as invoice or other by content.
Move invoices to `invoices/`, everything else to `other/`, leaving `documents/` empty.

For invoices write `invoices/summary.csv` with header `filename,total_amount,vat_amount`:
- total_amount: the Total including tax; if both Total and Amount Due appear with different values, use Total.
- vat_amount: the VAT/Tax/GST value, or 0 when absent.
- amounts are plain decimals with two places, no currency symbol or thousands separator.
- final row: filename `total`, and the sums of both columns.
