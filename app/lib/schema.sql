DROP TABLE IF EXISTS konten_reschedule CASCADE;
DROP TABLE IF EXISTS konten_pause_segmen CASCADE;
DROP TABLE IF EXISTS konten_pause_tahap CASCADE;
DROP TABLE IF EXISTS konten_pause CASCADE;
DROP TABLE IF EXISTS konten_tahap CASCADE;
DROP TABLE IF EXISTS konten_pic CASCADE;
DROP TABLE IF EXISTS master_durasi_revisi CASCADE;
DROP TABLE IF EXISTS master_bobot_task CASCADE;
DROP TABLE IF EXISTS master_waktu_tahapan CASCADE;
DROP TABLE IF EXISTS master_waktu_notifikasi CASCADE;
DROP TABLE IF EXISTS sim_clock CASCADE;
DROP TABLE IF EXISTS konten_platform CASCADE;
DROP TABLE IF EXISTS konten_target_insights CASCADE;
DROP TABLE IF EXISTS konten_properti CASCADE;
DROP TABLE IF EXISTS konten_approvals CASCADE;
DROP TABLE IF EXISTS konten_link_submissions CASCADE;
DROP TABLE IF EXISTS konten_uploads CASCADE;
DROP TABLE IF EXISTS konten CASCADE;
DROP TABLE IF EXISTS master_sla_riwayat CASCADE;
DROP TABLE IF EXISTS master_jenis_konten_pic CASCADE;
DROP TABLE IF EXISTS master_tipe_konten CASCADE;
DROP TABLE IF EXISTS master_properti CASCADE;
DROP TABLE IF EXISTS master_akun CASCADE;
DROP TABLE IF EXISTS master_platform CASCADE;
DROP TABLE IF EXISTS master_jenis_konten CASCADE;
DROP TABLE IF EXISTS master_target_insight CASCADE;
DROP TABLE IF EXISTS master_pic CASCADE;
DROP TABLE IF EXISTS master_lokasi CASCADE;
DROP TABLE IF EXISTS users CASCADE;

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(50) NOT NULL
);

CREATE TABLE master_akun (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE master_platform (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE master_pic (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE master_jenis_konten (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE master_jenis_konten_pic (
  jenis_konten_id INT REFERENCES master_jenis_konten(id) ON DELETE CASCADE,
  pic_id          INT REFERENCES master_pic(id) ON DELETE CASCADE,
  PRIMARY KEY (jenis_konten_id, pic_id)
);

CREATE TABLE master_target_insight (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE master_tipe_konten (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE master_properti (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(200) NOT NULL,
  kota VARCHAR(100) NOT NULL
);

-- Service Level: jam simulasi dan master durasi
CREATE TABLE sim_clock (
  id             INT PRIMARY KEY DEFAULT 1,
  offset_seconds BIGINT NOT NULL DEFAULT 0,
  frozen_at      TIMESTAMPTZ,
  CONSTRAINT sim_clock_single CHECK (id = 1)
);

CREATE TABLE master_waktu_tahapan (
  id           SERIAL PRIMARY KEY,
  tahapan      VARCHAR(30) NOT NULL UNIQUE,
  durasi_menit INT NOT NULL CHECK (durasi_menit > 0),
  updated_by   VARCHAR(100),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE master_bobot_task (
  id              SERIAL PRIMARY KEY,
  bobot           VARCHAR(10) NOT NULL CHECK (bobot IN ('major', 'minor')),
  jenis_konten_id INT NOT NULL REFERENCES master_jenis_konten(id) ON DELETE CASCADE,
  durasi_menit    INT NOT NULL CHECK (durasi_menit > 0),
  created_by      VARCHAR(100),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_by      VARCHAR(100),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (bobot, jenis_konten_id)
);

CREATE TABLE master_durasi_revisi (
  id              SERIAL PRIMARY KEY,
  tingkat         VARCHAR(50) NOT NULL,
  jenis_konten_id INT NOT NULL REFERENCES master_jenis_konten(id) ON DELETE CASCADE,
  durasi_menit    INT NOT NULL CHECK (durasi_menit > 0),
  created_by      VARCHAR(100),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_by      VARCHAR(100),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tingkat, jenis_konten_id)
);

CREATE TABLE master_waktu_notifikasi (
  id            SERIAL PRIMARY KEY,
  jenis         VARCHAR(20) NOT NULL UNIQUE CHECK (jenis IN ('produksi', 'approval', 'unggah')),
  menit_sebelum INT NOT NULL CHECK (menit_sebelum > 0),
  aktif         BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by    VARCHAR(100),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE master_sla_riwayat (
  id         SERIAL PRIMARY KEY,
  kind       VARCHAR(20) NOT NULL,
  record_id  INT NOT NULL,
  aksi       VARCHAR(10) NOT NULL,
  perubahan  JSONB NOT NULL DEFAULT '[]',
  oleh       VARCHAR(100),
  waktu      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX master_sla_riwayat_idx ON master_sla_riwayat (kind, record_id, waktu DESC);

CREATE TABLE konten (
  id SERIAL PRIMARY KEY,
  judul VARCHAR(255) NOT NULL,
  tanggal_tayang DATE, -- Sosmed: tanggal Jam Tayang (wajib di API); Non-Sosmed: Tanggal Target (opsional)
  tanggal_produksi DATE,
  akun_id INT REFERENCES master_akun(id),
  platform_id INT REFERENCES master_platform(id),
  jenis_konten_id INT REFERENCES master_jenis_konten(id),
  tipe_konten_id INT REFERENCES master_tipe_konten(id),
  pic_id INT REFERENCES master_pic(id),
  tipe_lokasi VARCHAR(20),
  lokasi_kota VARCHAR(100),
  workflow_status VARCHAR(50) NOT NULL DEFAULT 'belum_ada_jam_tayang',
  referensi_konten TEXT,
  materi TEXT,
  catatan TEXT,
  link_konten TEXT,
  jam_tayang TIMESTAMPTZ,
  jam_manager TIMESTAMPTZ,
  bobot_id INT REFERENCES master_bobot_task(id) ON DELETE SET NULL,
  plotted_at TIMESTAMPTZ,
  plotted_by INT REFERENCES users(id),
  plotting_warnings JSONB NOT NULL DEFAULT '[]',
  perlu_plot_ulang BOOLEAN NOT NULL DEFAULT FALSE,
  mulai_at TIMESTAMPTZ,
  current_attempt INT NOT NULL DEFAULT 1,
  kelebihan_tayang_menit INT,
  kategori VARCHAR(12) NOT NULL DEFAULT 'sosmed' CONSTRAINT konten_kategori_check CHECK (kategori IN ('sosmed', 'non_sosmed')),
  sedang_pause BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE konten_platform (
  konten_id   INT REFERENCES konten(id) ON DELETE CASCADE,
  platform_id INT REFERENCES master_platform(id),
  link_upload TEXT,
  PRIMARY KEY (konten_id, platform_id)
);

CREATE TABLE konten_target_insights (
  konten_id         INT REFERENCES konten(id) ON DELETE CASCADE,
  target_insight_id INT REFERENCES master_target_insight(id),
  PRIMARY KEY (konten_id, target_insight_id)
);

CREATE TABLE konten_properti (
  konten_id   INT REFERENCES konten(id) ON DELETE CASCADE,
  properti_id INT REFERENCES master_properti(id),
  PRIMARY KEY (konten_id, properti_id)
);

CREATE TABLE konten_uploads (
  id               SERIAL PRIMARY KEY,
  konten_id        INT REFERENCES konten(id) ON DELETE CASCADE,
  uploader_user_id INT REFERENCES users(id),
  tipe             VARCHAR(30) NOT NULL,
  bukti            TEXT NOT NULL,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE konten_link_submissions (
  id                    SERIAL PRIMARY KEY,
  konten_id             INT REFERENCES konten(id) ON DELETE CASCADE,
  tahap                 INT NOT NULL,
  link                  TEXT NOT NULL,
  submitted_by_user_id  INT REFERENCES users(id),
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  edited_at             TIMESTAMPTZ
);

CREATE TABLE konten_approvals (
  id               SERIAL PRIMARY KEY,
  konten_id        INT REFERENCES konten(id) ON DELETE CASCADE,
  approver_user_id INT REFERENCES users(id),
  submission_id    INT REFERENCES konten_link_submissions(id),
  tahap            INT,
  tipe             VARCHAR(30) NOT NULL,
  action           VARCHAR(10) NOT NULL,
  alasan           TEXT,
  foto_revisi      TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- Service Level: PIC jamak per konten dan rangkaian tahap (satu baris per tahap per percobaan)
CREATE TABLE konten_pic (
  konten_id INT REFERENCES konten(id) ON DELETE CASCADE,
  pic_id    INT REFERENCES master_pic(id),
  PRIMARY KEY (konten_id, pic_id)
);

CREATE TABLE konten_tahap (
  id              SERIAL PRIMARY KEY,
  konten_id       INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  attempt         INT NOT NULL DEFAULT 1,
  tahap           VARCHAR(30) NOT NULL,
  durasi_menit    INT NOT NULL,
  tingkat_revisi  VARCHAR(50),
  rencana_mulai   TIMESTAMPTZ,
  rencana_selesai TIMESTAMPTZ,
  tersedia_at     TIMESTAMPTZ,
  mulai_at        TIMESTAMPTZ,
  selesai_at      TIMESTAMPTZ,
  batas_at        TIMESTAMPTZ,
  hasil           VARCHAR(10),
  over_menit      INT,
  keputusan       VARCHAR(10),
  actor_user_id   INT REFERENCES users(id),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX konten_tahap_konten_idx ON konten_tahap (konten_id, attempt);

CREATE TABLE konten_pause (
  id             SERIAL PRIMARY KEY,
  konten_id      INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  attempt        INT NOT NULL DEFAULT 1,
  tahap          VARCHAR(30) NOT NULL,
  pic_user_id    INT NOT NULL REFERENCES users(id),
  alasan         TEXT NOT NULL,
  status         VARCHAR(30) NOT NULL DEFAULT 'pending_head_multimedia',
  diajukan_at    TIMESTAMPTZ NOT NULL,
  sisa_menit     INT,
  disetujui_at   TIMESTAMPTZ,
  dilanjutkan_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX konten_pause_konten_idx ON konten_pause (konten_id, status);

CREATE TABLE konten_pause_tahap (
  id               SERIAL PRIMARY KEY,
  pause_id         INT NOT NULL REFERENCES konten_pause(id) ON DELETE CASCADE,
  role             VARCHAR(30) NOT NULL,
  keputusan        VARCHAR(10) NOT NULL CHECK (keputusan IN ('approve', 'reject')),
  alasan           TEXT,
  approver_user_id INT REFERENCES users(id),
  diputuskan_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE konten_pause_segmen (
  id          SERIAL PRIMARY KEY,
  pause_id    INT NOT NULL REFERENCES konten_pause(id) ON DELETE CASCADE,
  konten_id   INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  pic_user_id INT NOT NULL REFERENCES users(id),
  mulai_at    TIMESTAMPTZ NOT NULL,
  selesai_at  TIMESTAMPTZ
);
CREATE INDEX konten_pause_segmen_konten_idx ON konten_pause_segmen (konten_id);

-- 13. Reschedule: permintaan pertukaran Jam Tayang dua konten (satu tahap, Manager BDSM). Tambahan saja, idempoten.
CREATE TABLE konten_reschedule (
  id                SERIAL PRIMARY KEY,
  konten_a_id       INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  konten_b_id       INT NOT NULL REFERENCES konten(id) ON DELETE CASCADE,
  requester_user_id INT NOT NULL REFERENCES users(id),
  requester_role    VARCHAR(30) NOT NULL,
  alasan            TEXT NOT NULL,
  status            VARCHAR(20) NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
  jam_a_lama        TIMESTAMPTZ NOT NULL,
  jam_b_lama        TIMESTAMPTZ NOT NULL,
  diajukan_at       TIMESTAMPTZ NOT NULL,
  approver_user_id  INT REFERENCES users(id),
  alasan_keputusan  TEXT,
  diputuskan_at     TIMESTAMPTZ,
  hasil             JSONB,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX konten_reschedule_status_idx ON konten_reschedule (status);
