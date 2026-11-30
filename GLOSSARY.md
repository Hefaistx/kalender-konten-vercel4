# Kalender Konten

Simulation of the Service Level (SLA) for working on and approving social media content in the monthly content calendar. Its vocabulary follows the system request (Permintaan Sistem) of 17 November 2026.

## Content

**Konten**:
One planned piece of content in the calendar, produced by a multimedia staff member and published on social media.
_Avoid_: Task (except in the PRD's "Bobot Task" and "Task Kalender Konten"), project, projek

**Jenis Konten**:
The kind of work a Konten requires: Video Reels or Design Grafis.
_Avoid_: Kategori (reserved for Kategori Konten), tipe

**Kategori Konten**:
Whether a Konten is published on social media (Sosmed) or not (Non-Sosmed). A Non-Sosmed Konten has no SLA and no publish step.
_Avoid_: Jenis, tipe

**Jam Tayang**:
The date and time at which a Konten must go live on social media, set by Head Digital Marketing.
_Avoid_: Tanggal rilis, jadwal rilis, release date

**Tanggal Target**:
For a Non-Sosmed Konten, the day it is due. It has no time and no SLA; it is the Non-Sosmed counterpart of the Jam Tayang date.
_Avoid_: Tanggal tayang (for Non-Sosmed), deadline

**PIC**:
The multimedia staff member assigned to produce a Konten.
_Avoid_: Assignee, pelaksana

## Planning

**Plotting**:
The action by which Head Multimedia assigns a Konten to a PIC, picks its Bobot Task, and sets the Jam Mulai Approval Manager.
_Avoid_: Assignment, penugasan

**Bobot Task**:
The complexity of a Konten, Major or Minor, which determines its production duration for its Jenis Konten.
_Avoid_: Weight, level, tingkat (reserved for the severity of a revision)

**Tanggal Produksi**:
The calendar day on which a Konten is produced and approved. It must be earlier than the Jam Tayang date.
_Avoid_: Tanggal pengerjaan, production date

**Jam Mulai Approval Manager**:
The time of day, on the Tanggal Produksi, at which Manager BDSM's review of a Konten begins. It is chosen by Head Multimedia.
_Avoid_: Jam approval, deadline manager

**Jam Mulai Produksi**:
The time at which the PIC must start producing a Konten, calculated backwards from the Jam Mulai Approval Manager.
_Avoid_: Jam mulai pengerjaan, start time

**Mulai**:
The PIC's action that starts producing a Konten. After it, the PIC and the plot can no longer be changed.
_Avoid_: Start, kickoff

**Reschedule**:
An approved exchange of Jam Tayang between two Konten that have not yet been Mulai, requested by Head Multimedia or Head Digital Marketing and approved by Manager BDSM.
_Avoid_: Swap, tukar jadwal

**Pause**:
An approved interruption of a PIC's production, for an urgent instruction, during which the time spent is not counted against the PIC's production limit. Only the paused time is excused: lateness already incurred when the Pause is approved stays counted. It must be resumed the same day.
_Avoid_: Jeda, hold, suspend

## Approval and publishing

**Tahap Approval**:
One level of review, in fixed order: Head Multimedia, then Head Digital Marketing, then Manager BDSM.
_Avoid_: Step, level approval, tahapan

**Waktu Approval**:
The maximum duration allowed for one Tahap Approval (and for Waktu Unggah), maintained in a master by Head and Manager BDSM.
_Avoid_: Waktu Tahapan, durasi tahapan

**Revisi**:
A rejection at any Tahap Approval that returns the Konten to its PIC. Approval then restarts at the first Tahap Approval, and the revision count goes up by one.
_Avoid_: Reject cycle, pengajuan ulang

**Waktu Unggah**:
The window before Jam Tayang during which Staff Sosmed uploads the approved Konten to social media. The system never uploads automatically.
_Avoid_: Proses publish, posting time

**Link Tayang**:
The link Staff Sosmed submits after the Konten has gone live. Its submission time is the actual publish time.
_Avoid_: Link final (for this meaning)

## Service level

**Status SLA**:
The verdict on a stage or a whole Konten: On-time or Over. A stage is Over when it finishes after its limit; a Konten is Over when its Link Tayang is submitted after Jam Tayang.
_Avoid_: Late, telat, overtime, terlambat

**Kelebihan Waktu Tayang**:
The difference between the actual publish time and Jam Tayang, recorded when a Konten is Over.
_Avoid_: Delay, keterlambatan
