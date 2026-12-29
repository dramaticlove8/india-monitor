# Request to Grid-India for written consent (draft)

Grid-India's website policy says its material may be used only with **prior written consent**,
and that even links to its site need permission (see `docs/power-cut-sources.md`). This is a
draft email the owner can send to ask for that consent. **Nothing has been sent.** Send it
yourself from your own email, to the address on Grid-India's own "Contact Us" page
(https://grid-india.in). Look it up there; don't take an address from anywhere else.

Fill in the parts in [brackets] before sending. Until a written yes arrives, nothing from
Grid-India is used or linked.

---

**Subject:** Request for permission to show the daily Power Supply Position (PSP) report on a free, non-commercial website

Dear Sir/Madam,

I run **India Monitor** ([site address]), a free, non-commercial website that shows public
information about India on a map: weather warnings, air quality, earthquakes and similar.
The site carries no advertising, sells nothing, and the code is open source
(https://github.com/dramaticlove8/india-monitor).

Your website policy asks for prior written consent before your material is used. I am writing
to ask for that consent for the following, and for nothing more:

1. **What:** the state-wise figures in the daily Power Supply Position report: peak demand,
   peak met, shortage at peak (MW), energy requirement, energy met and energy shortage (MU),
   for the previous day.
2. **How:** an automated job would download the day's report **once a day**, with a
   User-Agent that names the project. The figures would be shown on a map of India, by state,
   exactly as published, with the date they are for. No figures would be changed or estimated.
3. **Credit:** next to the map, in every state's detail card and on our Sources page:
   "Source: Grid Controller of India Limited (Grid-India), daily Power Supply Position report",
   with a link to the report page if you allow linking.
4. **Limits:** non-commercial use only. If India Monitor ever becomes commercial, I will ask
   you again first. I will remove the data at once if you ask.

If you agree, a short reply to this email is enough. If you prefer different wording for the
credit, or other conditions, please let me know and I will follow them.

Thank you for your time.

Yours faithfully,
[Your name]
India Monitor
[Your email address]

---

## After a reply

- **Yes (in writing):** keep the reply and note its date and any conditions in
  `docs/power-cut-sources.md`. Then the job can be changed to read the PSP report, using
  Grid-India's own figures alongside or in place of Vidyut PRAVAH's. Grid-India's file
  server may also refuse servers outside India; if so, it runs on the owner's computer like
  the Vidyut PRAVAH job.
- **No, or no reply:** nothing changes; Grid-India stays unused and unlinked.
