-- Zaraqish Beauty Spa - draft database (G06, TMF3973)
-- Based on SRS Figure 6.5 ERD (Customer, Service, Promotional Package, Appointment, Payment)
-- Written for MariaDB 10.4+ (works on newer XAMPP versions too).
-- Import: phpMyAdmin > Import, or run it in the SQL tab.

CREATE DATABASE IF NOT EXISTS zaraqish_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE zaraqish_db;

-- ---------------------------------------------------------------
-- users  (SRS "CUSTOMER", plus role so Admin can log in too)
-- password_hash holds the result of PHP password_hash(); it is ~60
-- characters long, so the 6-8 character rule applies to the typed
-- password only, never to this column.
-- ---------------------------------------------------------------
CREATE TABLE users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name      VARCHAR(100) NOT NULL,
  email          VARCHAR(150) NOT NULL UNIQUE,
  phone          VARCHAR(20)  NULL,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('customer','admin') NOT NULL DEFAULT 'customer',
  notes          VARCHAR(300) NULL,                    -- allergies / skin concerns
  consent_at     DATETIME NULL,                        -- PDPA consent (NFR-14)
  failed_logins  TINYINT UNSIGNED NOT NULL DEFAULT 0,  -- lock after 5 (NFR-10)
  locked_until   DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Password reset (FR-04). Store only a hash of the token.
CREATE TABLE password_resets (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64) NOT NULL,
  expires_at  DATETIME NOT NULL,
  used        TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- categories + services  (SRS "SERVICE")
-- Prefer is_available = 0 over deleting a service that has bookings.
-- ---------------------------------------------------------------
CREATE TABLE categories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80) NOT NULL UNIQUE,
  sort_order  INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE services (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id      INT UNSIGNED NOT NULL,
  name             VARCHAR(120) NOT NULL,
  description      TEXT NULL,
  duration_min     SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  normal_price     DECIMAL(8,2) NOT NULL,
  promo_price      DECIMAL(8,2) NULL,
  is_available     TINYINT(1) NOT NULL DEFAULT 1,
  is_bookable      TINYINT(1) NOT NULL DEFAULT 1,      -- 0 = enquiry only
  FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- promotional_packages  (SRS "PROMOTIONAL_PACKAGE")
-- price = the selling price; normal_price is optional, for showing savings.
-- ---------------------------------------------------------------
CREATE TABLE promotional_packages (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  description   TEXT NULL,
  normal_price  DECIMAL(8,2) NULL,
  price         DECIMAL(8,2) NOT NULL,
  is_active     TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- appointments  (SRS "APPOINTMENT")
-- Exactly one of service_id / package_id is set (SRS: nullable FKs).
-- price is a snapshot, so later price edits never change old bookings.
-- Slot capacity (max 2 at once) is enforced in PHP inside a transaction.
-- ---------------------------------------------------------------
CREATE TABLE appointments (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference         VARCHAR(12) NOT NULL UNIQUE,        -- e.g. ZQ-ABC123
  customer_id       INT UNSIGNED NOT NULL,
  service_id        INT UNSIGNED NULL,
  package_id        INT UNSIGNED NULL,
  appointment_date  DATE NOT NULL,
  appointment_time  TIME NOT NULL,
  duration_min      SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  price             DECIMAL(8,2) NOT NULL,
  deposit_amount    DECIMAL(8,2) NOT NULL,              -- 40% of price
  notes             VARCHAR(300) NULL,
  status            ENUM('pending','confirmed','declined','cancelled','completed')
                    NOT NULL DEFAULT 'pending',
  decline_reason    VARCHAR(255) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES users(id),
  FOREIGN KEY (service_id)  REFERENCES services(id),
  FOREIGN KEY (package_id)  REFERENCES promotional_packages(id),
  CONSTRAINT chk_one_target CHECK ((service_id IS NULL) <> (package_id IS NULL)),
  INDEX idx_slot (appointment_date, appointment_time),
  INDEX idx_customer (customer_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- payments  (SRS "PAYMENT")
-- proof_path stores only a file name/path, never the image itself.
-- ---------------------------------------------------------------
CREATE TABLE payments (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  appointment_id     INT UNSIGNED NOT NULL,
  amount             DECIMAL(8,2) NOT NULL,
  method             ENUM('duitnow','cash','card') NOT NULL DEFAULT 'duitnow',
  proof_path         VARCHAR(255) NULL,
  status             ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  verified_by        INT UNSIGNED NULL,
  verification_date  DATETIME NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
  FOREIGN KEY (verified_by)    REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Audit log of admin actions (NFR-14)
CREATE TABLE audit_log (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id    INT UNSIGNED NULL,
  action      VARCHAR(60) NOT NULL,
  details     VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ===============================================================
-- Seed data from the Business Plan (sections 4.1 - 4.4)
-- duration_min is a placeholder (60) - correct it per service.
-- ===============================================================
INSERT INTO categories (id, name, sort_order) VALUES
  (1,'Facial Treatment',1), (2,'Skin Enhancement',2),
  (3,'Body Contouring',3),  (4,'Waxing',4);

INSERT INTO services (category_id, name, normal_price, promo_price) VALUES
  (1,'Classic Facial',69,49), (1,'Sinus (Resdung) Facial',89,69),
  (1,'Scrubber Facial',99,79), (1,'Dermaplanning Facial',119,99),
  (1,'Oxy Facial',129,89), (1,'Relaxing Cooling Facial',129,89),
  (1,'Face Lifting Facial',129,89), (1,'LED Light Hydro Facial',139,110),
  (1,'Whitening Facial',150,120), (1,'Acne Frequency Facial',150,120),
  (1,'Dermapen Facial',159,130), (1,'Oxy HA Serum Facial',160,130),
  (1,'Whitening + Dermaplan Facial',190,160),
  (2,'Babyskin Booster',250,150), (2,'DNA Salmon',250,180),
  (2,'Placenta',220,100), (2,'Acne Treatment',200,100),
  (2,'Scars Treatment',220,100), (2,'Pigmentation',220,100),
  (2,'Eyebag / Wrinkle',180,100), (2,'Eye Filler',450,300),
  (2,'Cheek Filler',550,400), (2,'Lips Filler',450,300),
  (3,'V-Shape Treatment',300,200), (3,'Lipofat Melting (1 Set)',220,170),
  (4,'Armpit',59,49), (4,'Hands',69,59), (4,'Legs',79,69),
  (4,'Eyebrow Wax',39,29), (4,'Chest',79,69),
  (4,'Moustache',25,15), (4,'Brazilian',180,170);

INSERT INTO promotional_packages (name, normal_price, price) VALUES
  ('Lipofat Melting (3 Sets)', 620, 400),
  ('Lipofat Melting (5 Sets)', 1020, 700),
  ('Waxing: Eyebrow + Moustache', NULL, 40),
  ('Waxing: Chest + Moustache', NULL, 79),
  ('Waxing: Armpit + Hands', NULL, 99),
  ('Waxing: Armpit + Legs', NULL, 109);

-- No admin account is seeded on purpose: password_hash() output must be
-- generated by PHP. Create the first admin with a one-off PHP script.