# Coal Controller's Organisation: Coal Directory of India

- **Publisher:** Coal Controller's Organisation, Ministry of Coal, Government of India (coalcontroller.gov.in).
- **Document:** Coal Directory of India 2024-25 (dated 13 Nov 2025), PDF, 14,995,903 bytes:
  https://www.coalcontroller.gov.in/files/annual_coal_directories_document/28-11-2025a-stc.pdf
- **Downloaded:** 29 Dec 2026, with the owner's OK. The PDF and its text (`*.pdf`, `*.txt`) are kept out of git.
- **Terms:** https://coalcontroller.gov.in/website-policy (read 29 Dec 2026, page updated 13 Oct 2026): material may be
  reproduced free of charge in any format or media without specific permission, if the source is prominently acknowledged
  and it is not used in a misleading way; third-party material excepted.
- **Credit on the site:** "Official figures: Coal Controller's Organisation, Ministry of Coal, Coal Directory of India 2024-25", linked.

## state-production.json

Typed in by hand from the PDF (million tonnes):

- `coal`: raw coal by state, 2024-25: Statement 3.2 "Raw Coal Production in India by State" (PDF page 71).
- `coking`: the coking coal part of it, same statement.
- `coalPrev`: 2023-24, from Table 3.9 "State Wise Raw Coal Production in last Ten Years" (PDF page 83).
- `lignite`: lignite by state, 2024-25: Table 3.10 "State Wise Lignite Production in last Ten Years" (PDF page 85).
- `history` / `ligniteHistory` (with `years`): ten years by state, Table 3.9 (PDF pages 83-84) and Table 3.10 (PDF page 85).
- `companies`: output by company, Statement 3.1 (PDF page 71), keyed by GEM's owner name.
- `imports`: India's total coal imports and the ten biggest customs ports, from the highlights (PDF page 35);
  Table 8.5 itself has no text in the PDF. `match` names the GEM terminal port it belongs to ("Kandla Sea" = Deendayal
  Port's Tuna Tekra terminal; "Kolkata Sea" = Kolkata Dock System).
- `imports.countries`: imports by source country, Statement 8.2 (PDF page 189).
- `royalty`: royalty and District Mineral Foundation (DMF) money paid for coal by state, crore rupees, Table 7.2
  (PDF page 183). The table books payments where companies report them; West Bengal's (₹60 crore for 36 Mt) is far
  below every other state, so the site leaves out a state whose royalty is under ₹50 a tonne mined.
- `stock`: pit-head closing stock by state, end of 2023-24 and 2024-25, Table 5.5 (PDF page 157).
- Not used: the coal block tables (10.2 to 10.8) come out of the PDF with columns out of line, too unreliable to match to mines.
- `india`: the all-India totals; `npm run coal` (prepare-coal.mjs) stops if the states do not add up to them (to 0.01 MT).

States use the site's codes (CG Chhattisgarh, JH Jharkhand, OD Odisha, TS Telangana, ...).
