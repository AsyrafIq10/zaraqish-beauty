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
  promo_on         TINYINT(1) NOT NULL DEFAULT 1,      -- 1 = show/charge promo_price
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
-- orders  (one checkout of the cart = one order = one receipt)
-- The booking status belongs to the whole order: the admin confirms
-- or declines every treatment in it together.
-- ---------------------------------------------------------------
CREATE TABLE orders (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference         VARCHAR(12) NOT NULL UNIQUE,        -- e.g. ZQ-ABC123, also the receipt number
  customer_id       INT UNSIGNED NOT NULL,
  total             DECIMAL(8,2) NOT NULL,              -- sum of every line's subtotal
  deposit_amount    DECIMAL(8,2) NOT NULL,              -- 40% of total, paid at checkout
  notes             VARCHAR(300) NULL,
  status            ENUM('pending','confirmed','declined','cancelled','completed')
                    NOT NULL DEFAULT 'pending',
  decline_reason    VARCHAR(255) NULL,
  refund_status     ENUM('none','due','refunded') NOT NULL DEFAULT 'none', -- deposit refund after a decline
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES users(id),
  INDEX idx_customer (customer_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- appointments  (SRS "APPOINTMENT") = one line of an order
-- Exactly one of service_id / package_id is set (SRS: nullable FKs).
-- price is the unit price at checkout (a snapshot, so later price edits
-- never change old orders). quantity = people coming together (1 or 2);
-- each person takes one of the 2 places at that time.
-- Slot capacity is enforced in PHP inside a transaction.
-- ---------------------------------------------------------------
CREATE TABLE appointments (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id          INT UNSIGNED NOT NULL,
  service_id        INT UNSIGNED NULL,
  package_id        INT UNSIGNED NULL,
  appointment_date  DATE NOT NULL,
  appointment_time  TIME NOT NULL,
  duration_min      SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  quantity          TINYINT UNSIGNED NOT NULL DEFAULT 1,
  price             DECIMAL(8,2) NOT NULL,              -- unit price; subtotal = price * quantity
  FOREIGN KEY (order_id)   REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES services(id),
  FOREIGN KEY (package_id) REFERENCES promotional_packages(id),
  CONSTRAINT chk_one_target CHECK ((service_id IS NULL) <> (package_id IS NULL)),
  CONSTRAINT chk_quantity CHECK (quantity BETWEEN 1 AND 2),
  INDEX idx_slot (appointment_date, appointment_time)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------
-- payments  (SRS "PAYMENT") - the deposit for one order (dummy payments only)
-- card:    demo card, approved at once; only the last 4 digits are kept.
-- duitnow: bank transfer; proof_path is the uploaded proof's file name
--          (never the image itself), checked by the admin.
-- ---------------------------------------------------------------
CREATE TABLE payments (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id           INT UNSIGNED NOT NULL UNIQUE,
  amount             DECIMAL(8,2) NOT NULL,
  method             ENUM('duitnow','cash','card') NOT NULL DEFAULT 'duitnow',
  card_last4         CHAR(4) NULL,
  proof_path         VARCHAR(255) NULL,
  status             ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  verified_by        INT UNSIGNED NULL,
  verification_date  DATETIME NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- when it was paid
  FOREIGN KEY (order_id)    REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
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
-- Seed data: the full treatment menu shown on the website
-- (same as the original js/data.js list). is_bookable = 0 means
-- "enquire at the shop" (no online booking). Combos and multi-set
-- treatments are normal services, so promotional_packages starts empty.
-- ===============================================================
INSERT INTO categories (id, name, sort_order) VALUES
  (1, 'Facial Treatment', 1),
  (2, 'Skin Enhancement', 2),
  (3, 'Body Contouring', 3),
  (4, 'Waxing', 4),
  (5, 'Waxing Combo', 5);

INSERT INTO services (category_id, name, normal_price, promo_price, promo_on, duration_min, is_bookable) VALUES
  (1, 'Classic Facial', 69, 49, 1, 60, 1),
  (1, 'Sinus (Resdung) Facial', 89, 69, 1, 60, 1),
  (1, 'Scrubber Facial', 99, 79, 1, 60, 1),
  (1, 'Dermaplanning Facial', 119, 99, 1, 60, 1),
  (1, 'Oxy Facial', 129, 89, 1, 60, 1),
  (1, 'Relaxing Cooling Facial', 129, 89, 1, 60, 1),
  (1, 'Face Lifting Facial', 129, 89, 1, 60, 1),
  (1, 'LED Light Hydro Facial', 139, 110, 1, 75, 1),
  (1, 'Whitening Facial', 150, 120, 1, 75, 1),
  (1, 'Acne Frequency Facial', 150, 120, 1, 75, 1),
  (1, 'Dermapen Facial', 159, 130, 1, 90, 1),
  (1, 'Oxy HA Serum Facial', 160, 130, 1, 75, 1),
  (1, 'Whitening + Dermaplan Facial', 190, 160, 1, 90, 1),
  (2, 'Babyskin Booster', 250, 150, 1, 60, 0),
  (2, 'DNA Salmon', 250, 180, 1, 60, 0),
  (2, 'Placenta', 220, 100, 1, 60, 0),
  (2, 'Acne Treatment', 200, 100, 1, 60, 1),
  (2, 'Scars Treatment', 220, 100, 1, 60, 1),
  (2, 'Pigmentation', 220, 100, 1, 60, 1),
  (2, 'Eyebag / Wrinkle', 180, 100, 1, 45, 1),
  (2, 'Eye Filler', 450, 300, 1, 45, 0),
  (2, 'Cheek Filler', 550, 400, 1, 45, 0),
  (2, 'Lips Filler', 450, 300, 1, 45, 0),
  (3, 'V-Shape Treatment (1 treatment)', 300, 200, 1, 60, 1),
  (3, 'Lipofat Melting (1 set)', 220, 170, 1, 60, 1),
  (3, 'Lipofat Melting (3 sets)', 620, 400, 1, 60, 1),
  (3, 'Lipofat Melting (5 sets)', 1020, 700, 1, 60, 1),
  (4, 'Armpit Wax', 59, 49, 1, 30, 1),
  (4, 'Hands Wax', 69, 59, 1, 45, 1),
  (4, 'Legs Wax', 79, 69, 1, 60, 1),
  (4, 'Eyebrow Wax', 39, 29, 1, 30, 1),
  (4, 'Chest Wax', 79, 69, 1, 45, 1),
  (4, 'Moustache Wax', 25, 15, 1, 30, 1),
  (4, 'Brazilian Wax', 180, 170, 1, 60, 1),
  (5, 'Eyebrow + Moustache', 40, NULL, 0, 45, 1),
  (5, 'Chest + Moustache', 79, NULL, 0, 60, 1),
  (5, 'Armpit + Hands', 99, NULL, 0, 60, 1),
  (5, 'Armpit + Legs', 109, NULL, 0, 90, 1);

-- No admin account is seeded on purpose: password_hash() output must be
-- generated by PHP. Create the first admin with a one-off PHP script.